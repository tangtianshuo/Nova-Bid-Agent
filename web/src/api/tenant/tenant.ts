/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户管理接口：平台 CRUD、租户切换器下拉与个人租户升级企业
 */
import { http } from '../http'
import type { PageParam, PageResult } from '../http'

export type TenantType = 'personal' | 'enterprise'

export interface TenantVO {
  id: string
  code: string
  name: string
  tenantType: TenantType
  status: boolean
  isPlatform: boolean
  contactName: string | null
  contactPhone: string | null
  contactEmail: string | null
  remark: string | null
  planName?: string | null
  expireAt?: number | null
  userCount?: number
  creditBalance?: number
  createTime: number
}

export interface TenantSimpleVO {
  id: string
  code: string
  name: string
  tenantType: TenantType
  isPlatform: boolean
}

export interface TenantPageParam extends PageParam {
  name?: string
  code?: string
  tenantType?: TenantType
  status?: boolean
}

export interface TenantCreateData {
  code: string
  name: string
  tenantType?: TenantType
  contactName?: string
  contactPhone?: string
  contactEmail?: string
  remark?: string
  adminUsername?: string
  adminPassword?: string
}

export interface TenantUpdateData {
  id: string
  name: string
  tenantType?: TenantType
  status: boolean
  contactName?: string
  contactPhone?: string
  contactEmail?: string
  remark?: string
}

export async function getTenantPage(params: TenantPageParam): Promise<PageResult<TenantVO>> {
  const { data } = await http.get<PageResult<TenantVO>>('/tenant/tenant/page', { params })
  return data
}

export async function listEnabledTenants(): Promise<TenantSimpleVO[]> {
  const { data } = await http.get<TenantSimpleVO[]>('/tenant/tenant/list')
  return data
}

export async function createTenant(payload: TenantCreateData): Promise<string> {
  const { data } = await http.post<string>('/tenant/tenant/create', payload)
  return data
}

export async function updateTenant(payload: TenantUpdateData): Promise<void> {
  await http.put<null>('/tenant/tenant/update', payload)
}

export async function deleteTenant(id: string): Promise<void> {
  await http.delete<null>(`/tenant/tenant/delete/${id}`)
}

export async function upgradeEnterprise(name?: string): Promise<TenantVO> {
  const { data } = await http.post<TenantVO>('/tenant/tenant/upgrade-enterprise', { name })
  return data
}

export interface TenantAiConfigVO {
  tenantId: string
  baseUrl: string
  model: string
  reasoningModel: string
  hasApiKey: boolean
  maskedApiKey: string
  imageModel: string
  imageSize: string
  imageBaseUrl: string
  hasImageApiKey: boolean
  maskedImageApiKey: string
  embeddingModel: string
  embeddingBaseUrl: string
  hasEmbeddingApiKey: boolean
  maskedEmbeddingApiKey: string
}

export interface TenantAiConfigSaveData {
  baseUrl?: string
  apiKey?: string
  clearApiKey?: boolean
  model?: string
  reasoningModel?: string
  imageModel?: string
  imageSize?: string
  imageBaseUrl?: string
  imageApiKey?: string
  clearImageApiKey?: boolean
  embeddingModel?: string
  embeddingBaseUrl?: string
  embeddingApiKey?: string
  clearEmbeddingApiKey?: boolean
}

export interface TenantAiConfigTestVO {
  ok: boolean
  mode: 'live' | 'mock'
  latencyMs: number
  message: string
  modelsCount?: number
}

export async function getTenantAiConfig(tenantId: string): Promise<TenantAiConfigVO> {
  const { data } = await http.get<TenantAiConfigVO>(`/tenant/tenant/${tenantId}/ai-config`)
  return data
}

export async function saveTenantAiConfig(
  tenantId: string,
  payload: TenantAiConfigSaveData,
): Promise<TenantAiConfigVO> {
  const { data } = await http.put<TenantAiConfigVO>(`/tenant/tenant/${tenantId}/ai-config`, payload)
  return data
}

export async function testTenantAiConfig(
  tenantId: string,
  payload: TenantAiConfigSaveData,
): Promise<TenantAiConfigTestVO> {
  const { data } = await http.post<TenantAiConfigTestVO>(`/tenant/tenant/${tenantId}/ai-config/test`, payload)
  return data
}
