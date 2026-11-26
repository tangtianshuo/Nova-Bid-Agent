/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户积分冻结单实体：支撑三段式动态计费（reserve 预冻结 → settle 分章/终态核销 → cancel 失败/超时原路解冻）
 */

import { Column, Entity, Index } from 'typeorm'

import { BaseEntity } from '../../../common/orm/base.entity'

export type CreditReservationStatus = 'reserved' | 'partial_settled' | 'settled' | 'cancelled'

@Entity('tenant_credit_reservations')
@Index('uk_tenant_credit_res_idempotency', ['tenantId', 'idempotencyKey'], { unique: true, where: 'deleted_at IS NULL' })
@Index('idx_tenant_credit_res_status_expires', ['status', 'expiresAt'])
export class CreditReservationEntity extends BaseEntity {
  /** 所属租户 id */
  @Column({ type: 'uuid' })
  tenantId: string

  /** 发起成员 id */
  @Column({ type: 'uuid', nullable: true })
  memberId: string | null

  /** 总预冻结积分 */
  @Column({ type: 'int' })
  reservedTotal: number

  /** 从月度周期池冻结的份额 */
  @Column({ type: 'int', default: 0 })
  reservedPeriod: number

  /** 从永久池冻结的份额 */
  @Column({ type: 'int', default: 0 })
  reservedBonus: number

  /** 累计已核销实扣积分 */
  @Column({ type: 'int', default: 0 })
  settledTotal: number

  /** 累计已从周期冻结池核销的份额 */
  @Column({ type: 'int', default: 0 })
  settledPeriod: number

  /** 累计已从永久冻结池核销的份额 */
  @Column({ type: 'int', default: 0 })
  settledBonus: number

  /** 状态：reserved / partial_settled / settled / cancelled */
  @Column({ type: 'varchar', length: 24, default: 'reserved' })
  status: CreditReservationStatus

  /** 业务类型（如 bid_generate / bid_export） */
  @Column({ type: 'varchar', length: 64 })
  bizType: string

  /** 关联业务 ID（通常为 taskId 或方案 ID） */
  @Column({ type: 'varchar', length: 128 })
  bizId: string

  /** 租户内唯一预冻结幂等键 */
  @Column({ type: 'varchar', length: 128 })
  idempotencyKey: string

  /** 冻结发生时的月度周期起点快照（用于跨月结算时避免已过期周期积分复活） */
  @Column({ type: 'timestamptz' })
  periodStartSnapshot: Date

  /** 冻结超时截止时间（定时兜底解冻僵尸冻结单） */
  @Column({ type: 'timestamptz' })
  expiresAt: Date

  /** 备注 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string | null
}
