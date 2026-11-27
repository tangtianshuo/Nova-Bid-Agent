import { afterEach, describe, expect, it, jest } from '@jest/globals'
import type { ConfigService } from '@nestjs/config'

import { LlmService } from './llm.service'
import type { TenantConfigService } from '../../tenant/config/tenant-config.service'

function createConfig(apiKey = 'sk-test', mockEnabled = false): ConfigService {
  const map: Record<string, unknown> = {
    'ai.apiKey': apiKey,
    'ai.baseUrl': 'https://llm.example.com/v1',
    'ai.defaultModel': 'gpt-4o-mini',
    'ai.reasoningModel': 'o3-mini',
    'ai.mockEnabled': mockEnabled,
  }
  return { get: <T>(key: string) => map[key] as T } as unknown as ConfigService
}

describe('LlmService（通用 OpenAI 兼容网关调用）', () => {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('generateStructuredJson 自动剥离 ```json 代码围栏并透传 X-Tenant-Id 与 Token 计量', async () => {
    const fetchMock = jest.fn(() => Promise.resolve(new Response(
      JSON.stringify({
        model: 'gpt-4o-mini',
        choices: [{ message: { content: '```json\n{"scoreItems":["施工方案","工期保障"]}\n```' } }],
        usage: { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )))
    global.fetch = fetchMock

    const service = new LlmService(createConfig())
    const res = await service.generateStructuredJson<{ scoreItems: string[] }>({
      tenantId: 'tenant-xyz',
      messages: [{ role: 'user', content: '提取评分项' }],
    })

    expect(res.data.scoreItems).toEqual(['施工方案', '工期保障'])
    expect(res.usage.totalTokens).toBe(165)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://llm.example.com/v1/chat/completions',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-Tenant-Id': 'tenant-xyz',
          Authorization: 'Bearer sk-test',
        }),
      }),
    )
  })

  it('streamChatCompletion 可解析标准 SSE data 流并汇总最终 usage', async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"第一"}}]}\n\n'))
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"章"}}],"usage":{"prompt_tokens":10,"completion_tokens":5,"total_tokens":15}}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    global.fetch = jest.fn(() => Promise.resolve(new Response(stream, { status: 200 })))

    const service = new LlmService(createConfig())
    let text = ''
    let totalTokens = 0
    for await (const ev of service.streamChatCompletion({ messages: [{ role: 'user', content: '写标题' }] })) {
      text += ev.delta
      if (ev.done && ev.usage)
        totalTokens = ev.usage.totalTokens
    }

    expect(text).toBe('第一章')
    expect(totalTokens).toBe(15)
  })

  it('使用租户 BYOK 配置覆写 baseUrl、apiKey 与 model', async () => {
    const fetchMock = jest.fn(() => Promise.resolve(new Response(
      JSON.stringify({
        model: 'byok-model',
        choices: [{ message: { content: 'BYOK 回复' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )))
    global.fetch = fetchMock

    const tenantConfigStub = {
      getDecryptedValue: jest.fn(() => Promise.resolve({
        apiKey: 'byok-key',
        baseUrl: 'https://byok.example/v1',
        model: 'byok-model',
      })),
    } as unknown as TenantConfigService

    const service = new LlmService(createConfig('', false), tenantConfigStub)
    const res = await service.chatCompletion({
      tenantId: 'tenant-byok',
      messages: [{ role: 'user', content: '你好' }],
    })

    expect(res.content).toBe('BYOK 回复')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://byok.example/v1/chat/completions',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer byok-key',
          'X-Tenant-Id': 'tenant-byok',
        }),
      }),
    )
  })

  it('无 API Key 且开启 ai.mockEnabled 时返回确定性结构化 Mock 而不发起外部请求', async () => {
    const fetchMock = jest.fn(() => Promise.reject(new Error('should not call fetch')))
    global.fetch = fetchMock

    const service = new LlmService(createConfig('', true))
    const res = await service.generateStructuredJson<{ products: { name: string }[] }>({
      tenantId: 'tenant-mock',
      messages: [{ role: 'user', content: '请从以下产品手册中抽取产品参数列表' }],
    })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(Array.isArray(res.data.products)).toBe(true)
    expect(res.data.products.length).toBeGreaterThan(0)
    expect(res.data.products[0].name).toBeTruthy()
  })

  it('无 API Key 且开启 ai.mockEnabled 时招标解析返回包含 scoringCriteria 与 darkBidStyleSuggestion 的结构化 JSON', async () => {
    const fetchMock = jest.fn(() => Promise.reject(new Error('should not call fetch')))
    global.fetch = fetchMock

    const service = new LlmService(createConfig('', true))
    const res = await service.generateStructuredJson<{
      tenderRequirements: string
      bidComposition: string
      scoringCriteria: { id: string, category: string, item: string, maxScore: number, detail: string }[]
      darkBidStyleSuggestion: { darkBidMode: boolean }
    }>({
      tenantId: 'tenant-mock',
      messages: [
        { role: 'system', content: '请输出 JSON，包含 scoringCriteria 与 darkBidStyleSuggestion' },
        { role: 'user', content: '请解析以下招标文件内容并抽取评分标准' },
      ],
    })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(res.data.tenderRequirements).toBeTruthy()
    expect(res.data.bidComposition).toBeTruthy()
    expect(res.data.scoringCriteria.length).toBeGreaterThanOrEqual(3)
    expect(res.data.darkBidStyleSuggestion.darkBidMode).toBe(true)
  })

  it('无 API Key 且开启 ai.mockEnabled 时目录规划与流式正文均返回确定性 Mock', async () => {
    const service = new LlmService(createConfig('', true))
    const outlineRes = await service.generateStructuredJson<{
      outlineChapters: { title: string, category: string }[]
    }>({
      tenantId: 'tenant-mock',
      messages: [{ role: 'user', content: '请生成 outlineChapters 一级目录 JSON' }],
    })
    expect(outlineRes.data.outlineChapters.length).toBeGreaterThanOrEqual(4)

    let streamed = ''
    for await (const ev of service.streamChatCompletion({
      tenantId: 'tenant-mock',
      messages: [{ role: 'user', content: '请依据编写思路撰写标书章节正文' }],
    })) {
      streamed += ev.delta
    }
    expect(streamed.length).toBeGreaterThan(60)
  })

  it('无 API Key 且关闭 ai.mockEnabled 时抛出未配置密钥错误', async () => {
    const service = new LlmService(createConfig('', false))
    await expect(service.chatCompletion({
      tenantId: 'tenant-no-key',
      messages: [{ role: 'user', content: '你好' }],
    })).rejects.toThrow('未配置 OPENAI_API_KEY')
  })
})
