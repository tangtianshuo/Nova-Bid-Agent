/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 租户级 Word / 暗标排版样式方案实体（继承 TenantBaseEntity，同租户未删行名称唯一）
 */
import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { BidStyleConfig } from '../bid.constants'

@Entity('bid_style_preset')
@Index('uk_bid_style_preset_tenant_name', ['tenantId', 'name'], { unique: true, where: 'deleted_at IS NULL' })
export class BidStylePresetEntity extends TenantBaseEntity {
  /** 样式方案名称 */
  @Column({ type: 'varchar', length: 100 })
  name: string

  /** 是否当前租户默认样式方案 */
  @Column({ type: 'boolean', default: false })
  isDefault: boolean

  /** Word / 暗标全参数样式配置 JSON */
  @Column({ type: 'jsonb', default: () => '\'{}\'::jsonb' })
  styleConfig: BidStyleConfig
}
