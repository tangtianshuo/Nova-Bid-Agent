/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户持久化任务契约与 SSE 事件结构定义（所有入队任务必须携带 TenantJobContext）
 */

import type { PlanTierCode } from '../../tenant/tenant.constants'
import type { AsyncTaskStatus } from '../entities/async-task.entity'

/** 跨 API/Worker 进程传递的强类型租户任务上下文（杜绝脱离 ALS 导致租户丢失） */
export interface TenantJobContext<TPayload extends Record<string, unknown> = Record<string, unknown>> {
  taskId: string
  tenantId: string
  operatorId: string | null
  planTier: PlanTierCode
  taskType: string
  payload: TPayload
  creditReservationId?: string | null
  traceId: string
}

/** 经 Redis Pub/Sub → SSE 推送给前端的标准事件载荷 */
export interface TaskSseEventPayload {
  taskId: string
  tenantId: string
  eventType: 'snapshot' | 'progress' | 'chunk' | 'completed' | 'failed' | 'cancelled' | 'heartbeat'
  status: AsyncTaskStatus
  progress: number
  stageMessage?: string | null
  chunk?: string
  resultSummary?: Record<string, unknown> | null
  errorMessage?: string | null
  timestamp: number
}

/** Worker 侧任务处理器执行上下文 */
export interface TaskExecutionHelpers {
  reportProgress: (progress: number, stageMessage: string, chunk?: string) => Promise<void>
  settlePartialCredits: (actualAmount: number, stepKey: string, remark?: string) => Promise<void>
}

export interface TaskHandlerResult {
  resultSummary?: Record<string, unknown>
  /** 最终需补核销的实际积分（若已分步核销则为剩余最后一步实扣，未传则按 0 结算余量退回） */
  actualCredits?: number
}

export type TenantTaskHandler<TPayload extends Record<string, unknown> = Record<string, unknown>> = (
  ctx: TenantJobContext<TPayload>,
  helpers: TaskExecutionHelpers,
) => Promise<TaskHandlerResult | void>
