/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: AI 编标经营与效能分析看板服务：全量接入 DataScopeService，聚合 4 大核心 KPI、4 阶段占比、部门/人员效能排行与项目追踪明细
 */
import { Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { DataScopeType } from '../../../common/data-scope/data-scope.constants'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { DataScopeService } from '../../system/data-scope.service'
import { DeptEntity } from '../../system/entities/dept.entity'
import { UserEntity } from '../../system/entities/user.entity'
import { BID_WORDS_PER_PAGE } from '../bid.constants'
import { BidChapterEntity } from '../entities/bid-chapter.entity'
import { BidProjectEntity } from '../entities/bid-project.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'
import type {
  DashboardEfficiencyDto,
  DashboardEfficiencyItemVo,
  DashboardOverviewVo,
  DashboardRange,
  DashboardStageDistributionItemVo,
  DashboardStageGroup,
  DashboardTrackingDto,
  DashboardTrackingItemVo,
} from './dto/bid-dashboard.dto'

const STAGE_LABELS: Record<DashboardStageGroup, string> = {
  creating: '创建中',
  outlining: '目录生成中',
  writing: '正文生成中',
  exported: '已导出',
}

@Injectable()
export class BidDashboardService {
  constructor(
    @InjectRepository(BidProposalEntity)
    private readonly proposalRepo: Repository<BidProposalEntity>,
    @InjectRepository(BidProjectEntity)
    private readonly projectRepo: Repository<BidProjectEntity>,
    @InjectRepository(BidChapterEntity)
    private readonly chapterRepo: Repository<BidChapterEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @Optional()
    private readonly dataScopeService?: DataScopeService,
  ) {}

  /** 顶部 4 大核心 KPI 概览 */
  async getOverview(): Promise<DashboardOverviewVo> {
    const proposals = await this.loadScopedProposals()
    const now = new Date()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())

    const activeProposals = proposals.filter(p => p.stage !== 'exported').length
    const prevMonthActive = proposals.filter(
      p => p.createTime < monthStart && (!p.exportedAt || p.exportedAt >= prevMonthStart),
    ).length
    const activeMomPercent = this.calcMomPercent(activeProposals, prevMonthActive)

    const monthProposals = proposals.filter(p => p.updateTime >= monthStart)
    const todayProposals = proposals.filter(p => p.updateTime >= todayStart)
    const monthWords = monthProposals.reduce((sum, p) => sum + (p.totalWords ?? 0), 0)
    const todayWords = todayProposals.reduce((sum, p) => sum + (p.totalWords ?? 0), 0)

    const monthCompletedList = proposals.filter(
      p => p.stage === 'exported' && (p.exportedAt ?? p.updateTime) >= monthStart,
    )
    const todayCompleted = monthCompletedList.filter(
      p => (p.exportedAt ?? p.updateTime) >= todayStart,
    ).length

    const prevCompletedList = proposals.filter((p) => {
      const doneAt = p.exportedAt ?? p.updateTime
      return p.stage === 'exported' && doneAt >= prevMonthStart && doneAt < monthStart
    })

    const avgDurationDays = this.calcAvgDurationDays(monthCompletedList)
    const prevAvgDurationDays = this.calcAvgDurationDays(prevCompletedList)
    const avgDurationMomPercent = this.calcMomPercent(avgDurationDays, prevAvgDurationDays)

    return {
      activeProposals,
      activeMomPercent,
      monthWords,
      todayWords,
      monthCompleted: monthCompletedList.length,
      todayCompleted,
      avgDurationDays,
      avgDurationMomPercent,
    }
  }

  /** 4 阶段项目占比 */
  async getStageDistribution(range: DashboardRange = '30d'): Promise<DashboardStageDistributionItemVo[]> {
    const since = this.resolveRangeStart(range)
    const proposals = (await this.loadScopedProposals()).filter(p => p.createTime >= since)
    const total = proposals.length

    const counts: Record<DashboardStageGroup, number> = {
      creating: 0,
      outlining: 0,
      writing: 0,
      exported: 0,
    }
    for (const p of proposals) {
      counts[this.mapStageGroup(p.stage)] += 1
    }

    const stages: DashboardStageGroup[] = ['creating', 'outlining', 'writing', 'exported']
    return stages.map(stage => ({
      stage,
      label: STAGE_LABELS[stage],
      count: counts[stage],
      ratio: total > 0 ? Number(((counts[stage] / total) * 100).toFixed(1)) : 0,
    }))
  }

  /** 部门统计 / 人员效能双视图排行 */
  async getEfficiency(dto: DashboardEfficiencyDto): Promise<DashboardEfficiencyItemVo[]> {
    const range = dto.range ?? '30d'
    const dimension = dto.dimension ?? 'dept'
    const since = this.resolveRangeStart(range)
    const proposals = (await this.loadScopedProposals()).filter(p => p.createTime >= since)
    if (proposals.length === 0)
      return []

    const bucket = new Map<string, { projectIds: Set<string>, proposalCount: number, totalWords: number }>()
    for (const p of proposals) {
      const key = dimension === 'dept' ? (p.deptId ?? 'unassigned') : (p.creator ?? 'unassigned')
      const entry = bucket.get(key) ?? { projectIds: new Set<string>(), proposalCount: 0, totalWords: 0 }
      entry.projectIds.add(p.projectId)
      entry.proposalCount += 1
      entry.totalWords += p.totalWords ?? 0
      bucket.set(key, entry)
    }

    const realIds = [...bucket.keys()].filter(k => k !== 'unassigned')
    const nameMap = new Map<string, string>()
    if (realIds.length > 0) {
      if (dimension === 'dept') {
        const depts = await this.deptRepo.find({ where: { id: In(realIds) } })
        for (const d of depts)
          nameMap.set(d.id, d.name)
      }
      else {
        const users = await this.userRepo.find({ where: { id: In(realIds) } })
        for (const u of users)
          nameMap.set(u.id, u.nickname ?? u.username)
      }
    }

    return [...bucket.entries()]
      .map(([id, agg]) => ({
        id,
        name: id === 'unassigned'
          ? (dimension === 'dept' ? '未分配部门' : '系统成员')
          : (nameMap.get(id) ?? (dimension === 'dept' ? '未命名部门' : '未知成员')),
        projectCount: agg.projectIds.size,
        proposalCount: agg.proposalCount,
        totalWords: agg.totalWords,
      }))
      .sort((a, b) => b.totalWords - a.totalWords || b.proposalCount - a.proposalCount)
      .slice(0, 12)
  }

  /** 项目追踪分页明细表 */
  async getTracking(dto: DashboardTrackingDto): Promise<PageResult<DashboardTrackingItemVo>> {
    const since = dto.range ? this.resolveRangeStart(dto.range) : null
    let proposals = await this.loadScopedProposals()
    if (since)
      proposals = proposals.filter(p => p.createTime >= since)
    if (dto.stage)
      proposals = proposals.filter(p => this.mapStageGroup(p.stage) === dto.stage)

    const projectIds = [...new Set(proposals.map(p => p.projectId))]
    const projects = projectIds.length > 0
      ? await this.projectRepo.find({ where: { id: In(projectIds) } })
      : []
    const projectMap = new Map(projects.map(p => [p.id, p]))

    const kw = dto.keyword?.trim().toLowerCase()
    if (kw) {
      proposals = proposals.filter((p) => {
        const projTitle = projectMap.get(p.projectId)?.title?.toLowerCase() ?? ''
        return projTitle.includes(kw) || p.name.toLowerCase().includes(kw)
      })
    }

    proposals.sort((a, b) => b.updateTime.getTime() - a.updateTime.getTime())
    const total = proposals.length
    const start = (dto.pageNo - 1) * dto.pageSize
    const pageRows = proposals.slice(start, start + dto.pageSize)
    if (pageRows.length === 0)
      return { list: [], total }

    const deptIds = [...new Set(pageRows.map(p => p.deptId).filter((v): v is string => Boolean(v)))]
    const userIds = [...new Set(pageRows.map(p => p.creator).filter((v): v is string => Boolean(v)))]
    const pageProposalIds = pageRows.map(p => p.id)

    const [depts, users, chapters] = await Promise.all([
      deptIds.length > 0 ? this.deptRepo.find({ where: { id: In(deptIds) } }) : Promise.resolve([]),
      userIds.length > 0 ? this.userRepo.find({ where: { id: In(userIds) } }) : Promise.resolve([]),
      this.chapterRepo.find({ where: { proposalId: In(pageProposalIds) } }),
    ])

    const deptMap = new Map(depts.map(d => [d.id, d.name]))
    const userMap = new Map(users.map(u => [u.id, u.nickname ?? u.username]))
    const chapterStats = new Map<string, { total: number, done: number }>()
    for (const ch of chapters) {
      const st = chapterStats.get(ch.proposalId) ?? { total: 0, done: 0 }
      st.total += 1
      if (ch.status === 'generated' || ch.status === 'edited' || ch.actualWords > 0)
        st.done += 1
      chapterStats.set(ch.proposalId, st)
    }

    const list: DashboardTrackingItemVo[] = pageRows.map((p) => {
      const stageGroup = this.mapStageGroup(p.stage)
      const st = chapterStats.get(p.id)
      const progressPercent = stageGroup === 'exported'
        ? 100
        : st && st.total > 0
          ? Math.min(99, Math.round((st.done / st.total) * 100))
          : stageGroup === 'outlining'
            ? 25
            : stageGroup === 'writing'
              ? 40
              : 10

      return {
        proposalId: p.id,
        projectId: p.projectId,
        projectTitle: projectMap.get(p.projectId)?.title ?? '未命名项目',
        proposalName: p.name,
        deptName: p.deptId ? (deptMap.get(p.deptId) ?? '未命名部门') : '默认部门',
        ownerName: p.creator ? (userMap.get(p.creator) ?? '系统成员') : '系统成员',
        stageGroup,
        stageLabel: STAGE_LABELS[stageGroup],
        progressPercent,
        totalWords: p.totalWords ?? 0,
        targetWords: (p.targetPages ?? 50) * BID_WORDS_PER_PAGE,
        updateTime: p.updateTime,
      }
    })

    return { list, total }
  }

  private async loadScopedProposals(): Promise<BidProposalEntity[]> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const qb = this.proposalRepo
      .createQueryBuilder('p')
      .where('p.tenant_id = :tenantId', { tenantId })

    if (this.dataScopeService && requestContext.userId) {
      const resolvedScope = await this.dataScopeService.resolveScope(requestContext.userId, tenantId)
      if (resolvedScope.scope !== DataScopeType.ALL)
        this.dataScopeService.applyToQueryBuilder(qb, 'p', resolvedScope)
    }

    return qb.orderBy('p.update_time', 'DESC').getMany()
  }

  private mapStageGroup(stage: string): DashboardStageGroup {
    if (stage === 'exported')
      return 'exported'
    if (stage === 'step4_writing')
      return 'writing'
    if (stage === 'step3_outline')
      return 'outlining'
    return 'creating'
  }

  private resolveRangeStart(range: DashboardRange): Date {
    const now = Date.now()
    const dayMs = 86_400_000
    if (range === '7d')
      return new Date(now - 7 * dayMs)
    if (range === 'quarter')
      return new Date(now - 90 * dayMs)
    if (range === 'year')
      return new Date(now - 365 * dayMs)
    return new Date(now - 30 * dayMs)
  }

  private calcAvgDurationDays(list: BidProposalEntity[]): number {
    if (list.length === 0)
      return 0
    const totalDays = list.reduce((sum, p) => {
      const doneAt = (p.exportedAt ?? p.updateTime).getTime()
      const diffMs = Math.max(0, doneAt - p.createTime.getTime())
      return sum + diffMs / 86_400_000
    }, 0)
    return Number((totalDays / list.length).toFixed(1))
  }

  private calcMomPercent(current: number, previous: number): number {
    if (previous <= 0)
      return current > 0 ? 100 : 0
    return Number((((current - previous) / previous) * 100).toFixed(1))
  }
}
