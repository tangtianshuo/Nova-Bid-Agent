/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 全局 SSE 流式客户端封装：基于 @microsoft/fetch-event-source 自动注入 Bearer Token 与平台跨租户 X-Tenant-Id 请求头
 */

import { fetchEventSource, type EventSourceMessage } from '@microsoft/fetch-event-source'

import { getActiveTenantId } from '@/utils/tenant'

export interface SseConnectOptions<T = unknown> {
  /** 相对 /api 的路径，如 /infra/tasks/:id/stream */
  path: string
  onMessage: (eventType: string, data: T) => void
  onError?: (err: unknown) => void
  onClose?: () => void
  signal?: AbortSignal
}

/**
 * 发起带鉴权头的 SSE 流式连接（用于 AI 流式写标正文与长任务进度订阅）
 */
export function connectSse<T = unknown>(options: SseConnectOptions<T>): Promise<void> {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')
  const url = `${baseUrl}/${options.path.replace(/^\/+/, '')}`

  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
  }
  const token = localStorage.getItem('N1_TOKEN')
  if (token)
    headers.Authorization = `Bearer ${token}`
  const activeTenantId = getActiveTenantId()
  if (activeTenantId)
    headers['X-Tenant-Id'] = activeTenantId

  return fetchEventSource(url, {
    method: 'GET',
    headers,
    signal: options.signal,
    openWhenHidden: true,
    onmessage(ev: EventSourceMessage) {
      if (!ev.data)
        return
      try {
        const parsed = JSON.parse(ev.data) as T
        options.onMessage(ev.event || 'message', parsed)
      }
      catch {
        options.onMessage(ev.event || 'message', ev.data as unknown as T)
      }
    },
    onclose() {
      options.onClose?.()
    },
    onerror(err) {
      options.onError?.(err)
      // 显式抛错终止无限自动重连（由业务决定重连策略）
      throw err
    },
  })
}
