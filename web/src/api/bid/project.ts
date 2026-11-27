/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目管理接口：租户隔离 CRUD、多方案聚合、招标解析入队、要求校对与原文预览、大纲生成与导出
 */
import { http } from '../http'
import type { PageParam, PageResult } from '../http'
import type {
  BidParseStatus,
  BidProjectStatus,
  BidProjectType,
  BidProjectVO,
  BidScoringCriterion,
  BidTenderPreviewVO,
} from './types'

export type { BidProjectStatus, BidProjectVO }

export interface BidProjectPageParam extends PageParam {
  title?: string
  projectCode?: string
  status?: BidProjectStatus
  projectType?: BidProjectType
}

export interface BidProjectCreateData {
  projectCode: string
  title: string
  customerName: string
  budget: number
  projectType?: BidProjectType
  bidOpeningAt?: string | null
  tenderFileIds?: string[]
  boqFileIds?: string[]
  drawingFileIds?: string[]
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

export interface BidTenderParsePayload {
  proposalId?: string
  extractDarkBidStyle?: boolean
}

export interface BidTenderParseResultVO {
  taskId: string
  parseStatus: BidParseStatus
}

export interface BidProjectRequirementsData {
  title?: string
  bidOpeningAt?: string | null
  tenderRequirements?: string | null
  bidComposition?: string | null
  scoringCriteria?: BidScoringCriterion[]
  boqSummary?: string | null
  drawingSummary?: string | null
}

export async function getBidProjectPage(params: BidProjectPageParam): Promise<PageResult<BidProjectVO>> {
  const { data } = await http.get<PageResult<BidProjectVO>>('/bid/project/page', { params })
  return data
}

export async function getBidProject(id: string): Promise<BidProjectVO> {
  const { data } = await http.get<BidProjectVO>('/bid/project/get', { params: { id } })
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

export async function parseBidTender(
  projectId: string,
  payload: BidTenderParsePayload = {},
): Promise<BidTenderParseResultVO> {
  const { data } = await http.post<BidTenderParseResultVO>(`/bid/project/${projectId}/parse-tender`, payload)
  return data
}

export async function updateBidRequirements(
  projectId: string,
  payload: BidProjectRequirementsData,
): Promise<BidProjectVO> {
  const { data } = await http.put<BidProjectVO>(`/bid/project/${projectId}/requirements`, payload)
  return data
}

export async function getBidTenderPreview(projectId: string): Promise<BidTenderPreviewVO> {
  const { data } = await http.get<BidTenderPreviewVO>(`/bid/project/${projectId}/tender-preview-url`)
  return data
}

export async function generateBidOutline(id: string, simulateFail = false): Promise<BidGenerateResultVO> {
  const { data } = await http.post<BidGenerateResultVO>(`/bid/project/${id}/generate`, { simulateFail })
  return data
}

export async function exportBidMarkdown(id: string): Promise<BidExportVO> {
  const { data } = await http.get<BidExportVO>(`/bid/project/${id}/export`)
  return data
}
