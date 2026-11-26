/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订阅控制器：当前租户订阅状态（豁免到期检查）、租户自助下单与平台全量订阅查询
 */
import { Body, Controller, Get, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { PlatformOnly } from '../../../common/decorators/platform-only.decorator'
import { SkipSubscriptionCheck } from '../../../common/decorators/skip-subscription.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { TENANT_PERMISSION_CODES } from '../permissions'
import { CreateOrderDto, SubscriptionPageDto } from './dto/subscription.dto'
import type { CurrentSubscriptionVo, OrderVo, SubscriptionVo } from './dto/subscription.dto'
import { SubscriptionService } from './subscription.service'

@ApiTags('租户订阅')
@Controller('tenant/subscription')
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @ApiOperation({ summary: '当前租户套餐、到期、配额与积分概览' })
  @SkipSubscriptionCheck()
  @Get('current')
  async getCurrent(): Promise<CurrentSubscriptionVo> {
    return this.subscriptionService.getCurrent()
  }

  @ApiOperation({ summary: '订阅实例分页（平台管理）' })
  @PlatformOnly()
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_QUERY)
  @Get('page')
  async getPage(@Query() dto: SubscriptionPageDto): Promise<PageResult<SubscriptionVo>> {
    return this.subscriptionService.getPage(dto)
  }

  @ApiOperation({ summary: '租户自助下单（免费即时开通，付费生成待确认订单）' })
  @SkipSubscriptionCheck()
  @OperateLog('租户订阅', '自助下单')
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF)
  @Post('order')
  async createOrder(@Body() dto: CreateOrderDto): Promise<OrderVo> {
    return this.subscriptionService.createOrder(dto)
  }
}
