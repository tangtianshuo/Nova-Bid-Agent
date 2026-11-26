/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户共享积分账户实体：双余额池模型（月度周期积分 periodBalance 月末清零 + 永久奖励积分 bonusBalance 永不清零）
 */
import { Column, Entity, Index } from 'typeorm'

import { BaseEntity } from '../../../common/orm/base.entity'

@Entity('tenant_credit_accounts')
@Index('uk_tenant_credit_accounts_tenant_id', ['tenantId'], { unique: true, where: 'deleted_at IS NULL' })
export class CreditAccountEntity extends BaseEntity {
  /** 租户 id（一租户一共享账本） */
  @Column({ type: 'uuid' })
  tenantId: string

  /** 当前周期共享积分余额（统一按月发放、月末清零；扣减时优先扣除） */
  @Column({ type: 'int', default: 0 })
  periodBalance: number

  /** 永久/奖励积分余额（平台手工补偿 adjust 记入此池，永不清零；周期余额不足时兜底扣除） */
  @Column({ type: 'int', default: 0 })
  bonusBalance: number

  /** 长耗时 AI 任务进行中冻结的周期积分余额（三段式结算：reserve → settle / cancel） */
  @Column({ type: 'int', default: 0 })
  frozenPeriodBalance: number

  /** 长耗时 AI 任务进行中冻结的永久积分余额 */
  @Column({ type: 'int', default: 0 })
  frozenBonusBalance: number

  /** 本月发放周期积分额度 */
  @Column({ type: 'int', default: 0 })
  periodGranted: number

  /** 当前月度积分周期开始时间 */
  @Column({ type: 'timestamptz' })
  periodStart: Date

  /** 当前月度积分周期结束时间（超过即触发清零与滚动） */
  @Column({ type: 'timestamptz' })
  periodEnd: Date

  /** 累计发放总积分（PostgreSQL bigint 读出为 string） */
  @Column({ type: 'bigint', default: '0' })
  totalGranted: string

  /** 累计净消耗总积分 */
  @Column({ type: 'bigint', default: '0' })
  totalConsumed: string

  /** 并发乐观版本计数（辅助监控与调试） */
  @Column({ type: 'int', default: 0 })
  version: number
}
