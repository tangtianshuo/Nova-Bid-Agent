/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 平台管理员跨租户代管 localStorage 读写工具（键 N1_ACTIVE_TENANT_ID，与 http.ts 请求拦截器共享）
 */

const ACTIVE_TENANT_KEY = 'N1_ACTIVE_TENANT_ID'

export function getActiveTenantId(): string | null {
  return localStorage.getItem(ACTIVE_TENANT_KEY)
}

export function setActiveTenantId(tenantId: string): void {
  localStorage.setItem(ACTIVE_TENANT_KEY, tenantId)
}

export function removeActiveTenantId(): void {
  localStorage.removeItem(ACTIVE_TENANT_KEY)
}
