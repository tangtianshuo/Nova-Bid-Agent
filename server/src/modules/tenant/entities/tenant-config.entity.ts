/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户级配置覆盖实体：承载各租户专属默认暗标样式、导出审批阈值、禁用词与加密存储的敏感凭据（Webhook/BYOK）
 */

import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'

@Entity('tenant_config')
@Index('uk_tenant_config_tenant_key', ['tenantId', 'configKey'], { unique: true, where: 'deleted_at IS NULL' })
export class TenantConfigEntity extends TenantBaseEntity {
  /** 配置键（租户内唯一，如 bid.export.approval_enabled / bid.default_style_id） */
  @Column({ type: 'varchar', length: 100 })
  configKey: string

  /** 结构化配置值（isSecret=true 时落库为 { __enc: 'aes-256-gcm:...' } 密文） */
  @Column({ type: 'jsonb' })
  configValue: Record<string, unknown>

  /** 是否敏感配置（出参自动脱敏，存储层 AES-256-GCM 加密） */
  @Column({ type: 'boolean', default: false })
  isSecret: boolean

  /** 配置说明 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  remark: string | null
}
