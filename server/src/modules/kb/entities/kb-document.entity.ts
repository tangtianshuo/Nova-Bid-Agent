/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业文档素材实体（复用 tenant_file_asset，异步切片入 pgvector 并可选自动抽图）
 */

import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { KbDocumentParseStatus } from '../kb.constants'

@Entity('kb_document')
@Index('idx_kb_document_tenant_category', ['tenantId', 'categoryId'])
@Index('idx_kb_document_tenant_status', ['tenantId', 'parseStatus'])
export class KbDocumentEntity extends TenantBaseEntity {
  /** 所属目录 ID */
  @Column({ type: 'uuid', nullable: true })
  categoryId: string | null

  /** 关联对象存储文件资产 ID（category='kb_doc'） */
  @Column({ type: 'uuid' })
  fileAssetId: string

  /** 文档标题 */
  @Column({ type: 'varchar', length: 200 })
  title: string

  /** 标签数组 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  tags: string[]

  /** 解析状态：pending / parsing / ready / failed */
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  parseStatus: KbDocumentParseStatus

  /** 已入库切片数量 */
  @Column({ type: 'int', default: 0 })
  chunkCount: number

  /** 已抽取图片数量 */
  @Column({ type: 'int', default: 0 })
  extractedImageCount: number

  /** 最近一次解析任务 ID */
  @Column({ type: 'uuid', nullable: true })
  parseTaskId: string | null

  /** 最近一次解析失败原因 */
  @Column({ type: 'text', nullable: true })
  errorMessage: string | null
}
