/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户级配置覆盖接口封装：列表查询（敏感项脱敏）、新增/更新（AES-256-GCM 加密）与删除
 */

import { http } from '@/api/http'

export interface TenantConfigVO {
  id: string
  configKey: string
  configValue: Record<string, unknown>
  isSecret: boolean
  remark: string | null
  updateTime: number
}

export interface TenantConfigUpsertData {
  configKey: string
  configValue: Record<string, unknown>
  isSecret?: boolean
  remark?: string
}

export async function getTenantConfigList(): Promise<TenantConfigVO[]> {
  const { data } = await http.get<TenantConfigVO[]>('/tenant/config/list')
  return data ?? []
}

export async function upsertTenantConfig(payload: TenantConfigUpsertData): Promise<TenantConfigVO> {
  const { data } = await http.put<TenantConfigVO>('/tenant/config/upsert', payload)
  return data!
}

export async function deleteTenantConfig(configKey: string): Promise<void> {
  await http.delete<null>(`/tenant/config/${encodeURIComponent(configKey)}`)
}
