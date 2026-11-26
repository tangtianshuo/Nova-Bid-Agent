/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订阅套餐接口：平台套餐 CRUD 与在售套餐列表
 */
import { http } from '../http'
import type { PageParam, PageResult } from '../http'

export type PlanTierCode = 'free' | 'basic' | 'pro' | 'enterprise'
export type PlanPeriodType = 'monthly' | 'quarterly' | 'yearly' | 'permanent'
export type PlanStatus = 'on' | 'off'

export interface PlanVO {
  id: string
  code: string
  name: string
  tierCode: PlanTierCode
  periodType: PlanPeriodType
  durationMonths: number
  price: number
  originalPrice: number
  maxUsers: number
  maxDepts: number
  maxStorageMb: number
  creditsPerPeriod: number
  featureApi: boolean
  featureSso: boolean
  featureExport: boolean
  featureBranding: boolean
  status: PlanStatus
  sort: number
  remark: string | null
  createTime: number
}

export interface PlanPageParam extends PageParam {
  name?: string
  tierCode?: PlanTierCode
  status?: PlanStatus
}

export interface PlanCreateData {
  code: string
  name: string
  tierCode: PlanTierCode
  periodType: PlanPeriodType
  durationMonths: number
  price: number
  originalPrice?: number
  maxUsers: number
  maxDepts: number
  creditsPerPeriod: number
  featureApi?: boolean
  featureSso?: boolean
  featureExport?: boolean
  featureBranding?: boolean
  status?: PlanStatus
  sort?: number
  remark?: string
}

export interface PlanUpdateData {
  id: string
  name: string
  price: number
  originalPrice?: number
  maxUsers: number
  maxDepts: number
  creditsPerPeriod: number
  featureApi?: boolean
  featureSso?: boolean
  featureExport?: boolean
  featureBranding?: boolean
  status: PlanStatus
  sort?: number
  remark?: string
}

export async function getPlanPage(params: PlanPageParam): Promise<PageResult<PlanVO>> {
  const { data } = await http.get<PageResult<PlanVO>>('/tenant/plan/page', { params })
  return data
}

export async function listActivePlans(): Promise<PlanVO[]> {
  const { data } = await http.get<PlanVO[]>('/tenant/plan/list')
  return data
}

export async function createPlan(payload: PlanCreateData): Promise<string> {
  const { data } = await http.post<string>('/tenant/plan/create', payload)
  return data
}

export async function updatePlan(payload: PlanUpdateData): Promise<void> {
  await http.put<null>('/tenant/plan/update', payload)
}

export async function deletePlan(id: string): Promise<void> {
  await http.delete<null>(`/tenant/plan/delete/${id}`)
}
