/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户实体：多租户管理与计费主体，支持 personal / enterprise 类型与平台哨兵标记
 */
import { Column, Entity, Index } from 'typeorm'

import type { TenantType } from '../../../common/constants/tenant.constants'
import { BaseEntity } from '../../../common/orm/base.entity'

@Entity('tenant_tenants')
@Index('uk_tenant_tenants_code', ['code'], { unique: true, where: 'deleted_at IS NULL' })
export class TenantEntity extends BaseEntity {
  /** 租户编码（管理标识，创建后不可改，不用于登录） */
  @Column({ type: 'varchar', length: 64 })
  code: string

  /** 租户名称 */
  @Column({ type: 'varchar', length: 100 })
  name: string

  /** 租户类型：personal 个人单成员 / enterprise 企业多成员（支持 personal 原地升级为 enterprise） */
  @Column({ type: 'varchar', length: 20, default: 'enterprise' })
  tenantType: TenantType

  /** 启用状态：true 启用 / false 停用 */
  @Column({ type: 'boolean', default: true })
  status: boolean

  /** 是否平台租户哨兵（固定唯一，不可停用/删除） */
  @Column({ type: 'boolean', default: false })
  isPlatform: boolean

  /** 联系人姓名 */
  @Column({ type: 'varchar', length: 50, nullable: true })
  contactName: string | null

  /** 联系电话 */
  @Column({ type: 'varchar', length: 30, nullable: true })
  contactPhone: string | null

  /** 联系邮箱 */
  @Column({ type: 'varchar', length: 100, nullable: true })
  contactEmail: string | null

  /** 备注 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string | null
}
