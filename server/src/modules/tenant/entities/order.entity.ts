/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订阅订单实体：记录租户自助下单与平台线下收款确认快照，用于对账审计并预留在线支付扩展点
 */
import { Column, Entity, Index } from 'typeorm'

import { BaseEntity } from '../../../common/orm/base.entity'
import type { OrderChannel, OrderStatus, PlanPeriodType } from '../tenant.constants'

@Entity('tenant_orders')
@Index('uk_tenant_orders_order_no', ['orderNo'], { unique: true, where: 'deleted_at IS NULL' })
@Index('idx_tenant_orders_tenant_id', ['tenantId'])
export class OrderEntity extends BaseEntity {
  /** 全局唯一订单号 */
  @Column({ type: 'varchar', length: 64 })
  orderNo: string

  /** 下单租户 id */
  @Column({ type: 'uuid' })
  tenantId: string

  /** 购买套餐 id */
  @Column({ type: 'uuid' })
  planId: string

  /** 快照：套餐名称 */
  @Column({ type: 'varchar', length: 100 })
  planName: string

  /** 快照：套餐周期类型 */
  @Column({ type: 'varchar', length: 20 })
  periodType: PlanPeriodType

  /** 快照：订单金额（分） */
  @Column({ type: 'int', default: 0 })
  amount: number

  /** 渠道：console 平台代开 / offline 线下对公转账 / free 免费开通 */
  @Column({ type: 'varchar', length: 20, default: 'offline' })
  channel: OrderChannel

  /** 订单状态：pending 待确认 / paid 已支付开通 / closed 已关闭 */
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: OrderStatus

  /** 外部流水号或线下转账回单号 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  transactionId: string | null

  /** 确认支付时间 */
  @Column({ type: 'timestamptz', nullable: true })
  paidAt: Date | null

  /** 备注 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string | null
}
