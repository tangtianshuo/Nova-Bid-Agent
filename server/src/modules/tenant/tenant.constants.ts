/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: tenant 模块内置常量与域类型：07x-08x 种子固定 id、永久哨兵时间、套餐档位序与快照结构
 */

// ===== 种子固定 id（07x-08x 段，全部采用合法 UUID v4 形态） =====

/** 平台租户哨兵 id（与 common/constants/tenant.constants.ts 同值） */
export { PLATFORM_TENANT_CODE, PLATFORM_TENANT_ID } from '../../common/constants/tenant.constants'

/** 免费永久套餐 id */
export const PLAN_FREE_ID = '00000000-0000-4000-8000-000000000072'
/** 基础月付套餐 id */
export const PLAN_BASIC_MONTHLY_ID = '00000000-0000-4000-8000-000000000073'
/** 基础年付套餐 id */
export const PLAN_BASIC_YEARLY_ID = '00000000-0000-4000-8000-000000000074'
/** 专业月付套餐 id */
export const PLAN_PRO_MONTHLY_ID = '00000000-0000-4000-8000-000000000075'
/** 专业年付套餐 id */
export const PLAN_PRO_YEARLY_ID = '00000000-0000-4000-8000-000000000076'
/** 企业月付套餐 id */
export const PLAN_ENTERPRISE_MONTHLY_ID = '00000000-0000-4000-8000-000000000077'
/** 企业年付套餐 id */
export const PLAN_ENTERPRISE_YEARLY_ID = '00000000-0000-4000-8000-000000000078'
/** 平台专属永久套餐 id */
export const PLAN_PLATFORM_ID = '00000000-0000-4000-8000-000000000079'

/** 平台租户订阅实例 id */
export const PLATFORM_SUBSCRIPTION_ID = '00000000-0000-4000-8000-000000000081'
/** 平台租户积分账户 id */
export const PLATFORM_CREDIT_ACCOUNT_ID = '00000000-0000-4000-8000-000000000082'

// ===== 业务常量 =====

/** 永久套餐到期时间哨兵（UTC 2999-12-31 23:59:59，与 AppHub S2 约定对齐） */
export const PERMANENT_EXPIRE_AT = new Date('2999-12-31T23:59:59.000Z')

/** 免费套餐编码 */
export const FREE_PLAN_CODE = 'free_permanent'

/** 套餐档位类型 */
export type PlanTierCode = 'free' | 'basic' | 'pro' | 'enterprise'

/** 套餐周期类型 */
export type PlanPeriodType = 'monthly' | 'quarterly' | 'yearly' | 'permanent'

/** 套餐上下架状态 */
export type PlanStatus = 'on' | 'off'

/** 订单渠道 */
export type OrderChannel = 'console' | 'offline' | 'free'

/** 订单状态 */
export type OrderStatus = 'pending' | 'paid' | 'closed'

/** 积分流水类型 */
export type CreditTxType = 'grant' | 'consume' | 'refund' | 'expire' | 'adjust'

/** 积分流水来源 */
export type CreditTxSource = 'subscription' | 'order' | 'manual' | 'ai'

/** 套餐档位排序权重（用于升级/降级方向判定） */
export const PLAN_TIER_RANK: Record<PlanTierCode, number> = {
  free: 0,
  basic: 1,
  pro: 2,
  enterprise: 3,
}

/** 套餐档位默认租户级并发 AI 任务数上限（防吵闹邻居，可在 quotasSnapshot 中覆写） */
export const TIER_DEFAULT_CONCURRENT_TASKS: Record<PlanTierCode, number> = {
  free: 1,
  basic: 2,
  pro: 5,
  enterprise: 10,
}

/** 套餐档位默认单份标书最大生成页数上限 */
export const TIER_DEFAULT_MAX_PAGES_PER_BID: Record<PlanTierCode, number> = {
  free: 50,
  basic: 200,
  pro: 1000,
  enterprise: 5000,
}

/** BullMQ 分级优先级权重（数值越小优先级越高：企业 > 专业 > 基础 > 免费） */
export const TIER_TASK_PRIORITY: Record<PlanTierCode, number> = {
  enterprise: 1,
  pro: 5,
  basic: 10,
  free: 20,
}

/** 订阅开通/升级时冻结的配额与功能快照（修改套餐不追溯存量订阅） */
export interface QuotasSnapshot {
  maxUsers: number
  maxDepts: number
  maxStorageMb: number
  creditsPerPeriod: number
  /** 可选扩展：租户并发 AI 任务上限（缺省按套餐档位默认值兜底） */
  maxConcurrentAiTasks?: number
  /** 可选扩展：单份标书最大生成页数上限 */
  maxPagesPerBid?: number
  featureApi: boolean
  featureSso: boolean
  featureExport: boolean
  featureBranding: boolean
}

/** 邮箱验证码默认有效期（10 分钟） */
export const EMAIL_CODE_TTL_MS = 10 * 60 * 1000

/** 同一邮箱/IP 发送验证码冷却时间（60 秒） */
export const EMAIL_CODE_COOLDOWN_MS = 60 * 1000
