/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目管理接口：租户隔离 CRUD、AI 大纲生成（预扣/退还共享积分）与权益校验导出
 */
import { http } from '../http'
import type { PageParam, PageResult } from '../http'

export type BidProjectStatus = 'draft' | 'generating' | 'completed' | 'failed'

export interface BidProjectVO {
  id: string
  tenantId: string
  projectCode: string
  title: string
  customerName: string
  budget: number
  status: BidProjectStatus
  outlineContent: string | null
  aiRunCount: number
  createTime: number
  updateTime: number
}

export interface BidProjectPageParam extends PageParam {
  title?: string
  projectCode?: string
  status?: BidProjectStatus
}

export interface BidProjectCreateData {
  projectCode: string
  title: string
  customerName: string
  budget: number
}

export interface BidProjectUpdateData extends BidProjectCreateData {
  id: string
}

export interface BidGenerateResultVO {
  project: BidProjectVO
  creditsCharged: number
  remainingBalance: number | null
}

export interface BidExportVO {
  filename: string
  content: string
}

export async function getBidProjectPage(params: BidProjectPageParam): Promise<PageResult<BidProjectVO>> {
  const { data } = await http.get<PageResult<BidProjectVO>>('/bid/project/page', { params })
  return data
}

export async function createBidProject(payload: BidProjectCreateData): Promise<string> {
  const { data } = await http.post<string>('/bid/project/create', payload)
  return data
}

export async function updateBidProject(payload: BidProjectUpdateData): Promise<void> {
  await http.put<null>('/bid/project/update', payload)
}

export async function deleteBidProject(id: string): Promise<void> {
  await http.delete<null>(`/bid/project/delete/${id}`)
}

export async function generateBidOutline(id: string, simulateFail = false): Promise<BidGenerateResultVO> {
  const { data } = await http.post<BidGenerateResultVO>(`/bid/project/${id}/generate`, { simulateFail })
  return data
}

export async function exportBidMarkdown(id: string): Promise<BidExportVO> {
  const { data } = await http.get<BidExportVO>(`/bid/project/${id}/export`)
  return data
}
