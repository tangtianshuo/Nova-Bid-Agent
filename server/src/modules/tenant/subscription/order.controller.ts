/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订单控制器：平台订单列表、线下收款确认/关闭与本租户订单查询
 */
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { PlatformOnly } from '../../../common/decorators/platform-only.decorator'
import { SkipSubscriptionCheck } from '../../../common/decorators/skip-subscription.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { TENANT_PERMISSION_CODES } from '../permissions'
import { ConfirmOrderDto, OrderPageDto } from './dto/subscription.dto'
import type { OrderVo } from './dto/subscription.dto'
import { SubscriptionService } from './subscription.service'

@ApiTags('订阅订单')
@Controller('tenant/order')
export class OrderController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @ApiOperation({ summary: '订单分页列表（平台管理）' })
  @PlatformOnly()
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_QUERY)
  @Get('page')
  async getPage(@Query() dto: OrderPageDto): Promise<PageResult<OrderVo>> {
    return this.subscriptionService.getOrderPage(dto)
  }

  @ApiOperation({ summary: '本租户订单分页列表' })
  @SkipSubscriptionCheck()
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF)
  @Get('my-page')
  async getMyPage(@Query() dto: OrderPageDto): Promise<PageResult<OrderVo>> {
    return this.subscriptionService.getMyOrderPage(dto)
  }

  @ApiOperation({ summary: '平台确认线下收款并开通/续费/升级' })
  @PlatformOnly()
  @OperateLog('订阅订单', '确认线下收款')
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_ASSIGN)
  @Post('confirm')
  async confirm(@Body() dto: ConfirmOrderDto): Promise<OrderVo> {
    return this.subscriptionService.confirmOrder(dto)
  }

  @ApiOperation({ summary: '平台关闭待确认订单' })
  @PlatformOnly()
  @OperateLog('订阅订单', '关闭订单')
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_ASSIGN)
  @Post('close/:id')
  async close(@Param('id') id: string): Promise<void> {
    await this.subscriptionService.closeOrder(id)
  }
}
