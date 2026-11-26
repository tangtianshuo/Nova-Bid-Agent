/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户订阅实例实体：一租户唯一实例，不落状态列（由 expire_at > now() 实时推导），冻结配额快照
 */
import { Column, Entity, Index } from 'typeorm'

import { BaseEntity } from '../../../common/orm/base.entity'
import type { PlanPeriodType, PlanTierCode, QuotasSnapshot } from '../tenant.constants'

@Entity('tenant_subscriptions')
@Index('uk_tenant_subscriptions_tenant_id', ['tenantId'], { unique: true, where: 'deleted_at IS NULL' })
@Index('idx_tenant_subscriptions_expire_at', ['expireAt'])
export class SubscriptionEntity extends BaseEntity {
  /** 租户 id（一租户一实例） */
  @Column({ type: 'uuid' })
  tenantId: string

  /** 当前绑定套餐 id */
  @Column({ type: 'uuid' })
  planId: string

  /** 开通/升级时快照：套餐名称 */
  @Column({ type: 'varchar', length: 100 })
  planName: string

  /** 开通/升级时快照：套餐档位（free / basic / pro / enterprise，用于区分免费永久与付费永久） */
  @Column({ type: 'varchar', length: 20 })
  tierCode: PlanTierCode

  /** 开通/升级时快照：周期类型 */
  @Column({ type: 'varchar', length: 20 })
  periodType: PlanPeriodType

  /** 开通/升级时冻结的配额、积分与功能开关快照 */
  @Column({ type: 'jsonb' })
  quotasSnapshot: QuotasSnapshot

  /** 当前周期生效时间 */
  @Column({ type: 'timestamptz' })
  startAt: Date

  /** 到期时间（免费永久与付费永久均写入 2999-12-31 哨兵） */
  @Column({ type: 'timestamptz' })
  expireAt: Date

  /** 最近一次续费/升级时间 */
  @Column({ type: 'timestamptz', nullable: true })
  lastRenewAt: Date | null
}
