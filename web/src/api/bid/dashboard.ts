/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: AI 编标经营与效能分析看板 API 客户端
 */
import { http } from '../http'
import type { PageParam, PageResult } from '../http'

export type DashboardRange = '7d' | '30d' | 'quarter' | 'year'
export type EfficiencyDimension = 'dept' | 'user'
export type DashboardStageGroup = 'creating' | 'outlining' | 'writing' | 'exported'

export interface DashboardOverviewVO {
  activeProposals: number
  activeMomPercent: number
  monthWords: number
  todayWords: number
  monthCompleted: number
  todayCompleted: number
  avgDurationDays: number
  avgDurationMomPercent: number
}

export interface DashboardStageDistributionItemVO {
  stage: DashboardStageGroup
  label: string
  count: number
  ratio: number
}

export interface DashboardEfficiencyItemVO {
  id: string
  name: string
  projectCount: number
  proposalCount: number
  totalWords: number
}

export interface DashboardTrackingItemVO {
  proposalId: string
  projectId: string
  projectTitle: string
  proposalName: string
  deptName: string
  ownerName: string
  stageGroup: DashboardStageGroup
  stageLabel: string
  progressPercent: number
  totalWords: number
  targetWords: number
  updateTime: string
}

export interface DashboardTrackingParam extends PageParam {
  range?: DashboardRange
  stage?: DashboardStageGroup
  keyword?: string
}

export async function getBidDashboardOverview(
  options?: { silentError?: boolean },
): Promise<DashboardOverviewVO> {
  const { data } = await http.get<DashboardOverviewVO>('/bid/dashboard/overview', {
    silentError: options?.silentError,
  })
  return data
}

export async function getBidDashboardStageDistribution(
  range: DashboardRange = '30d',
): Promise<DashboardStageDistributionItemVO[]> {
  const { data } = await http.get<DashboardStageDistributionItemVO[]>('/bid/dashboard/stage-distribution', {
    params: { range },
  })
  return data
}

export async function getBidDashboardEfficiency(
  range: DashboardRange = '30d',
  dimension: EfficiencyDimension = 'dept',
): Promise<DashboardEfficiencyItemVO[]> {
  const { data } = await http.get<DashboardEfficiencyItemVO[]>('/bid/dashboard/efficiency', {
    params: { range, dimension },
  })
  return data
}

export async function getBidDashboardTracking(
  params: DashboardTrackingParam,
  options?: { silentError?: boolean },
): Promise<PageResult<DashboardTrackingItemVO>> {
  const { data } = await http.get<PageResult<DashboardTrackingItemVO>>('/bid/dashboard/tracking', {
    params,
    silentError: options?.silentError,
  })
  return data
}
