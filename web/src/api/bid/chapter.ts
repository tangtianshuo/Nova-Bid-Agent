/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书目录树、章节正文、划词微调、历史版本与单章 DOCX 导出前端 API 封装
 */
import { http } from '../http'
import type { BidOutlineStrategy } from './types'

export type BidChapterStatus = 'pending' | 'generating' | 'generated' | 'edited'
export type BidChapterVersionSource = 'ai_generate' | 'ai_rewrite' | 'manual_save' | 'restore'
export type BidInlineEditAction = 'rewrite' | 'expand' | 'shorten' | 'to_table' | 'flowchart'

export interface BidRagCitationVO {
  chunkId: string
  documentId: string
  kbType: string
  title: string
  headingPath: string | null
  score: number
  excerpt: string
}

export interface BidChapterTreeNodeVO {
  id: string
  proposalId: string
  parentId: string | null
  level: number
  sortOrder: number
  numbering: string
  title: string
  scoringPointRefs: string[]
  writingIdea: string | null
  targetPages: number
  targetWords: number
  actualWords: number
  status: BidChapterStatus
  currentVersion: number
  lastTaskId: string | null
  children: BidChapterTreeNodeVO[]
}

export interface BidChapterTreeResultVO {
  proposalId: string
  totalChapters: number
  generatedChapters: number
  totalTargetPages: number
  totalTargetWords: number
  totalActualWords: number
  chapters: BidChapterTreeNodeVO[]
}

export interface BidChapterDetailVO {
  id: string
  proposalId: string
  parentId: string | null
  level: number
  sortOrder: number
  numbering: string
  title: string
  scoringPointRefs: string[]
  writingIdea: string | null
  targetPages: number
  targetWords: number
  actualWords: number
  contentHtml: string | null
  contentJson: Record<string, unknown> | null
  status: BidChapterStatus
  currentVersion: number
  lastTaskId: string | null
  latestRagCitations: BidRagCitationVO[]
  updateTime: number
}

export interface BidChapterVersionVO {
  id: string
  chapterId: string
  versionNo: number
  source: BidChapterVersionSource
  contentHtml: string | null
  wordCount: number
  ragCitations: BidRagCitationVO[]
  createTime: number
}

export interface BidChapterBatchItemInput {
  id?: string
  parentId?: string | null
  title: string
  sortOrder?: number
  targetPages?: number
  targetWords?: number
  scoringPointRefs?: string[]
}

export async function generateBidOutlineTree(
  proposalId: string,
  payload: { strategy?: BidOutlineStrategy, targetPages?: number } = {},
): Promise<{ taskId: string }> {
  const { data } = await http.post<{ taskId: string }>(`/bid/proposal/${proposalId}/outline/generate`, payload)
  return data
}

export async function getBidChaptersTree(proposalId: string): Promise<BidChapterTreeResultVO> {
  const { data } = await http.get<BidChapterTreeResultVO>(`/bid/proposal/${proposalId}/chapters/tree`)
  return data
}

export async function batchSaveBidChapters(
  proposalId: string,
  payload: { items: BidChapterBatchItemInput[], rescaleTotalPages?: number },
): Promise<BidChapterTreeResultVO> {
  const { data } = await http.put<BidChapterTreeResultVO>(`/bid/proposal/${proposalId}/chapters/batch`, payload)
  return data
}

export async function generateAllBidChapters(
  proposalId: string,
  onlyPending = true,
): Promise<{ taskId: string, chapterCount: number }> {
  const { data } = await http.post<{ taskId: string, chapterCount: number }>(`/bid/proposal/${proposalId}/generate-all`, { onlyPending })
  return data
}

export async function getBidChapter(chapterId: string): Promise<BidChapterDetailVO> {
  const { data } = await http.get<BidChapterDetailVO>(`/bid/chapter/${chapterId}`)
  return data
}

export async function saveBidChapter(
  chapterId: string,
  payload: { title?: string, contentHtml?: string | null, contentJson?: Record<string, unknown> | null },
): Promise<BidChapterDetailVO> {
  const { data } = await http.put<BidChapterDetailVO>(`/bid/chapter/${chapterId}`, payload)
  return data
}

export async function generateBidChapter(
  chapterId: string,
  payload: { customInstruction?: string, rewrite?: boolean } = {},
): Promise<{ taskId: string }> {
  const { data } = await http.post<{ taskId: string }>(`/bid/chapter/${chapterId}/generate`, payload)
  return data
}

export async function inlineEditBidChapter(
  chapterId: string,
  payload: { action: BidInlineEditAction, selectedText: string, customRequirement?: string },
): Promise<{ resultText: string, wordCount: number }> {
  const { data } = await http.post<{ resultText: string, wordCount: number }>(`/bid/chapter/${chapterId}/inline-edit`, payload)
  return data
}

export type EngineeringIllustrationScene = 'process' | 'safety' | 'layout' | 'structure'

export interface BidChapterGeneratedImageVO {
  imageId: string | null
  fileId: string
  url: string
  caption: string
  revisedPrompt: string
  model: string
  isMock: boolean
}

export async function generateBidChapterImage(
  chapterId: string,
  payload: { scene: EngineeringIllustrationScene, customPrompt?: string },
): Promise<BidChapterGeneratedImageVO> {
  const { data } = await http.post<BidChapterGeneratedImageVO>(`/bid/chapter/${chapterId}/generate-image`, payload)
  return data
}

export async function listBidChapterVersions(chapterId: string): Promise<BidChapterVersionVO[]> {
  const { data } = await http.get<BidChapterVersionVO[]>(`/bid/chapter/${chapterId}/versions`)
  return data
}

export async function restoreBidChapterVersion(
  chapterId: string,
  versionId: string,
): Promise<BidChapterDetailVO> {
  const { data } = await http.post<BidChapterDetailVO>(`/bid/chapter/${chapterId}/versions/${versionId}/restore`, {})
  return data
}

export async function exportBidChapterDocx(chapterId: string): Promise<Blob> {
  const resp = await http.post<Blob>(`/bid/chapter/${chapterId}/export-docx`, {}, { responseType: 'blob' })
  return resp.data
}
