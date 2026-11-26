/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户异步任务中心接口封装：分页查询、详情、取消任务与 SSE 实时进度订阅
 */

import { http } from '@/api/http'
import type { PageParam, PageResult } from '@/api/http'
import { connectSse } from '@/api/sse'

export type AsyncTaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'

export interface AsyncTaskVO {
  id: string
  operatorId: string | null
  taskType: string
  bizType: string | null
  bizId: string | null
  status: AsyncTaskStatus
  progress: number
  stageMessage: string | null
  resultSummary: Record<string, unknown> | null
  errorCode: string | null
  errorMessage: string | null
  creditReservationId: string | null
  startedAt: number | null
  finishedAt: number | null
  createTime: number
}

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

export interface AsyncTaskPageParam extends Partial<PageParam> {
  taskType?: string
  status?: AsyncTaskStatus
}

export async function getTaskPage(params: AsyncTaskPageParam): Promise<PageResult<AsyncTaskVO>> {
  const { data } = await http.get<PageResult<AsyncTaskVO>>('/infra/tasks/page', { params })
  return data!
}

export async function getTaskDetail(id: string): Promise<AsyncTaskVO> {
  const { data } = await http.get<AsyncTaskVO>(`/infra/tasks/${id}`)
  return data!
}

export async function cancelTask(id: string): Promise<AsyncTaskVO> {
  const { data } = await http.post<AsyncTaskVO>(`/infra/tasks/${id}/cancel`, {})
  return data!
}

export function subscribeTaskStream(
  taskId: string,
  handlers: {
    onEvent: (payload: TaskSseEventPayload) => void
    onError?: (err: unknown) => void
    onClose?: () => void
    signal?: AbortSignal
  },
): Promise<void> {
  return connectSse<TaskSseEventPayload>({
    path: `/infra/tasks/${taskId}/stream`,
    onMessage: (_eventType, data) => handlers.onEvent(data),
    onError: handlers.onError,
    onClose: handlers.onClose,
    signal: handlers.signal,
  })
}
