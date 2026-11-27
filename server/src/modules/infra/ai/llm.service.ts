/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 通用 OpenAI 兼容大模型统一调用服务（ADR-102）：支持非流式对话、SSE 流式生成、结构化 JSON 抽取与 Token 用量回传
 */

import { Injectable, Logger, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import { TenantConfigService } from '../../tenant/config/tenant-config.service'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface LlmTokenUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

export interface LlmChatOptions {
  model?: string
  messages: ChatMessage[]
  temperature?: number
  maxTokens?: number
  responseFormatJson?: boolean
  tenantId?: string
  /** 支持大客户 BYOK 覆写（从 TenantConfigService 解密传入） */
  overrideApiKey?: string
  overrideBaseUrl?: string
}

export interface LlmChatResult {
  content: string
  model: string
  usage: LlmTokenUsage
}

export interface LlmStreamEvent {
  delta: string
  done: boolean
  usage?: LlmTokenUsage
}

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name)
  private readonly defaultApiKey: string
  private readonly defaultBaseUrl: string
  private readonly defaultModel: string
  private readonly reasoningModel: string
  private readonly mockEnabled: boolean

  constructor(
    private readonly configService: ConfigService,
    @Optional()
    private readonly tenantConfigService?: TenantConfigService,
  ) {
    this.defaultApiKey = this.configService.get<string>('ai.apiKey') ?? ''
    this.defaultBaseUrl = (this.configService.get<string>('ai.baseUrl') ?? 'https://api.openai.com/v1').replace(/\/$/, '')
    this.defaultModel = this.configService.get<string>('ai.defaultModel') ?? 'gpt-4o-mini'
    this.reasoningModel = this.configService.get<string>('ai.reasoningModel') ?? 'o3-mini'
    this.mockEnabled = this.configService.get<boolean>('ai.mockEnabled') ?? false
  }

  getDefaultModel(): string {
    return this.defaultModel
  }

  getReasoningModel(): string {
    return this.reasoningModel
  }

  /** 非流式对话补全（透传 X-Tenant-Id 便于下游模型网关做租户 FinOps 计量） */
  async chatCompletion(options: LlmChatOptions): Promise<LlmChatResult> {
    const endpoint = await this.resolveEndpoint(options)
    if (endpoint.useMock) {
      const content = this.buildMockContent(options)
      const promptTokens = Math.max(10, Math.ceil(options.messages.map(m => m.content).join('').length / 2))
      const completionTokens = Math.max(10, Math.ceil(content.length / 2))
      return {
        content,
        model: `mock:${endpoint.model}`,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
        },
      }
    }
    const { apiKey, baseUrl, model, tenantId } = endpoint

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        model,
        messages: options.messages,
        temperature: options.temperature ?? 0.3,
        ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
        ...(options.responseFormatJson ? { response_format: { type: 'json_object' } } : {}),
        stream: false,
      }),
    })

    if (!resp.ok) {
      const text = await resp.text().catch(() => '')
      this.logger.error(`LLM 调用失败（HTTP ${resp.status}，model=${model}）：${text.slice(0, 300)}`)
      throw businessError(`大模型服务调用失败（HTTP ${resp.status}）`)
    }

    const json = await resp.json() as {
      model?: string
      choices?: { message?: { content?: string } }[]
      usage?: { prompt_tokens?: number, completion_tokens?: number, total_tokens?: number }
    }

    return {
      content: json.choices?.[0]?.message?.content ?? '',
      model: json.model ?? model,
      usage: {
        promptTokens: json.usage?.prompt_tokens ?? 0,
        completionTokens: json.usage?.completion_tokens ?? 0,
        totalTokens: json.usage?.total_tokens ?? 0,
      },
    }
  }

  /**
   * 结构化 JSON 抽取（用于招标评分点、暗标排版规则、产品库参数、附表模板字段抽取）：
   * 自动剥离 Markdown 代码围栏，并支持解析失败自动重试一次。
   */
  async generateStructuredJson<T>(
    options: Omit<LlmChatOptions, 'responseFormatJson'>,
    validate?: (parsed: unknown) => T,
  ): Promise<{ data: T, usage: LlmTokenUsage, model: string }> {
    let lastError: Error | null = null
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.chatCompletion({
        ...options,
        responseFormatJson: true,
        temperature: options.temperature ?? 0.1,
      })
      try {
        const cleaned = this.stripJsonFence(res.content)
        const parsed = JSON.parse(cleaned) as unknown
        const data = validate ? validate(parsed) : (parsed as T)
        return { data, usage: res.usage, model: res.model }
      }
      catch (err) {
        lastError = err as Error
        this.logger.warn(`结构化 JSON 解析失败（第 ${attempt + 1} 次）：${lastError.message}`)
      }
    }
    throw businessError(`大模型结构化输出解析失败：${lastError?.message ?? '未知格式错误'}`)
  }

  /**
   * 流式对话补全（异步生成器，可直接对接 TenantTaskService.reportProgress 推送至前端 Tiptap）
   */
  async* streamChatCompletion(options: LlmChatOptions): AsyncGenerator<LlmStreamEvent> {
    const endpoint = await this.resolveEndpoint(options)
    if (endpoint.useMock) {
      const content = this.buildMockContent(options)
      const chunkSize = 20
      for (let i = 0; i < content.length; i += chunkSize) {
        yield { delta: content.slice(i, i + chunkSize), done: false }
      }
      const completionTokens = Math.max(10, Math.ceil(content.length / 2))
      yield {
        delta: '',
        done: true,
        usage: { promptTokens: 20, completionTokens, totalTokens: 20 + completionTokens },
      }
      return
    }
    const { apiKey, baseUrl, model, tenantId } = endpoint

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        model,
        messages: options.messages,
        temperature: options.temperature ?? 0.4,
        ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
        stream: true,
        stream_options: { include_usage: true },
      }),
    })

    if (!resp.ok || !resp.body) {
      const text = await resp.text().catch(() => '')
      this.logger.error(`LLM 流式调用失败（HTTP ${resp.status}）：${text.slice(0, 300)}`)
      throw businessError(`大模型流式调用失败（HTTP ${resp.status}）`)
    }

    const reader: ReadableStreamDefaultReader<Uint8Array> = resp.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let finalUsage: LlmTokenUsage | undefined

    try {
      while (true) {
        const readRes = await reader.read()
        if (readRes.done)
          break
        buffer += decoder.decode(readRes.value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const rawLine of lines) {
          const line = rawLine.trim()
          if (!line.startsWith('data:'))
            continue
          const dataStr = line.slice(5).trim()
          if (dataStr === '[DONE]') {
            yield { delta: '', done: true, usage: finalUsage }
            return
          }
          try {
            const parsed = JSON.parse(dataStr) as {
              choices?: { delta?: { content?: string } }[]
              usage?: { prompt_tokens?: number, completion_tokens?: number, total_tokens?: number }
            }
            if (parsed.usage) {
              finalUsage = {
                promptTokens: parsed.usage.prompt_tokens ?? 0,
                completionTokens: parsed.usage.completion_tokens ?? 0,
                totalTokens: parsed.usage.total_tokens ?? 0,
              }
            }
            const delta = parsed.choices?.[0]?.delta?.content ?? ''
            if (delta) {
              yield { delta, done: false }
            }
          }
          catch {
            // 忽略非标准 SSE 心跳行
          }
        }
      }
      yield { delta: '', done: true, usage: finalUsage }
    }
    finally {
      reader.releaseLock()
    }
  }

  private async resolveEndpoint(options: LlmChatOptions): Promise<{
    apiKey: string
    baseUrl: string
    model: string
    tenantId: string
    useMock: boolean
  }> {
    const tenantId = options.tenantId ?? requestContext.getTenantIdOrPlatform()
    let apiKey = options.overrideApiKey
    let baseUrl = options.overrideBaseUrl
    let model = options.model

    if (!apiKey && this.tenantConfigService) {
      const byok = await this.tenantConfigService.getDecryptedValue<{
        apiKey?: string
        baseUrl?: string
        model?: string
      }>(tenantId, 'ai.llm.byok').catch(() => null)
      if (byok?.apiKey) {
        apiKey = byok.apiKey
        if (!baseUrl && byok.baseUrl)
          baseUrl = byok.baseUrl
        if (!model && byok.model)
          model = byok.model
      }
    }

    const resolvedApiKey = apiKey ?? this.defaultApiKey
    const resolvedBaseUrl = (baseUrl ?? this.defaultBaseUrl).replace(/\/$/, '')
    const resolvedModel = model ?? this.defaultModel

    if (!resolvedApiKey) {
      if (this.mockEnabled) {
        return {
          apiKey: '',
          baseUrl: resolvedBaseUrl,
          model: resolvedModel,
          tenantId,
          useMock: true,
        }
      }
      throw businessError('未配置 OPENAI_API_KEY（或租户 BYOK 密钥），无法调用大模型')
    }

    return {
      apiKey: resolvedApiKey,
      baseUrl: resolvedBaseUrl,
      model: resolvedModel,
      tenantId,
      useMock: false,
    }
  }

  private buildMockContent(options: LlmChatOptions): string {
    const combined = options.messages.map(m => m.content).join('\n')
    if (options.responseFormatJson) {
      if (combined.includes('scoringCriteria') || combined.includes('招标')) {
        return JSON.stringify({
          tenderRequirements: '1. 本项目技术标采用暗标评审，严禁出现投标人名称、公章、人员姓名等任何标识信息；\n2. 施工组织设计须完整覆盖总体部署、质量安全文明施工、进度保障及重点难点应对；\n3. 须按招标要求配备主要施工机械设备、检测仪器及劳动力投入计划。',
          bidComposition: '第一章 工程概况与施工总体部署\n第二章 主要施工技术方案与工艺措施\n第三章 工程质量保证体系与创优措施\n第四章 安全生产与文明施工保障措施\n第五章 施工进度计划与工期保证措施\n第六章 主要资源投入计划（机械、仪器、劳动力）',
          scoringCriteria: [
            {
              id: 'sc-1',
              category: '施工组织设计',
              item: '总体施工部署与重难点应对方案',
              maxScore: 20,
              detail: '施工总体思路清晰、流水段划分合理、针对工程重难点提出切实可行的专项措施得 16-20 分。',
            },
            {
              id: 'sc-2',
              category: '质量安全保障',
              item: '质量管理体系与安全文明施工措施',
              maxScore: 15,
              detail: '质量控制点明确、检验批与隐蔽工程验收流程完整，绿色环保及扬尘治理措施到位得 12-15 分。',
            },
            {
              id: 'sc-3',
              category: '进度与资源投入',
              item: '施工进度计划、机械设备及劳动力配置',
              maxScore: 15,
              detail: '关键线路明确、工期纠偏措施有效，拟投入机械仪器及劳动力与工程量清单匹配得 12-15 分。',
            },
          ],
          boqSummary: '工程量清单涵盖土石方工程、主体结构及配套管网安装等主要分部分项工程，重点关注大宗材料供应与关键节点资源峰值调度。',
          drawingSummary: '施工图纸包含总平面布置图、主体建筑结构详图及机电管线综合图，需重点落实场内临时道路与管线交叉施工保护。',
          darkBidStyleSuggestion: {
            darkBidMode: true,
            bwImages: true,
            stripSpaces: true,
            noSubject: true,
            includeHeader: false,
            includeFooterPageNo: true,
            bodyFont: 'SimSun',
            bodyFontSizePt: 12,
            marginMm: { top: 25.4, bottom: 25.4, left: 31.8, right: 31.8 },
          },
        })
      }
      if (combined.includes('产品')) {
        return JSON.stringify({
          products: [
            {
              name: '智能变频水泵机组',
              productType: '机电设备',
              modelSpec: 'NB-BP-55KW',
              unit: '台',
              brand: 'NovaTech',
              techParams: { 额定功率: '55kW', 扬程: '48m', 防护等级: 'IP55' },
              description: '低噪节能变频供水成套机组，适用于市政及大型公建项目。',
            },
          ],
        })
      }
      return JSON.stringify({ items: [] })
    }
    return '【本地 Mock 输出】本段为本地确定性模拟生成的专业技术方案内容，配置 OPENAI_API_KEY 后将自动切换真实大模型。'
  }

  private stripJsonFence(raw: string): string {
    const trimmed = raw.trim()
    const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
    return fenceMatch ? fenceMatch[1].trim() : trimmed
  }
}
