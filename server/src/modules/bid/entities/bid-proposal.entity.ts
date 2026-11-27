/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书项目下属技术标投标方案实体（一对多）：承载目标页数、暗标样式、目录策略、关联企业素材及编标进度
 */
import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { BidOutlineStrategy, BidProposalStage, BidStyleConfig } from '../bid.constants'

@Entity('bid_proposal')
@Index('idx_bid_proposal_tenant_project', ['tenantId', 'projectId'])
@Index('idx_bid_proposal_dept_id', ['deptId'])
export class BidProposalEntity extends TenantBaseEntity {
  /** 归属部门 id（继承自所属项目，用于 DataScope 数据隔离） */
  @Column({ type: 'uuid', nullable: true })
  deptId: string | null

  /** 所属标书项目 id */
  @Column({ type: 'uuid' })
  projectId: string

  /** 投标方案名称 */
  @Column({ type: 'varchar', length: 150 })
  name: string

  /** 是否该项目首创方案（列表展示「首」标识） */
  @Column({ type: 'boolean', default: false })
  isPrimary: boolean

  /** 目标页数 */
  @Column({ type: 'int', default: 100 })
  targetPages: number

  /** 估算目标总字数 */
  @Column({ type: 'int', default: 50000 })
  targetWords: number

  /** 本方案生效的 Word / 暗标排版样式配置 */
  @Column({ type: 'jsonb', default: () => '\'{}\'::jsonb' })
  styleConfig: BidStyleConfig

  /** 目录生成策略（4 选 1） */
  @Column({ type: 'varchar', length: 30, default: 'merged' })
  outlineStrategy: BidOutlineStrategy

  /** 关联的企业知识库文档素材 ID 列表 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  linkedKbDocIds: string[]

  /** 关联的企业知识库产品素材 ID 列表 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  linkedKbProductIds: string[]

  /** 当前编标向导阶段 */
  @Column({ type: 'varchar', length: 30, default: 'step1_setup' })
  stage: BidProposalStage

  /** 编制完成进度（0~100） */
  @Column({ type: 'smallint', default: 0 })
  progressPercent: number

  /** 已生成正文累计字数 */
  @Column({ type: 'int', default: 0 })
  totalWords: number

  /** 正文内容摘要哈希（M8 导出审批变更失效依据） */
  @Column({ type: 'varchar', length: 64, nullable: true })
  contentHash: string | null

  /** 最近导出时间 */
  @Column({ type: 'timestamptz', nullable: true })
  exportedAt: Date | null
}
