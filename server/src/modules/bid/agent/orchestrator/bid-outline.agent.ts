/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书目录规划 Agent 编排器：串联 outline-plan（一级规划+A~E配页）与 outline-refine（并发细化二级目录），输出规范编号的多级树节点
 */
import { Injectable } from '@nestjs/common'
import { randomUUID } from 'node:crypto'

import {
  BID_WORDS_PER_PAGE,
  type BidOutlineStrategy,
  type BidProjectType,
  type BidScoringCriterion,
} from '../../bid.constants'
import type { BidSkillContext } from '../skills/bid-skill.interface'
import { OutlinePlanSkill } from '../skills/outline-plan.skill'
import { OutlineRefineSkill } from '../skills/outline-refine.skill'

export interface GenerateOutlineAgentInput {
  projectTitle: string
  projectType: BidProjectType
  strategy: BidOutlineStrategy
  targetPages: number
  tenderRequirements?: string | null
  bidComposition?: string | null
  boqSummary?: string | null
  scoringCriteria: BidScoringCriterion[]
}

export interface GeneratedOutlineNode {
  id: string
  parentId: string | null
  level: number
  sortOrder: number
  numbering: string
  title: string
  scoringPointRefs: string[]
  targetPages: number
  targetWords: number
}

@Injectable()
export class BidOutlineAgent {
  constructor(
    private readonly outlinePlanSkill: OutlinePlanSkill,
    private readonly outlineRefineSkill: OutlineRefineSkill,
  ) {}

  async generateOutline(
    ctx: BidSkillContext,
    input: GenerateOutlineAgentInput,
  ): Promise<GeneratedOutlineNode[]> {
    const topChapters = await this.outlinePlanSkill.execute(
      { ...ctx, modelTier: 'reasoning' },
      {
        projectTitle: input.projectTitle,
        projectType: input.projectType,
        strategy: input.strategy,
        targetPages: input.targetPages,
        tenderRequirements: input.tenderRequirements,
        bidComposition: input.bidComposition,
        scoringCriteria: input.scoringCriteria,
      },
    )

    const allNodes: GeneratedOutlineNode[] = []
    const refinedList = await Promise.all(
      topChapters.map((top) => {
        const matchedCriteria = top.scoringPointRefs.length > 0
          ? input.scoringCriteria.filter(c => top.scoringPointRefs.includes(c.id))
          : input.scoringCriteria
        return this.outlineRefineSkill.execute(ctx, {
          projectTitle: input.projectTitle,
          projectType: input.projectType,
          parentTitle: top.title,
          parentPages: top.targetPages,
          scoringCriteria: matchedCriteria,
          tenderRequirements: input.tenderRequirements,
          boqSummary: input.boqSummary,
        })
      }),
    )

    topChapters.forEach((top, topIdx) => {
      const topId = randomUUID()
      const topNumbering = String(topIdx + 1)
      allNodes.push({
        id: topId,
        parentId: null,
        level: 1,
        sortOrder: topIdx + 1,
        numbering: topNumbering,
        title: top.title,
        scoringPointRefs: top.scoringPointRefs,
        targetPages: top.targetPages,
        targetWords: Math.max(500, Math.round(top.targetPages * BID_WORDS_PER_PAGE)),
      })

      const subs = refinedList[topIdx] ?? []
      subs.forEach((sub, subIdx) => {
        allNodes.push({
          id: randomUUID(),
          parentId: topId,
          level: 2,
          sortOrder: subIdx + 1,
          numbering: `${topNumbering}.${subIdx + 1}`,
          title: sub.title,
          scoringPointRefs: sub.scoringPointRefs.length > 0 ? sub.scoringPointRefs : top.scoringPointRefs,
          targetPages: sub.targetPages,
          targetWords: sub.targetWords,
        })
      })
    })

    return allNodes
  }
}
