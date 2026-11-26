/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业结构化产品库接口封装
 */

import { http } from '@/api/http'
import type { PageParam, PageResult } from '@/api/http'

export interface KbProductVO {
  id: string
  categoryId: string | null
  name: string
  productType: string | null
  modelSpec: string | null
  unit: string | null
  brand: string | null
  techParams: Record<string, string>
  description: string | null
  sourceFileId: string | null
  createTime: number
  updateTime: number
}

export interface KbProductPageParam extends Partial<PageParam> {
  categoryId?: string
  keyword?: string
}

export interface KbProductSavePayload {
  categoryId?: string | null
  name: string
  productType?: string | null
  modelSpec?: string | null
  unit?: string | null
  brand?: string | null
  techParams?: Record<string, string>
  description?: string | null
}

export async function getKbProductPage(params: KbProductPageParam): Promise<PageResult<KbProductVO>> {
  const { data } = await http.get<PageResult<KbProductVO>>('/kb/products/page', { params })
  return data!
}

export async function createKbProduct(payload: KbProductSavePayload): Promise<KbProductVO> {
  const { data } = await http.post<KbProductVO>('/kb/products', payload)
  return data!
}

export async function updateKbProduct(id: string, payload: KbProductSavePayload): Promise<KbProductVO> {
  const { data } = await http.put<KbProductVO>(`/kb/products/${id}`, payload)
  return data!
}

export async function deleteKbProduct(id: string): Promise<void> {
  await http.delete<null>(`/kb/products/${id}`)
}

export async function aiImportKbProducts(payload: {
  fileAssetId: string
  categoryId?: string | null
}): Promise<{ taskId: string }> {
  const { data } = await http.post<{ taskId: string }>('/kb/products/ai-import', payload)
  return data!
}
