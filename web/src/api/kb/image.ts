/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业图库接口封装
 */

import { http } from '@/api/http'
import type { PageParam, PageResult } from '@/api/http'

export interface KbImageVO {
  id: string
  categoryId: string | null
  fileAssetId: string
  sourceDocId: string | null
  title: string
  caption: string | null
  tags: string[]
  width: number | null
  height: number | null
  parseStatus: 'pending' | 'ready' | 'failed'
  previewUrl: string | null
  createTime: number
  updateTime: number
}

export interface KbImagePageParam extends Partial<PageParam> {
  categoryId?: string
  sourceDocId?: string
  keyword?: string
}

export async function getKbImagePage(params: KbImagePageParam): Promise<PageResult<KbImageVO>> {
  const { data } = await http.get<PageResult<KbImageVO>>('/kb/images/page', { params })
  return data!
}

export async function createKbImage(payload: {
  fileAssetId: string
  categoryId?: string | null
  title?: string
  caption?: string
  tags?: string[]
}): Promise<KbImageVO> {
  const { data } = await http.post<KbImageVO>('/kb/images', payload)
  return data!
}

export async function extractKbImagesFromDoc(documentId: string): Promise<{ taskId: string }> {
  const { data } = await http.post<{ taskId: string }>('/kb/images/extract-from-doc', { documentId })
  return data!
}

export async function updateKbImage(
  id: string,
  payload: {
    categoryId?: string | null
    title?: string
    caption?: string | null
    tags?: string[]
  },
): Promise<KbImageVO> {
  const { data } = await http.put<KbImageVO>(`/kb/images/${id}`, payload)
  return data!
}

export async function deleteKbImage(id: string): Promise<void> {
  await http.delete<null>(`/kb/images/${id}`)
}
