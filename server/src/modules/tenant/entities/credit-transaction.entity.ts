/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户共享积分流水实体：只增不改，记录 grant/consume/refund/expire/adjust 双池变动明细与幂等键
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

import type { CreditTxSource, CreditTxType } from '../tenant.constants'

@Entity('tenant_credit_transactions')
@Index('uk_tenant_credit_tx_idempotency', ['tenantId', 'idempotencyKey'], { unique: true })
@Index('idx_tenant_credit_tx_tenant_time', ['tenantId', 'createTime'])
export class CreditTransactionEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string

  /** 所属租户 id */
  @Column({ type: 'uuid' })
  tenantId: string

  /** 触发成员用户 id（AI 消耗/退还记录具体成员；系统发放/清零为空） */
  @Column({ type: 'uuid', nullable: true })
  memberId: string | null

  /** 流水类型：grant / consume / refund / expire / adjust */
  @Column({ type: 'varchar', length: 20 })
  type: CreditTxType

  /** 总变动值（正向发放/退还，负向消耗/过期） */
  @Column({ type: 'int' })
  amount: number

  /** 周期积分池变动值（正负） */
  @Column({ type: 'int', default: 0 })
  periodDelta: number

  /** 永久/奖励积分池变动值（正负） */
  @Column({ type: 'int', default: 0 })
  bonusDelta: number

  /** 本笔变动后的总余额（periodBalance + bonusBalance） */
  @Column({ type: 'int' })
  balanceAfter: number

  /** 来源：subscription / order / manual / ai */
  @Column({ type: 'varchar', length: 20 })
  source: CreditTxSource

  /** 业务类型（如 ai_bid_generate / subscription_grant） */
  @Column({ type: 'varchar', length: 64, nullable: true })
  bizType: string | null

  /** 关联业务 id（订单 id / AI 任务 id / 原扣减幂等键） */
  @Column({ type: 'varchar', length: 128, nullable: true })
  bizId: string | null

  /** 租户内唯一幂等键（防重复发放、重复扣减、重复退还） */
  @Column({ type: 'varchar', length: 128 })
  idempotencyKey: string

  /** 备注 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string | null

  /** 记录创建时间 */
  @CreateDateColumn({ type: 'timestamptz' })
  createTime: Date
}
