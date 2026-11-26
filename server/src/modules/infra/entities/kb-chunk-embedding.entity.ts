/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户知识库切片与向量存储实体：强制继承 TenantBaseEntity，由 TenantVectorService 独家操作保证零跨租户泄露
 */

import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'

export type KbChunkType = 'tech_doc' | 'product' | 'tender_case' | 'image_caption'

@Entity('kb_chunk_embedding')
@Index('idx_kb_chunk_tenant_doc', ['tenantId', 'documentId'])
@Index('idx_kb_chunk_tenant_type', ['tenantId', 'kbType'])
export class KbChunkEmbeddingEntity extends TenantBaseEntity {
  /** 归属知识库文档 / 产品 / 案例 ID */
  @Column({ type: 'uuid' })
  documentId: string

  /** 知识库分类 */
  @Column({ type: 'varchar', length: 32 })
  kbType: KbChunkType

  /** 文档内切片序号（从 0 起） */
  @Column({ type: 'int' })
  chunkIndex: number

  /** 标题层级路径（如 第三章/3.2 施工工艺，用于生成内容溯源） */
  @Column({ type: 'varchar', length: 255, nullable: true })
  headingPath: string | null

  /** 切片文本正文 */
  @Column({ type: 'text' })
  content: string

  /** 估算 Token 数 */
  @Column({ type: 'int', default: 0 })
  tokenCount: number

  /** 结构化元数据（标签、页码、产品品牌型号等） */
  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null

  /**
   * 向量表示（PostgreSQL 物理类型为 vector(1024)，通过迁移脚本创建并在 SQL 中显式 ::vector 读写）
   */
  @Column({ type: 'text', nullable: true, select: false })
  embedding: string | null
}
