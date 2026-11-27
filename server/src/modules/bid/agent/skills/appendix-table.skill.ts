/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 工程 5 大专项附表生成 Skill：支持机械/仪器/劳动力/临时用地/横道图网络图结构化数据与 WBS 拓扑推演
 */
import { Injectable } from '@nestjs/common'

import type { BidAgentSkill, BidSkillContext } from './bid-skill.interface'
import { LlmService } from '../../../infra/ai/llm.service'
import {
  BID_APPENDIX_PRESETS,
  type BidAppendixColumnSchema,
  type BidAppendixType,
} from '../../bid.constants'

export interface AppendixGenerateInput {
  projectTitle: string
  appendixType: BidAppendixType
  title?: string
  columnsSchema?: BidAppendixColumnSchema[]
  rowCount?: number
  tenderRequirements?: string | null
  boqSummary?: string | null
}

export interface AppendixGenerateOutput {
  title: string
  columnsSchema: BidAppendixColumnSchema[]
  rowsData: Record<string, string>[]
  chartConfig: Record<string, unknown> | null
}

@Injectable()
export class AppendixTableSkill implements BidAgentSkill<AppendixGenerateInput, AppendixGenerateOutput> {
  readonly name = 'appendix-table'
  readonly description = '生成工程类 5 大高频专项附表结构化行数据及横道图/网络图 WBS 拓扑'

  constructor(private readonly llmService: LlmService) {}

  async execute(ctx: BidSkillContext, input: AppendixGenerateInput): Promise<AppendixGenerateOutput> {
    const preset = BID_APPENDIX_PRESETS[input.appendixType]
    const columnsSchema = input.columnsSchema?.length ? input.columnsSchema : preset.columns
    const trimmedTitle = input.title?.trim()
    const title = trimmedTitle && trimmedTitle.length > 0 ? trimmedTitle : preset.title
    const rowCount = Math.min(30, Math.max(3, input.rowCount ?? 6))

    const isSchedule = input.appendixType === 'schedule'
    const colDesc = columnsSchema.map(c => `${c.key}(${c.label})`).join('、')

    const { data } = await this.llmService.generateStructuredJson<{
      appendixRows?: Record<string, unknown>[]
      chartConfig?: Record<string, unknown> | null
    }>({
      tenantId: ctx.tenantId,
      model: isSchedule ? this.llmService.getReasoningModel() : this.llmService.getDefaultModel(),
      messages: [
        {
          role: 'system',
          content: [
            '你是工程施工组织设计附表编制专家。请严格输出合法 JSON：',
            '{"appendixRows":[{列key:值}],"chartConfig":null或{"tableData":[{"id":2,"workName":"","workTime":10,"startTime":"2026-03-01","endTime":"2026-03-10","afterWork":[3],"labor":"20人"}]}}。',
            '机械/仪器表制造年份统一取 2023~2025 年，严禁使用 [X] 等占位符。',
          ].join(''),
        },
        {
          role: 'user',
          content: [
            `项目名称：${input.projectTitle}`,
            `附表类型：${input.appendixType}（${title}）`,
            `目标生成条数：约 ${rowCount} 条`,
            `列字段定义：${colDesc}`,
            input.tenderRequirements ? `招标要求：${input.tenderRequirements.slice(0, 2000)}` : '',
            input.boqSummary ? `工程量清单摘要：${input.boqSummary.slice(0, 2000)}` : '',
          ].filter(Boolean).join('\n'),
        },
      ],
    })

    const rawRows = Array.isArray(data?.appendixRows) ? data.appendixRows : []
    const rowsData: Record<string, string>[] = rawRows.slice(0, 50).map((row, idx) => {
      const normalized: Record<string, string> = {}
      for (const col of columnsSchema) {
        const val = row?.[col.key]
        if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')
          normalized[col.key] = String(val)
        else if (Array.isArray(val))
          normalized[col.key] = val.join(',')
        else if (col.key === 'seq' || col.key === 'id')
          normalized[col.key] = String(idx + 1)
        else
          normalized[col.key] = ''
      }
      return normalized
    })

    return {
      title,
      columnsSchema,
      rowsData,
      chartConfig: isSchedule ? (data?.chartConfig ?? null) : null,
    }
  }
}
