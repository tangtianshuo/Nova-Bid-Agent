/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书章节历史版本实体：记录每次 AI 生成、重写、手工保存与版本回溯的完整快照及企业知识库 RAG 溯源引用
 */
import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { BidChapterVersionSource, BidRagCitation } from '../bid.constants'

@Entity('bid_chapter_version')
@Index('idx_bid_chapter_version_tenant_chapter', ['tenantId', 'chapterId'])
export class BidChapterVersionEntity extends TenantBaseEntity {
  /** 所属章节 id */
  @Column({ type: 'uuid' })
  chapterId: string

  /** 所属投标方案 id */
  @Column({ type: 'uuid' })
  proposalId: string

  /** 版本号（从 1 递增） */
  @Column({ type: 'int' })
  versionNo: number

  /** 版本来源 */
  @Column({ type: 'varchar', length: 20 })
  source: BidChapterVersionSource

  /** 版本正文 HTML */
  @Column({ type: 'text', nullable: true })
  contentHtml: string | null

  /** 版本正文 Tiptap JSON AST */
  @Column({ type: 'jsonb', nullable: true })
  contentJson: Record<string, unknown> | null

  /** 本版本字数 */
  @Column({ type: 'int', default: 0 })
  wordCount: number

  /** 引用的企业知识库 RAG 溯源切片列表 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  ragCitations: BidRagCitation[]

  /** 生成时使用的提示词/思路参数快照（便于质量追踪） */
  @Column({ type: 'jsonb', nullable: true })
  promptSnapshot: Record<string, unknown> | null
}
