/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 一级目录规划与 A~E 权重配页 Skill：支持 4 选 1 策略、有效性自动降级与严格总页数守恒分配
 */
import { Injectable } from '@nestjs/common'

import type { BidAgentSkill, BidSkillContext } from './bid-skill.interface'
import { LlmService } from '../../../infra/ai/llm.service'
import type {
  BidOutlineCategory,
  BidOutlineStrategy,
  BidProjectType,
  BidScoringCriterion,
} from '../../bid.constants'

export interface OutlinePlanInput {
  projectTitle: string
  projectType: BidProjectType
  strategy: BidOutlineStrategy
  targetPages: number
  tenderRequirements?: string | null
  bidComposition?: string | null
  scoringCriteria: BidScoringCriterion[]
}

export interface PlannedTopChapter {
  title: string
  category: BidOutlineCategory
  scoringPointRefs: string[]
  targetPages: number
}

const CATEGORY_WEIGHTS: Record<BidOutlineCategory, number> = {
  A_OVERVIEW: 0.04,
  B_TECH_PLAN: 0.44,
  C_KEY_POINTS: 0.18,
  D_QUALITY_SAFETY: 0.19,
  E_SCHEDULE_RESOURCE: 0.15,
}

/**
 * 确定性 A~E 五类章节页数权重分配算法（借鉴动作流页数分配规则）：
 * - A 类概况控制在 2~5 页（总页数较小时至少 1 页）；
 * - 其余章节按权重分配正整数页数，尾差自动补齐到权重最大章节，严格保证 sum(targetPages) === totalPages。
 */
export function allocatePagesByCategory(
  chapters: { title: string, category: BidOutlineCategory, scoringPointRefs: string[] }[],
  totalPages: number,
): PlannedTopChapter[] {
  const safeTotal = Math.max(chapters.length, Math.round(totalPages))
  if (chapters.length === 0)
    return []

  const rawWeights = chapters.map(ch => CATEGORY_WEIGHTS[ch.category] ?? 0.15)
  const weightSum = rawWeights.reduce((acc, w) => acc + w, 0) || 1

  const result: PlannedTopChapter[] = chapters.map((ch, idx) => {
    if (ch.category === 'A_OVERVIEW') {
      const overviewPages = Math.min(Math.max(1, Math.round(safeTotal * 0.04)), Math.min(5, Math.max(1, safeTotal - chapters.length + 1)))
      return { ...ch, targetPages: Math.max(1, Math.min(3, overviewPages)) }
    }
    const est = Math.max(1, Math.round((rawWeights[idx] / weightSum) * safeTotal))
    return { ...ch, targetPages: est }
  })

  // 严格配平总页数，尾差落在非 A 类权重最大章（若全为 A 类则落第 0 章）
  let diff = safeTotal - result.reduce((acc, item) => acc + item.targetPages, 0)
  let anchorIdx = result.findIndex(item => item.category === 'B_TECH_PLAN')
  if (anchorIdx < 0) {
    anchorIdx = result.reduce((bestIdx, item, idx, arr) =>
      item.targetPages > arr[bestIdx].targetPages ? idx : bestIdx, 0)
  }

  if (diff !== 0) {
    const nextVal = result[anchorIdx].targetPages + diff
    if (nextVal >= 1) {
      result[anchorIdx].targetPages = nextVal
      diff = 0
    }
    else {
      // 极端极小页数场景：逐项扣减至最小 1 页
      for (let i = 0; i < result.length && diff < 0; i++) {
        const reducible = result[i].targetPages - 1
        if (reducible > 0) {
          const take = Math.min(reducible, -diff)
          result[i].targetPages -= take
          diff += take
        }
      }
    }
  }

  return result
}

@Injectable()
export class OutlinePlanSkill implements BidAgentSkill<OutlinePlanInput, PlannedTopChapter[]> {
  readonly name = 'outline-plan'
  readonly description = '依据招标要求、组成目录与评分标准规划一级目录并按 A~E 权重配页'

  constructor(private readonly llmService: LlmService) {}

  async execute(ctx: BidSkillContext, input: OutlinePlanInput): Promise<PlannedTopChapter[]> {
    const effectiveStrategy = this.resolveEffectiveStrategy(input)
    const scoringText = input.scoringCriteria
      .map(c => `[${c.id}] ${c.category} - ${c.item}（${c.maxScore}分）：${c.detail}`)
      .join('\n')

    const industryRule = input.projectType === 'engineering'
      ? '工程类项目须覆盖施工总体部署、主要施工技术方案、重难点应对、质量安全文明环保及进度资源配置。'
      : '非工程类项目严禁生成机械设备表、劳动力计划表、临时用地表、施工网络图等工程附表目录。'

    const { data } = await this.llmService.generateStructuredJson<{
      outlineChapters?: {
        title?: string
        category?: BidOutlineCategory
        scoringPointRefs?: string[]
      }[]
    }>({
      tenantId: ctx.tenantId,
      model: ctx.modelTier === 'reasoning' ? this.llmService.getReasoningModel() : this.llmService.getDefaultModel(),
      messages: [
        {
          role: 'system',
          content: [
            '你是资深技术标目录架构专家。请严格输出 JSON：',
            '{"outlineChapters":[{"title":"章节名称","category":"A_OVERVIEW|B_TECH_PLAN|C_KEY_POINTS|D_QUALITY_SAFETY|E_SCHEDULE_RESOURCE","scoringPointRefs":["sc-1"]}]}。',
            '严禁将商务标、资格审查或项目管理机构单独作为技术标一级目录。',
            industryRule,
          ].join(''),
        },
        {
          role: 'user',
          content: [
            `项目名称：${input.projectTitle}`,
            `目录生成策略：${effectiveStrategy}`,
            `目标总页数：${input.targetPages} 页`,
            input.tenderRequirements ? `【招标要求】\n${input.tenderRequirements.slice(0, 4000)}` : '',
            input.bidComposition ? `【投标文件组成目录】\n${input.bidComposition.slice(0, 3000)}` : '',
            scoringText ? `【技术评分标准】\n${scoringText.slice(0, 4000)}` : '',
          ].filter(Boolean).join('\n\n'),
        },
      ],
    })

    const validCategories = new Set<BidOutlineCategory>([
      'A_OVERVIEW',
      'B_TECH_PLAN',
      'C_KEY_POINTS',
      'D_QUALITY_SAFETY',
      'E_SCHEDULE_RESOURCE',
    ])

    const rawChapters = Array.isArray(data?.outlineChapters)
      ? data.outlineChapters
          .filter(c => typeof c?.title === 'string' && c.title.trim().length > 0)
          .map(c => ({
            title: c.title!.trim().slice(0, 180),
            category: c.category && validCategories.has(c.category) ? c.category : ('B_TECH_PLAN'),
            scoringPointRefs: Array.isArray(c.scoringPointRefs)
              ? c.scoringPointRefs.filter((x): x is string => typeof x === 'string')
              : [],
          }))
      : []

    const fallbackChapters = rawChapters.length > 0
      ? rawChapters
      : [
          { title: '项目概况与需求理解', category: 'A_OVERVIEW' as BidOutlineCategory, scoringPointRefs: [] },
          { title: '核心技术实施方案', category: 'B_TECH_PLAN' as BidOutlineCategory, scoringPointRefs: input.scoringCriteria.map(c => c.id) },
          { title: '重点难点分析与应对措施', category: 'C_KEY_POINTS' as BidOutlineCategory, scoringPointRefs: [] },
          { title: '质量安全与服务保障体系', category: 'D_QUALITY_SAFETY' as BidOutlineCategory, scoringPointRefs: [] },
          { title: '进度计划与资源投入安排', category: 'E_SCHEDULE_RESOURCE' as BidOutlineCategory, scoringPointRefs: [] },
        ]

    return allocatePagesByCategory(fallbackChapters, input.targetPages)
  }

  /** 有效性自动降级：若用户选了按评分标准/组成目录，但对应输入为空，自动降级按招标要求生成 */
  private resolveEffectiveStrategy(input: OutlinePlanInput): string {
    if (input.strategy === 'scoring_only' && input.scoringCriteria.length === 0)
      return '按招标要求生成（评分标准为空自动降级）'
    if (input.strategy === 'composition_only' && !input.bidComposition?.trim())
      return '按招标要求生成（组成目录为空自动降级）'
    if (input.strategy === 'merged')
      return '融合投标文件组成目录与技术评分标准'
    if (input.strategy === 'scoring_only')
      return '仅按技术评分标准逐项对应生成'
    if (input.strategy === 'composition_only')
      return '仅按投标文件组成目录生成'
    return '基于招标要求自定义规划'
  }
}
