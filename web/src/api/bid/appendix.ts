/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 工程专项附表前端 API 封装
 */
import { http } from '../http'

export type BidAppendixType = 'machinery' | 'instrument' | 'labor' | 'temp_site' | 'schedule'

export interface BidAppendixColumnSchema {
  key: string
  label: string
}

export interface BidAppendixPresetVO {
  type: BidAppendixType
  title: string
  columns: BidAppendixColumnSchema[]
}

export interface BidAppendixTableVO {
  id: string
  proposalId: string
  chapterId: string | null
  appendixType: BidAppendixType
  title: string
  templateSource: 'system' | 'ai_extracted'
  columnsSchema: BidAppendixColumnSchema[]
  rowsData: Record<string, string>[]
  chartConfig: Record<string, unknown> | null
  createTime: number
  updateTime: number
}

export async function getBidAppendixPresets(): Promise<BidAppendixPresetVO[]> {
  const { data } = await http.get<BidAppendixPresetVO[]>('/bid/appendix/presets')
  return data
}

export async function listBidAppendices(proposalId: string): Promise<BidAppendixTableVO[]> {
  const { data } = await http.get<BidAppendixTableVO[]>(`/bid/proposal/${proposalId}/appendix/list`)
  return data
}

export async function generateBidAppendices(
  proposalId: string,
  items: { appendixType: BidAppendixType, title?: string, columnsSchema?: BidAppendixColumnSchema[], rowCount?: number }[],
): Promise<{ taskId: string }> {
  const { data } = await http.post<{ taskId: string }>(`/bid/proposal/${proposalId}/appendix/generate`, { items })
  return data
}

export async function deleteBidAppendix(id: string): Promise<void> {
  await http.delete<null>(`/bid/appendix/${id}`)
}

export async function insertBidAppendixToChapter(appendixId: string, chapterId: string): Promise<void> {
  await http.post<null>(`/bid/appendix/${appendixId}/insert-to-chapter`, { chapterId })
}
