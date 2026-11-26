/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业文档素材接口封装
 */

import { http } from '@/api/http'
import type { PageParam, PageResult } from '@/api/http'

export type KbDocumentParseStatus = 'pending' | 'parsing' | 'ready' | 'failed'

export interface KbDocumentVO {
  id: string
  categoryId: string | null
  fileAssetId: string
  title: string
  tags: string[]
  parseStatus: KbDocumentParseStatus
  chunkCount: number
  extractedImageCount: number
  parseTaskId: string | null
  errorMessage: string | null
  createTime: number
  updateTime: number
}

export interface KbDocumentChunkVO {
  id: string
  chunkIndex: number
  headingPath: string | null
  content: string
  tokenCount: number
}

export interface KbDocumentPageParam extends Partial<PageParam> {
  categoryId?: string
  keyword?: string
  parseStatus?: KbDocumentParseStatus
}

export async function getKbDocumentPage(params: KbDocumentPageParam): Promise<PageResult<KbDocumentVO>> {
  const { data } = await http.get<PageResult<KbDocumentVO>>('/kb/documents/page', { params })
  return data!
}

export async function createKbDocument(payload: {
  fileAssetId: string
  categoryId?: string | null
  title?: string
  tags?: string[]
  extractImages?: boolean
}): Promise<KbDocumentVO> {
  const { data } = await http.post<KbDocumentVO>('/kb/documents', payload)
  return data!
}

export async function reparseKbDocument(id: string, extractImages = true): Promise<KbDocumentVO> {
  const { data } = await http.post<KbDocumentVO>(`/kb/documents/${id}/reparse`, { extractImages })
  return data!
}

export async function getKbDocumentChunks(id: string): Promise<KbDocumentChunkVO[]> {
  const { data } = await http.get<KbDocumentChunkVO[]>(`/kb/documents/${id}/chunks`)
  return data ?? []
}

export async function deleteKbDocument(id: string): Promise<void> {
  await http.delete<null>(`/kb/documents/${id}`)
}
