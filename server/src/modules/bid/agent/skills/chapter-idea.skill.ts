/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 章节编写思路规划 Skill（两阶段写作第一步：生成「逻辑定位 + 2~5 核心骨架」，防止长文跑题或漏评分点）
 */
import { Injectable } from '@nestjs/common'

import type { BidAgentSkill, BidSkillContext } from './bid-skill.interface'
import { LlmService } from '../../../infra/ai/llm.service'
import type { BidProjectType, BidScoringCriterion } from '../../bid.constants'

export interface ChapterIdeaInput {
  projectTitle: string
  projectType: BidProjectType
  chapterTitle: string
  chapterNumbering: string
  tenderRequirements?: string | null
  scoringCriteria: BidScoringCriterion[]
  ragSummary?: string
}

@Injectable()
export class ChapterIdeaSkill implements BidAgentSkill<ChapterIdeaInput, string> {
  readonly name = 'chapter-idea'
  readonly description = '基于章节标题、招标要求与评分标准规划逻辑定位与 2~5 条核心写作骨架'

  constructor(private readonly llmService: LlmService) {}

  async execute(ctx: BidSkillContext, input: ChapterIdeaInput): Promise<string> {
    const scoringText = input.scoringCriteria
      .map(c => `- ${c.category} / ${c.item}（${c.maxScore}分）：${c.detail}`)
      .join('\n')

    const res = await this.llmService.chatCompletion({
      tenantId: ctx.tenantId,
      model: this.llmService.getDefaultModel(),
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content: '你是技术标写作策划专家。请为指定章节输出简洁清晰的编写思路，格式固定为：「逻辑定位：……\\n核心骨架：\\n- 要点1\\n- 要点2\\n- 要点3」（2~5条），严禁输出多余解释。',
        },
        {
          role: 'user',
          content: [
            `项目名称：${input.projectTitle}（${input.projectType}）`,
            `当前章节：${input.chapterNumbering} ${input.chapterTitle}`,
            input.tenderRequirements ? `招标要求：${input.tenderRequirements.slice(0, 2000)}` : '',
            scoringText ? `本节关联评分标准：\n${scoringText}` : '',
            input.ragSummary ? `企业知识库可参考要点：\n${input.ragSummary.slice(0, 1200)}` : '',
          ].filter(Boolean).join('\n\n'),
        },
      ],
    })

    return res.content.trim()
  }
}
