/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订阅套餐实体：平台级全局配置（不加 tenant_id），定义档位、周期价格、配额、月度积分与功能开关
 */
import { Column, Entity, Index } from 'typeorm'

import { BaseEntity } from '../../../common/orm/base.entity'
import type { PlanPeriodType, PlanStatus, PlanTierCode } from '../tenant.constants'

@Entity('tenant_plans')
@Index('uk_tenant_plans_code', ['code'], { unique: true, where: 'deleted_at IS NULL' })
export class PlanEntity extends BaseEntity {
  /** 套餐唯一编码 */
  @Column({ type: 'varchar', length: 64 })
  code: string

  /** 套餐名称 */
  @Column({ type: 'varchar', length: 100 })
  name: string

  /** 档位标识：free / basic / pro / enterprise */
  @Column({ type: 'varchar', length: 20 })
  tierCode: PlanTierCode

  /** 周期类型：monthly / quarterly / yearly / permanent */
  @Column({ type: 'varchar', length: 20 })
  periodType: PlanPeriodType

  /** 周期月数（monthly=1, quarterly=3, yearly=12, permanent=0） */
  @Column({ type: 'int', default: 1 })
  durationMonths: number

  /** 售价（分） */
  @Column({ type: 'int', default: 0 })
  price: number

  /** 划线原价（分） */
  @Column({ type: 'int', default: 0 })
  originalPrice: number

  /** 用户数上限（-1 表示不限） */
  @Column({ type: 'int', default: 5 })
  maxUsers: number

  /** 部门数上限（-1 表示不限） */
  @Column({ type: 'int', default: 5 })
  maxDepts: number

  /** 存储上限 MB（-1 表示不限，预留） */
  @Column({ type: 'int', default: -1 })
  maxStorageMb: number

  /** 每月发放的共享周期积分（统一按月发放、月末清零） */
  @Column({ type: 'int', default: 0 })
  creditsPerPeriod: number

  /** 功能开关：开放 API */
  @Column({ type: 'boolean', default: false })
  featureApi: boolean

  /** 功能开关：企业 SSO */
  @Column({ type: 'boolean', default: false })
  featureSso: boolean

  /** 功能开关：高级导出 */
  @Column({ type: 'boolean', default: true })
  featureExport: boolean

  /** 功能开关：自定义品牌 */
  @Column({ type: 'boolean', default: false })
  featureBranding: boolean

  /** 上下架状态：on 在售 / off 下架（下架不影响存量订阅） */
  @Column({ type: 'varchar', length: 10, default: 'on' })
  status: PlanStatus

  /** 展示排序，越小越靠前 */
  @Column({ type: 'int', default: 0 })
  sort: number

  /** 备注 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string | null
}
