/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库混合检索接口封装
 */

import { http } from '@/api/http'

export type KbChunkType = 'tech_doc' | 'product' | 'tender_case' | 'image_caption'

export interface KbSearchHitVO {
  chunkId: string
  documentId: string
  kbType: KbChunkType
  chunkIndex: number
  headingPath: string | null
  content: string
  metadata: Record<string, unknown> | null
  score: number
  sourceTitle: string | null
}

export async function searchKb(payload: {
  query: string
  kbTypes?: KbChunkType[]
  documentIds?: string[]
  topK?: number
}): Promise<KbSearchHitVO[]> {
  const { data } = await http.post<KbSearchHitVO[]>('/kb/search', payload)
  return data ?? []
}
