/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订阅与订单接口：当前订阅聚合查询、租户自助下单、平台订单分页与线下收款确认
 */
import { http } from '../http'
import type { PageParam, PageResult } from '../http'
import type { CreditAccountVO } from './credit'
import type { PlanPeriodType, PlanTierCode } from './plan'

export interface QuotasSnapshotVO {
  maxUsers: number
  maxDepts: number
  maxStorageMb: number
  creditsPerPeriod: number
  featureApi: boolean
  featureSso: boolean
  featureExport: boolean
  featureBranding: boolean
}

export interface SubscriptionVO {
  id: string
  tenantId: string
  tenantName?: string
  planId: string
  planName: string
  tierCode: PlanTierCode
  periodType: PlanPeriodType
  quotasSnapshot: QuotasSnapshotVO
  startAt: number
  expireAt: number
  lastRenewAt: number | null
  active: boolean
  isPermanent: boolean
  createTime: number
}

export interface CurrentSubscriptionVO {
  subscription: SubscriptionVO | null
  credit: CreditAccountVO | null
  usage: {
    users: number
    depts: number
  }
  tenant: {
    id: string
    code: string
    name: string
    tenantType: 'personal' | 'enterprise'
    isPlatform: boolean
  } | null
}

export interface OrderVO {
  id: string
  orderNo: string
  tenantId: string
  tenantName?: string
  planId: string
  planName: string
  periodType: PlanPeriodType
  amount: number
  channel: 'console' | 'offline' | 'free'
  status: 'pending' | 'paid' | 'closed'
  transactionId: string | null
  paidAt: number | null
  remark: string | null
  createTime: number
}

export interface SubscriptionPageParam extends PageParam {
  tenantId?: string
  tierCode?: PlanTierCode
}

export interface OrderPageParam extends PageParam {
  tenantId?: string
  status?: 'pending' | 'paid' | 'closed'
  channel?: 'console' | 'offline' | 'free'
}

export async function getCurrentSubscription(): Promise<CurrentSubscriptionVO> {
  const { data } = await http.get<CurrentSubscriptionVO>('/tenant/subscription/current')
  return data
}

export async function getSubscriptionPage(params: SubscriptionPageParam): Promise<PageResult<SubscriptionVO>> {
  const { data } = await http.get<PageResult<SubscriptionVO>>('/tenant/subscription/page', { params })
  return data
}

export async function createSubscriptionOrder(planId: string, remark?: string): Promise<OrderVO> {
  const { data } = await http.post<OrderVO>('/tenant/subscription/order', { planId, remark })
  return data
}

export async function getOrderPage(params: OrderPageParam): Promise<PageResult<OrderVO>> {
  const { data } = await http.get<PageResult<OrderVO>>('/tenant/order/page', { params })
  return data
}

export async function getMyOrderPage(params: OrderPageParam): Promise<PageResult<OrderVO>> {
  const { data } = await http.get<PageResult<OrderVO>>('/tenant/order/my-page', { params })
  return data
}

export async function confirmOrder(payload: {
  orderId: string
  transactionId?: string
  remark?: string
}): Promise<OrderVO> {
  const { data } = await http.post<OrderVO>('/tenant/order/confirm', payload)
  return data
}

export async function closeOrder(orderId: string): Promise<void> {
  await http.post<null>(`/tenant/order/close/${orderId}`)
}
