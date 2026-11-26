/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库目录树接口封装
 */

import { http } from '@/api/http'

export type KbType = 'doc' | 'image' | 'product'

export interface KbCategoryTreeNodeVO {
  id: string
  kbType: KbType
  parentId: string | null
  name: string
  sort: number
  children: KbCategoryTreeNodeVO[]
}

export async function getKbCategoryTree(kbType: KbType): Promise<KbCategoryTreeNodeVO[]> {
  const { data } = await http.get<KbCategoryTreeNodeVO[]>('/kb/categories/tree', { params: { kbType } })
  return data ?? []
}

export async function createKbCategory(payload: {
  kbType: KbType
  parentId?: string | null
  name: string
  sort?: number
}): Promise<KbCategoryTreeNodeVO> {
  const { data } = await http.post<KbCategoryTreeNodeVO>('/kb/categories', payload)
  return data!
}

export async function updateKbCategory(payload: {
  id: string
  parentId?: string | null
  name?: string
  sort?: number
}): Promise<KbCategoryTreeNodeVO> {
  const { data } = await http.put<KbCategoryTreeNodeVO>('/kb/categories', payload)
  return data!
}

export async function deleteKbCategory(id: string): Promise<void> {
  await http.delete<null>(`/kb/categories/${id}`)
}
