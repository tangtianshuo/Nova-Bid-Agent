/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 二级子目录细化 Skill：基于叶子目录数反推算法将一级章细化为量化子章节并平摊页数/字数
 */
import { Injectable } from '@nestjs/common'

import type { BidAgentSkill, BidSkillContext } from './bid-skill.interface'
import { LlmService } from '../../../infra/ai/llm.service'
import { BID_WORDS_PER_PAGE, type BidProjectType, type BidScoringCriterion } from '../../bid.constants'

export interface OutlineRefineInput {
  projectTitle: string
  projectType: BidProjectType
  parentTitle: string
  parentPages: number
  scoringCriteria: BidScoringCriterion[]
  tenderRequirements?: string | null
  boqSummary?: string | null
}

export interface RefinedSubChapter {
  title: string
  scoringPointRefs: string[]
  targetPages: number
  targetWords: number
}

/**
 * 叶子目录数反推算法（借鉴动作流公式：pages * wordsPerPage / 1500，收敛至 2~8 节）
 */
export function computeLeafSubchapterPlan(
  chapterPages: number,
  wordsPerPage: number = BID_WORDS_PER_PAGE,
): number {
  const estimated = Math.round((Math.max(1, chapterPages) * wordsPerPage) / 1500)
  return Math.min(8, Math.max(2, estimated))
}

@Injectable()
export class OutlineRefineSkill implements BidAgentSkill<OutlineRefineInput, RefinedSubChapter[]> {
  readonly name = 'outline-refine'
  readonly description = '按叶子目录数反推算法将一级章细化为量化子章节并映射评分点'

  constructor(private readonly llmService: LlmService) {}

  async execute(ctx: BidSkillContext, input: OutlineRefineInput): Promise<RefinedSubChapter[]> {
    const desiredCount = computeLeafSubchapterPlan(input.parentPages, BID_WORDS_PER_PAGE)
    const scoringText = input.scoringCriteria
      .map(c => `[${c.id}] ${c.item}（${c.maxScore}分）`)
      .join('；')

    const { data } = await this.llmService.generateStructuredJson<{
      subChapters?: { title?: string, scoringPointRefs?: string[] }[]
    }>({
      tenantId: ctx.tenantId,
      model: this.llmService.getDefaultModel(),
      messages: [
        {
          role: 'system',
          content: `你是技术标目录细化专家。请严格输出 JSON：{"subChapters":[{"title":"子章节标题","scoringPointRefs":["sc-1"]}]}，生成约 ${desiredCount} 个逻辑递进的子章节。`,
        },
        {
          role: 'user',
          content: [
            `项目名称：${input.projectTitle}（类型：${input.projectType}）`,
            `待细化一级章：${input.parentTitle}（目标篇幅 ${input.parentPages} 页）`,
            scoringText ? `关联评分点：${scoringText}` : '',
            input.boqSummary ? `清单摘要：${input.boqSummary.slice(0, 1000)}` : '',
          ].filter(Boolean).join('\n'),
        },
      ],
    })

    const raw = Array.isArray(data?.subChapters)
      ? data.subChapters
          .filter(s => typeof s?.title === 'string' && s.title.trim().length > 0)
          .slice(0, 10)
      : []

    const list = raw.length > 0
      ? raw.map(s => ({
          title: s.title!.trim().slice(0, 180),
          scoringPointRefs: Array.isArray(s.scoringPointRefs)
            ? s.scoringPointRefs.filter((x): x is string => typeof x === 'string')
            : [],
        }))
      : [
          { title: `${input.parentTitle}总体方案与技术路线`, scoringPointRefs: [] },
          { title: `${input.parentTitle}关键控制要点与验收标准`, scoringPointRefs: [] },
        ]

    const perPages = Number((input.parentPages / list.length).toFixed(2))
    return list.map((item, idx) => {
      const pages = idx === list.length - 1
        ? Number(Math.max(0.5, input.parentPages - perPages * (list.length - 1)).toFixed(2))
        : perPages
      return {
        title: item.title,
        scoringPointRefs: item.scoringPointRefs,
        targetPages: pages,
        targetWords: Math.max(300, Math.round(pages * BID_WORDS_PER_PAGE)),
      }
    })
  }
}
