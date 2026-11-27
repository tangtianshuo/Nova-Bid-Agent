/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 投标方案控制器：多方案创建、+ 再写一份克隆、详情查询、配置更新与软删
 */
import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import { BID_PERMISSION_CODES } from '../permissions'
import { BidProposalService } from './bid-proposal.service'
import {
  BidProposalCloneDto,
  BidProposalCreateDto,
  BidProposalUpdateDto,
  type BidProposalDetailVo,
  type BidProposalVo,
} from './dto/bid-proposal.dto'

@ApiTags('投标方案')
@Controller('bid/proposal')
export class BidProposalController {
  constructor(private readonly proposalService: BidProposalService) {}

  @ApiOperation({ summary: '新建投标方案（项目首份自动标记为首创方案）' })
  @OperateLog('投标方案', '新建投标方案')
  @RequirePermissions(BID_PERMISSION_CODES.PROPOSAL_MANAGE)
  @Post('create')
  async create(@Body() dto: BidProposalCreateDto): Promise<BidProposalVo> {
    return this.proposalService.create(dto)
  }

  @ApiOperation({ summary: '克隆已有投标方案（+ 再写一份）' })
  @OperateLog('投标方案', '克隆投标方案')
  @RequirePermissions(BID_PERMISSION_CODES.PROPOSAL_MANAGE)
  @Post(':id/clone')
  async clone(
    @Param('id') id: string,
    @Body() dto: BidProposalCloneDto,
  ): Promise<BidProposalVo> {
    return this.proposalService.clone(id, dto)
  }

  @ApiOperation({ summary: '单查投标方案详情（含所属项目全量上下文）' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get(':id')
  async get(@Param('id') id: string): Promise<BidProposalDetailVo> {
    return this.proposalService.get(id)
  }

  @ApiOperation({ summary: '更新投标方案（名称、页数、暗标样式、目录策略、关联素材与阶段）' })
  @OperateLog('投标方案', '更新投标方案')
  @RequirePermissions(BID_PERMISSION_CODES.PROPOSAL_MANAGE)
  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: BidProposalUpdateDto,
  ): Promise<BidProposalVo> {
    return this.proposalService.update(id, dto)
  }

  @ApiOperation({ summary: '删除投标方案' })
  @OperateLog('投标方案', '删除投标方案')
  @RequirePermissions(BID_PERMISSION_CODES.PROPOSAL_MANAGE)
  @Delete(':id')
  async remove(@Param('id') id: string): Promise<void> {
    await this.proposalService.remove(id)
  }
}
