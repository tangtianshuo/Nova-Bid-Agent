/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户共享积分接口：双余额池账户、流水、按成员聚合用量与平台手工调整
 */
import { http } from '../http'
import type { PageParam, PageResult } from '../http'

export type CreditTxType = 'grant' | 'consume' | 'refund' | 'expire' | 'adjust'

export interface CreditAccountVO {
  tenantId: string
  periodBalance: number
  bonusBalance: number
  totalBalance: number
  periodGranted: number
  periodStart: number
  periodEnd: number
  totalGranted: number
  totalConsumed: number
}

export interface CreditTransactionVO {
  id: string
  tenantId: string
  memberId: string | null
  type: CreditTxType
  amount: number
  periodDelta: number
  bonusDelta: number
  balanceAfter: number
  source: string
  bizType: string | null
  bizId: string | null
  idempotencyKey: string
  remark: string | null
  createTime: number
}

export interface CreditTransactionPageParam extends PageParam {
  type?: CreditTxType
  bizType?: string
}

export interface CreditAdjustPayload {
  tenantId: string
  amount: number
  remark: string
  idempotencyKey?: string
}

export async function getCreditAccount(
  options?: { silentError?: boolean },
): Promise<CreditAccountVO> {
  const { data } = await http.get<CreditAccountVO>('/tenant/credit/account', {
    silentError: options?.silentError,
  })
  return data
}

export async function getCreditTransactions(
  params: CreditTransactionPageParam,
): Promise<PageResult<CreditTransactionVO>> {
  const { data } = await http.get<PageResult<CreditTransactionVO>>('/tenant/credit/transactions', { params })
  return data
}

export async function adjustCredits(payload: CreditAdjustPayload): Promise<void> {
  await http.post('/tenant/credit/adjust', payload)
}
