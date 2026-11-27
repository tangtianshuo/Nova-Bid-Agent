/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: Tiptap 划词 AI 微调 Skill（借鉴动作流 5 大划词动作：改写 100% / 扩写 150% / 缩写 50% / 转表格 / Mermaid 流程图）
 */
import { Injectable } from '@nestjs/common'

import type { BidAgentSkill, BidSkillContext } from './bid-skill.interface'
import { LlmService } from '../../../infra/ai/llm.service'
import type { BidInlineEditAction } from '../../bid.constants'
import { countBidWords } from '../prompts/bid-prompt-fragments'

export interface SelectionEditInput {
  action: BidInlineEditAction
  selectedText: string
  customRequirement?: string
}

export interface SelectionEditOutput {
  resultText: string
  wordCount: number
}

@Injectable()
export class SelectionEditSkill implements BidAgentSkill<SelectionEditInput, SelectionEditOutput> {
  readonly name = 'selection-edit'
  readonly description = '针对编辑器选中文本执行改写、扩写(150%)、缩写(50%)、转 Markdown 表格或生成流程图'

  constructor(private readonly llmService: LlmService) {}

  async execute(ctx: BidSkillContext, input: SelectionEditInput): Promise<SelectionEditOutput> {
    const srcLen = Math.max(10, countBidWords(input.selectedText))
    let instruction = ''

    if (input.action === 'rewrite') {
      instruction = `请专业改写以下技术标段落，保持核心技术信息不丢失，字数控制在原规模（约 ${srcLen} 字），严禁使用占位符。`
    }
    else if (input.action === 'expand') {
      const target = Math.round(srcLen * 1.5)
      instruction = `请对以下技术标段落进行专业扩写至约 150%（目标约 ${target} 字），补充可落地的技术细节与质量验收要点，严禁举例子凑字数或使用占位符。`
    }
    else if (input.action === 'shorten') {
      const target = Math.max(20, Math.round(srcLen * 0.5))
      instruction = `请精炼缩写以下技术标段落至约 50%（目标约 ${target} 字），保留全部关键指标与结论。`
    }
    else if (input.action === 'to_table') {
      instruction = '请提取以下技术标段落中的关键要素，转换为规范的 Markdown 表格（仅输出表格本身，不要多余说明）。'
    }
    else {
      instruction = '请依据以下技术标段落梳理业务/施工步骤，输出纯 Mermaid graph TD 流程图代码（不含代码块围栏）。'
    }

    const res = await this.llmService.chatCompletion({
      tenantId: ctx.tenantId,
      model: this.llmService.getDefaultModel(),
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content: '你是资深技术标文字精修专家。直接输出修改结果，禁止附加前言、解释或总结。',
        },
        {
          role: 'user',
          content: [
            instruction,
            input.customRequirement ? `用户补充要求：${input.customRequirement}` : '',
            `原文：\n${input.selectedText}`,
          ].filter(Boolean).join('\n\n'),
        },
      ],
    })

    const resultText = res.content.trim()
    return {
      resultText,
      wordCount: countBidWords(resultText),
    }
  }
}
