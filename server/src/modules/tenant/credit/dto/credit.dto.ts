/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 共享积分 DTO：双余额池账户出参、流水查询与出参、用量聚合出参及平台手工调整入参
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, NotEquals } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { CreditTxSource, CreditTxType } from '../../tenant.constants'

export interface CreditAccountVo {
  tenantId: string
  /** 当前月度周期积分余额（月末清零） */
  periodBalance: number
  /** 永久/奖励积分余额（永不清零） */
  bonusBalance: number
  /** 当前可用总余额（periodBalance + bonusBalance） */
  totalBalance: number
  /** 当前冻结中的周期积分 */
  frozenPeriodBalance?: number
  /** 当前冻结中的永久积分 */
  frozenBonusBalance?: number
  periodGranted: number
  periodStart: Date
  periodEnd: Date
  totalGranted: number
  totalConsumed: number
}

export interface CreditTransactionVo {
  id: string
  tenantId: string
  memberId: string | null
  type: CreditTxType
  amount: number
  periodDelta: number
  bonusDelta: number
  balanceAfter: number
  source: CreditTxSource
  bizType: string | null
  bizId: string | null
  idempotencyKey: string
  remark: string | null
  createTime: Date
}

export interface CreditUsageItemVo {
  memberId: string | null
  bizType: string | null
  consumed: number
  count: number
}

export class CreditTransactionPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '流水类型筛选', enum: ['grant', 'consume', 'refund', 'expire', 'adjust'] })
  @IsOptional()
  @IsIn(['grant', 'consume', 'refund', 'expire', 'adjust'])
  type?: CreditTxType

  @ApiPropertyOptional({ description: '业务类型筛选' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  bizType?: string
}

export class CreditAdjustDto {
  @ApiProperty({ description: '目标租户 id' })
  @IsUUID('all', { message: '租户 id 格式不正确' })
  tenantId: string

  @ApiProperty({ description: '调整积分值（正数发放至永久余额，负数从永久余额扣减）' })
  @IsInt({ message: '调整值必须为整数' })
  @NotEquals(0, { message: '调整值不能为 0' })
  amount: number

  @ApiProperty({ description: '调整原因备注' })
  @IsString({ message: '备注必须为字符串' })
  @IsNotEmpty({ message: '手工调整积分必须填写原因备注' })
  @MaxLength(500)
  remark: string

  @ApiPropertyOptional({ description: '幂等键（不传自动生成）' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string
}

/** 内部服务调用参数：预扣共享积分 */
export interface CreditConsumeParams {
  tenantId: string
  memberId: string | null
  amount: number
  bizType: string
  bizId: string
  idempotencyKey: string
  remark?: string
}

/** 内部服务调用参数：AI 任务失败原路退还积分 */
export interface CreditRefundParams {
  tenantId: string
  memberId: string | null
  origConsumeIdempotencyKey: string
  refundIdempotencyKey: string
  remark?: string
}

/** 扣减 / 退还返回结果 */
export interface CreditMutationResult {
  transactionId: string
  periodBalance: number
  bonusBalance: number
  totalBalance: number
  periodDelta: number
  bonusDelta: number
}

/** 三段式结算入参：预冻结积分 */
export interface CreditReserveParams {
  tenantId: string
  memberId: string | null
  estimatedAmount: number
  bizType: string
  bizId: string
  idempotencyKey: string
  /** 冻结超时秒数，默认 7200s（2 小时） */
  ttlSec?: number
  remark?: string
}

/** 三段式结算入参：阶段或最终核销实扣 */
export interface CreditSettleParams {
  tenantId: string
  reservationId: string
  actualAmount: number
  idempotencyKey: string
  /** true = 最终结算并释放剩余冻结额（默认 true）；false = 阶段性分章核销 */
  finalize?: boolean
  remark?: string
}

/** 三段式结算入参：取消冻结并原路退回未核销份额 */
export interface CreditCancelReservationParams {
  tenantId: string
  reservationId: string
  reason?: string
}

/** 冻结单状态返回结果 */
export interface CreditReservationResult {
  reservationId: string
  status: 'reserved' | 'partial_settled' | 'settled' | 'cancelled'
  reservedTotal: number
  settledTotal: number
  remainingFrozen: number
  periodBalance: number
  bonusBalance: number
  frozenPeriodBalance: number
  frozenBonusBalance: number
}
