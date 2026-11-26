/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业图库实体（支持直接上传或从 kb_document 自动抽图，图注同步写入向量表供搜图）
 */

import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { KbImageParseStatus } from '../kb.constants'

@Entity('kb_image')
@Index('idx_kb_image_tenant_category', ['tenantId', 'categoryId'])
@Index('idx_kb_image_tenant_source_doc', ['tenantId', 'sourceDocId'])
export class KbImageEntity extends TenantBaseEntity {
  /** 所属目录 ID */
  @Column({ type: 'uuid', nullable: true })
  categoryId: string | null

  /** 关联对象存储文件资产 ID（category='kb_img'） */
  @Column({ type: 'uuid' })
  fileAssetId: string

  /** 若由文档抽图生成，记录来源文档 ID */
  @Column({ type: 'uuid', nullable: true })
  sourceDocId: string | null

  /** 图片标题 */
  @Column({ type: 'varchar', length: 200 })
  title: string

  /** 图片说明/图注（用于向量语义搜图） */
  @Column({ type: 'text', nullable: true })
  caption: string | null

  /** 标签数组 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  tags: string[]

  /** 宽度（px） */
  @Column({ type: 'int', nullable: true })
  width: number | null

  /** 高度（px） */
  @Column({ type: 'int', nullable: true })
  height: number | null

  /** 索引状态：pending / ready / failed */
  @Column({ type: 'varchar', length: 20, default: 'ready' })
  parseStatus: KbImageParseStatus
}
