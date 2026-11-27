/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 技术标导出审批 DTO 与视图对象契约
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { BidExportApprovalStatus } from '../../bid.constants'

export interface BidExportApprovalVo {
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
  approvedAt: Date | null
  rejectReason: string | null
  exportDocxFileId: string | null
  exportPdfFileId: string | null
  physicalPageCount: number | null
  exportTaskId: string | null
  createTime: Date
  updateTime: Date
}

export interface BidExportDownloadVo {
  approvalId: string
  physicalPageCount: number | null
  docxUrl: string | null
  docxFilename: string | null
  pdfUrl: string | null
  pdfFilename: string | null
}

export class BidExportApprovalPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '视图分组：pending 待审批 / processed 已处理 / all 全部历史' })
  @IsOptional()
  @IsIn(['pending', 'processed', 'all'])
  tab?: 'pending' | 'processed' | 'all'

  @ApiPropertyOptional({ description: '按精确状态过滤' })
  @IsOptional()
  @IsIn(['pending', 'approved', 'rejected', 'expired'])
  status?: BidExportApprovalStatus

  @ApiPropertyOptional({ description: '按方案 ID 过滤' })
  @IsOptional()
  @IsString()
  proposalId?: string
}

export class BidExportRejectDto {
  @ApiProperty({ description: '驳回原因' })
  @IsString()
  @IsNotEmpty({ message: '请填写驳回原因' })
  @MaxLength(500)
  rejectReason: string
}
