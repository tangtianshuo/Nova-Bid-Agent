/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 章节流式正文写作 Skill（融合字数衰减校准、暗标与反占位符硬约束、编写思路骨架与 RAG 企业素材，逐片推送 SSE）
 */
import { Injectable } from '@nestjs/common'

import type { BidAgentSkill, BidSkillContext } from './bid-skill.interface'
import { LlmService } from '../../../infra/ai/llm.service'
import {
  calcEffectiveTargetWords,
  type BidProjectType,
  type BidStyleConfig,
} from '../../bid.constants'
import { buildWritingPromptFragments } from '../prompts/bid-prompt-fragments'

export interface ChapterWriteInput {
  projectTitle: string
  projectType: BidProjectType
  chapterTitle: string
  chapterNumbering: string
  targetWords: number
  totalPages: number
  styleConfig: BidStyleConfig
  writingIdea: string
  tenderRequirements?: string | null
  boqSummary?: string | null
  ragDocSnippets: string[]
  ragProductSnippets: string[]
  customInstruction?: string
}

export interface ChapterWriteOutput {
  contentMarkdown: string
  effectiveTargetWords: number
  promptSnapshot: Record<string, unknown>
}

@Injectable()
export class ChapterWriteSkill implements BidAgentSkill<ChapterWriteInput, ChapterWriteOutput> {
  readonly name = 'chapter-write'
  readonly description = '依据编写思路、暗标硬约束与企业知识库 RAG 素材流式撰写技术标章节正文'

  constructor(private readonly llmService: LlmService) {}

  async execute(ctx: BidSkillContext, input: ChapterWriteInput): Promise<ChapterWriteOutput> {
    const effectiveTargetWords = calcEffectiveTargetWords(
      input.targetWords,
      input.styleConfig,
      input.totalPages,
    )
    const fragments = buildWritingPromptFragments({
      projectType: input.projectType,
      styleConfig: input.styleConfig,
      hasDocMaterials: input.ragDocSnippets.length > 0,
      hasProductMaterials: input.ragProductSnippets.length > 0,
    })

    const systemPrompt = [
      fragments.rolePrompt,
      fragments.industryGuard,
      fragments.darkBidRules,
      fragments.tableRules,
      fragments.antiAiRules,
      fragments.ragRules,
    ].filter(Boolean).join('\n\n')

    const userPrompt = [
      `请依据以下信息撰写标书章节正文，严格控制在约 ${effectiveTargetWords} 字左右：`,
      `项目名称：${input.projectTitle}`,
      `章节标题：${input.chapterNumbering} ${input.chapterTitle}`,
      `编写思路：\n${input.writingIdea}`,
      input.tenderRequirements ? `招标要求：\n${input.tenderRequirements.slice(0, 3000)}` : '',
      input.boqSummary ? `工程量清单摘要：\n${input.boqSummary.slice(0, 1500)}` : '',
      input.ragDocSnippets.length > 0 ? `企业参考方案素材：\n${input.ragDocSnippets.join('\n---\n').slice(0, 4000)}` : '',
      input.ragProductSnippets.length > 0 ? `企业产品参数素材：\n${input.ragProductSnippets.join('\n---\n').slice(0, 2000)}` : '',
      input.customInstruction ? `补充写作指令：${input.customInstruction}` : '',
    ].filter(Boolean).join('\n\n')

    let contentMarkdown = ''
    for await (const ev of this.llmService.streamChatCompletion({
      tenantId: ctx.tenantId,
      model: this.llmService.getDefaultModel(),
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    })) {
      if (ev.delta) {
        contentMarkdown += ev.delta
        if (ctx.onDelta)
          await ctx.onDelta(ev.delta)
      }
    }

    return {
      contentMarkdown: contentMarkdown.trim(),
      effectiveTargetWords,
      promptSnapshot: {
        chapterNumbering: input.chapterNumbering,
        chapterTitle: input.chapterTitle,
        effectiveTargetWords,
        darkBidMode: input.styleConfig.darkBidMode,
        ragDocCount: input.ragDocSnippets.length,
        ragProductCount: input.ragProductSnippets.length,
        customInstruction: input.customInstruction ?? null,
      },
    }
  }
}
