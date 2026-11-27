/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 技术标整份导出与审批控制器：发起导出申请、审批列表分页、同意/驳回及双格式预签名下载
 */
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { CurrentUser, type AuthUser } from '../../../common/decorators/current-user.decorator'
import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { BID_PERMISSION_CODES } from '../permissions'
import { BidExportApprovalService } from './bid-export-approval.service'
import {
  BidExportApprovalPageDto,
  BidExportRejectDto,
  type BidExportApprovalVo,
  type BidExportDownloadVo,
} from './dto/bid-export-approval.dto'

@ApiTags('技术标导出审批')
@Controller('bid')
export class BidExportApprovalController {
  constructor(private readonly approvalService: BidExportApprovalService) {}

  @ApiOperation({ summary: '发起整份标书导出申请（免审自动编译入队，需审创建待审批单）' })
  @OperateLog('导出审批', '发起技术标导出申请')
  @RequirePermissions(BID_PERMISSION_CODES.EXPORT_APPLY)
  @Post('proposal/:id/export/apply')
  async apply(
    @Param('id') proposalId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<BidExportApprovalVo> {
    return this.approvalService.apply(proposalId, user.id)
  }

  @ApiOperation({ summary: '分页查询导出审批（支持待审批 / 已处理 / 审批历史三视图）' })
  @RequirePermissions(BID_PERMISSION_CODES.EXPORT_HISTORY, BID_PERMISSION_CODES.EXPORT_APPROVE, BID_PERMISSION_CODES.EXPORT_APPLY)
  @Get('export-approval/page')
  async getPage(@Query() dto: BidExportApprovalPageDto): Promise<PageResult<BidExportApprovalVo>> {
    return this.approvalService.getPage(dto)
  }

  @ApiOperation({ summary: '审批通过并自动触发整份 Word/PDF 编译' })
  @OperateLog('导出审批', '同意导出申请')
  @RequirePermissions(BID_PERMISSION_CODES.EXPORT_APPROVE)
  @Post('export-approval/:id/approve')
  async approve(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<BidExportApprovalVo> {
    return this.approvalService.approve(id, user.id)
  }

  @ApiOperation({ summary: '驳回技术标导出申请' })
  @OperateLog('导出审批', '驳回导出申请')
  @RequirePermissions(BID_PERMISSION_CODES.EXPORT_APPROVE)
  @Post('export-approval/:id/reject')
  async reject(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BidExportRejectDto,
  ): Promise<BidExportApprovalVo> {
    return this.approvalService.reject(id, user.id, dto.rejectReason)
  }

  @ApiOperation({ summary: '获取已导出标书 DOCX / PDF 预签名下载链接与精确物理页数' })
  @RequirePermissions(BID_PERMISSION_CODES.EXPORT_APPLY, BID_PERMISSION_CODES.EXPORT_HISTORY)
  @Get('export-approval/:id/download')
  async download(@Param('id') id: string): Promise<BidExportDownloadVo> {
    return this.approvalService.getDownloadLinks(id)
  }
}
