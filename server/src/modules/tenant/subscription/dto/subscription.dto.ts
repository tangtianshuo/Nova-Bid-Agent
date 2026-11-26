/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订阅与订单 DTO：自助下单、平台线下确认、当前订阅聚合视图与分页查询契约
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { CreditAccountVo } from '../../credit/dto/credit.dto'
import type { OrderChannel, OrderStatus, PlanPeriodType, PlanTierCode, QuotasSnapshot } from '../../tenant.constants'

export interface SubscriptionVo {
  id: string
  tenantId: string
  tenantName?: string
  planId: string
  planName: string
  tierCode: PlanTierCode
  periodType: PlanPeriodType
  quotasSnapshot: QuotasSnapshot
  startAt: Date
  expireAt: Date
  lastRenewAt: Date | null
  active: boolean
  isPermanent: boolean
  createTime: Date
}

export interface CurrentSubscriptionVo {
  subscription: SubscriptionVo | null
  credit: CreditAccountVo | null
  usage: {
    users: number
    depts: number
  }
  tenant: {
    id: string
    code: string
    name: string
    tenantType: 'personal' | 'enterprise'
    isPlatform: boolean
  } | null
}

export interface OrderVo {
  id: string
  orderNo: string
  tenantId: string
  tenantName?: string
  planId: string
  planName: string
  periodType: PlanPeriodType
  amount: number
  channel: OrderChannel
  status: OrderStatus
  transactionId: string | null
  paidAt: Date | null
  remark: string | null
  createTime: Date
}

export class SubscriptionPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '租户 id 精确过滤' })
  @IsOptional()
  @IsUUID('all')
  tenantId?: string

  @ApiPropertyOptional({ description: '档位过滤', enum: ['free', 'basic', 'pro', 'enterprise'] })
  @IsOptional()
  @IsIn(['free', 'basic', 'pro', 'enterprise'])
  tierCode?: PlanTierCode
}

export class OrderPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '租户 id 精确过滤' })
  @IsOptional()
  @IsUUID('all')
  tenantId?: string

  @ApiPropertyOptional({ description: '订单状态', enum: ['pending', 'paid', 'closed'] })
  @IsOptional()
  @IsIn(['pending', 'paid', 'closed'])
  status?: OrderStatus

  @ApiPropertyOptional({ description: '订单渠道', enum: ['console', 'offline', 'free'] })
  @IsOptional()
  @IsIn(['console', 'offline', 'free'])
  channel?: OrderChannel
}

export class CreateOrderDto {
  @ApiProperty({ description: '选购的套餐 id' })
  @IsUUID('all', { message: '套餐 id 格式不正确' })
  planId: string

  @ApiPropertyOptional({ description: '下单备注' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string
}

export class ConfirmOrderDto {
  @ApiProperty({ description: '待确认订单 id' })
  @IsUUID('all', { message: '订单 id 格式不正确' })
  orderId: string

  @ApiPropertyOptional({ description: '线下转账回单号或外部流水号' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  transactionId?: string

  @ApiPropertyOptional({ description: '确认备注' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string
}
