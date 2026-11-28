/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: 工程暗标合规与废标项一键扫描与自动脱敏控制器
 */
import { Body, Controller, Param, Post } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import type { DarkBidScanResult } from '../agent/skills/dark-bid-audit.skill'
import { BID_PERMISSION_CODES } from '../permissions'
import { BidAuditService } from './bid-audit.service'
import { BidDarkBidAuditDto, type BidDarkBidAutoFixVo } from './dto/bid-audit.dto'

@ApiTags('暗标合规与废标项体检')
@Controller('bid/proposal')
export class BidAuditController {
  constructor(private readonly auditService: BidAuditService) {}

  @ApiOperation({ summary: '一键扫描整份技术标暗标合规与废标风险项' })
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_MANAGE)
  @Post(':id/audit/dark-bid')
  async scanDarkBid(
    @Param('id') proposalId: string,
    @Body() dto: BidDarkBidAuditDto,
  ): Promise<DarkBidScanResult> {
    return this.auditService.scanDarkBid(proposalId, dto)
  }

  @ApiOperation({ summary: '一键智能脱敏修复暗标违规与占位符残留' })
  @OperateLog('暗标合规体检', '一键脱敏修复')
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_MANAGE)
  @Post(':id/audit/dark-bid/auto-fix')
  async autoFixDarkBid(
    @Param('id') proposalId: string,
    @Body() dto: BidDarkBidAuditDto,
  ): Promise<BidDarkBidAutoFixVo> {
    return this.auditService.autoFixDarkBid(proposalId, dto)
  }
}
