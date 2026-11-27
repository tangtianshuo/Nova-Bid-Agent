/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书目录与章节正文实体：支持 1~6 级多级目录树、量化页数/字数预算、编写思路、Tiptap ProseMirror AST 与版本计数
 */
import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { BidChapterStatus } from '../bid.constants'

@Entity('bid_chapter')
@Index('idx_bid_chapter_tenant_proposal', ['tenantId', 'proposalId'])
export class BidChapterEntity extends TenantBaseEntity {
  /** 所属投标方案 id */
  @Column({ type: 'uuid' })
  proposalId: string

  /** 父级章节 id（一级章为 null） */
  @Column({ type: 'uuid', nullable: true })
  parentId: string | null

  /** 目录层级（1~6） */
  @Column({ type: 'smallint', default: 1 })
  level: number

  /** 同级排序序号（从 1 开始） */
  @Column({ type: 'int', default: 0 })
  sortOrder: number

  /** 自动编号（如 1 / 1.2 / 1.2.1） */
  @Column({ type: 'varchar', length: 40, default: '' })
  numbering: string

  /** 章节标题 */
  @Column({ type: 'varchar', length: 200 })
  title: string

  /** 关联的评分标准项 ID 列表 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  scoringPointRefs: string[]

  /** AI 规划的本节编写思路骨架（逻辑定位 + 核心要点） */
  @Column({ type: 'text', nullable: true })
  writingIdea: string | null

  /** 目标页数（支持小数，如 2.5 页） */
  @Column({ type: 'numeric', precision: 8, scale: 2, default: 2 })
  targetPages: number

  /** 目标字数 */
  @Column({ type: 'int', default: 1000 })
  targetWords: number

  /** 实际已写字数 */
  @Column({ type: 'int', default: 0 })
  actualWords: number

  /** 章节正文 HTML（供 Tiptap 渲染与快捷预览） */
  @Column({ type: 'text', nullable: true })
  contentHtml: string | null

  /** 章节正文 Tiptap ProseMirror JSON AST（供 M8 精准编译 Word） */
  @Column({ type: 'jsonb', nullable: true })
  contentJson: Record<string, unknown> | null

  /** 生成/编辑状态 */
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: BidChapterStatus

  /** 当前最新版本号（从 0 开始，每保存/生成一次递增） */
  @Column({ type: 'int', default: 0 })
  currentVersion: number

  /** 最近一次异步生成任务 id */
  @Column({ type: 'uuid', nullable: true })
  lastTaskId: string | null
}
