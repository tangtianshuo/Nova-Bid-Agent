/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 技术标整份导出与字数风控审批流前端 API 封装
 */
import { http } from '../http'
import type { PageParam, PageResult } from '../http'

export type BidExportApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired'

export interface BidExportApprovalVO {
  id: string
  projectId: string
  projectTitle: string
  proposalId: string
  proposalName: string
  applicantId: string
  deltaWords: number
  cumulativeWords: number
  contentHash: string
  status: BidExportApprovalStatus
  approverId: string | null
  approvedAt: number | null
  rejectReason: string | null
  exportDocxFileId: string | null
  exportPdfFileId: string | null
  physicalPageCount: number | null
  exportTaskId: string | null
  createTime: number
  updateTime: number
}

export interface BidExportDownloadVO {
  approvalId: string
  physicalPageCount: number | null
  docxUrl: string | null
  docxFilename: string | null
  pdfUrl: string | null
  pdfFilename: string | null
}

export async function applyBidExport(proposalId: string): Promise<BidExportApprovalVO> {
  const { data } = await http.post<BidExportApprovalVO>(`/bid/proposal/${proposalId}/export/apply`, {})
  return data
}

export async function getBidExportApprovalPage(params: PageParam & {
  tab?: 'pending' | 'processed' | 'all'
  status?: BidExportApprovalStatus
  proposalId?: string
}): Promise<PageResult<BidExportApprovalVO>> {
  const { data } = await http.get<PageResult<BidExportApprovalVO>>('/bid/export-approval/page', { params })
  return data
}

export async function approveBidExport(id: string): Promise<BidExportApprovalVO> {
  const { data } = await http.post<BidExportApprovalVO>(`/bid/export-approval/${id}/approve`, {})
  return data
}

export async function rejectBidExport(id: string, rejectReason: string): Promise<BidExportApprovalVO> {
  const { data } = await http.post<BidExportApprovalVO>(`/bid/export-approval/${id}/reject`, { rejectReason })
  return data
}

export async function getBidExportDownload(id: string): Promise<BidExportDownloadVO> {
  const { data } = await http.get<BidExportDownloadVO>(`/bid/export-approval/${id}/download`)
  return data
}
