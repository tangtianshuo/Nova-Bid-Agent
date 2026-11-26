/*
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 系统角色实体：权限分配的载体，code 全表唯一（super_admin 为内置保留字）
 */
import { Column, Entity, Index } from 'typeorm'

import { DataScopeType } from '../../../common/data-scope/data-scope.constants'
import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'

@Entity('system_roles')
// 部分唯一索引：租户内未删行唯一（super_admin 为平台保留字）
@Index('uk_system_roles_tenant_code', ['tenantId', 'code'], { where: 'deleted_at IS NULL' })
export class RoleEntity extends TenantBaseEntity {
  /** 角色名称（展示用） */
  @Column({ type: 'varchar', length: 50 })
  name: string

  /** 角色标识，全表唯一；super_admin 为内置保留字（权限全集语义见权限设计 §4.2） */
  @Column({ type: 'varchar', length: 50 })
  code: string

  /** 显示排序，越小越靠前 */
  @Column({ type: 'int', default: 0 })
  sort: number

  /** 启用状态：false 时该角色权限即时从用户权限集合中消失（查询侧仅计入启用角色） */
  @Column({ type: 'boolean', default: true })
  status: boolean

  /** 租户内数据范围权限：1 全部 / 2 本部门及以下 / 3 仅本部门 / 4 仅本人 */
  @Column({ type: 'smallint', default: DataScopeType.ALL })
  dataScope: DataScopeType

  /** 备注 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string | null
}
