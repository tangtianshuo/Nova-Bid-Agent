/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 多租户公共实体基类：继承 BaseEntity 并内置非空 tenant_id 列，所有租户域业务实体统一继承（ADR-101）
 */
import { Column, Index } from 'typeorm'

import { BaseEntity } from './base.entity'

export abstract class TenantBaseEntity extends BaseEntity {
  /** 所属租户 id（逻辑外键，非空；写入由 TenantSubscriber 自动填充或业务显式传入） */
  @Index()
  @Column({ type: 'uuid' })
  tenantId: string
}
