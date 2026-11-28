/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: AI 编标经营与效能分析看板控制器（4 大聚合接口，全量受 bid:dashboard:view 与 DataScope 约束）
 */
import { Controller, Get, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { BID_PERMISSION_CODES } from '../permissions'
import { BidDashboardService } from './bid-dashboard.service'
import {
  DashboardEfficiencyDto,
  DashboardRangeDto,
  DashboardTrackingDto,
} from './dto/bid-dashboard.dto'
import type {
  DashboardEfficiencyItemVo,
  DashboardOverviewVo,
  DashboardStageDistributionItemVo,
  DashboardTrackingItemVo,
} from './dto/bid-dashboard.dto'

@ApiTags('经营与效能分析看板')
@Controller('bid/dashboard')
export class BidDashboardController {
  constructor(private readonly dashboardService: BidDashboardService) {}

  @ApiOperation({ summary: '经营看板 4 大核心 KPI 概览' })
  @RequirePermissions(BID_PERMISSION_CODES.DASHBOARD_VIEW)
  @Get('overview')
  async getOverview(): Promise<DashboardOverviewVo> {
    return this.dashboardService.getOverview()
  }

  @ApiOperation({ summary: '标书 4 阶段分布占比' })
  @RequirePermissions(BID_PERMISSION_CODES.DASHBOARD_VIEW)
  @Get('stage-distribution')
  async getStageDistribution(@Query() dto: DashboardRangeDto): Promise<DashboardStageDistributionItemVo[]> {
    return this.dashboardService.getStageDistribution(dto.range)
  }

  @ApiOperation({ summary: '部门统计与人员效能排行' })
  @RequirePermissions(BID_PERMISSION_CODES.DASHBOARD_VIEW)
  @Get('efficiency')
  async getEfficiency(@Query() dto: DashboardEfficiencyDto): Promise<DashboardEfficiencyItemVo[]> {
    return this.dashboardService.getEfficiency(dto)
  }

  @ApiOperation({ summary: '项目追踪分页明细表' })
  @RequirePermissions(BID_PERMISSION_CODES.DASHBOARD_VIEW)
  @Get('tracking')
  async getTracking(@Query() dto: DashboardTrackingDto): Promise<PageResult<DashboardTrackingItemVo>> {
    return this.dashboardService.getTracking(dto)
  }
}
