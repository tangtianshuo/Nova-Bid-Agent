/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目实体：继承 TenantBaseEntity 获得租户隔离与软删，project_code 在租户内未删行唯一，承载招标附件、解析正文与评分标准
 */
import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { BidParseStatus, BidProjectType, BidScoringCriterion } from '../bid.constants'

export type BidProjectStatus = 'draft' | 'generating' | 'completed' | 'failed'

@Entity('bid_project')
// 租户内部分唯一索引：不同租户可使用相同的项目编号（如 BID-2026-001），同租户内未删行唯一
@Index('uk_bid_project_tenant_code', ['tenantId', 'projectCode'], { unique: true, where: 'deleted_at IS NULL' })
export class BidProjectEntity extends TenantBaseEntity {
  /** 归属部门 id（租户内 DataScope 部门数据隔离维度） */
  @Column({ type: 'uuid', nullable: true })
  deptId: string | null

  /** 招标/项目编号（租户内唯一） */
  @Column({ type: 'varchar', length: 64 })
  projectCode: string

  /** 标书项目名称 */
  @Column({ type: 'varchar', length: 150 })
  title: string

  /** 招标单位 */
  @Column({ type: 'varchar', length: 120 })
  customerName: string

  /** 预算金额（万元；PG numeric 读出为 string，toVo 统一转数值） */
  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  budget: number

  /** 编标状态：draft 草稿 / generating 生成中 / completed 已生成 / failed 失败 */
  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: BidProjectStatus

  /** AI 生成的标书大纲内容（Markdown，兼容一期验证能力） */
  @Column({ type: 'text', nullable: true })
  outlineContent: string | null

  /** 成功执行 AI 生成次数 */
  @Column({ type: 'int', default: 0 })
  aiRunCount: number

  /** 项目类型：工程类 / 服务类 / 通用 / 软件类 / 货物类 */
  @Column({ type: 'varchar', length: 20, default: 'engineering' })
  projectType: BidProjectType

  /** 开标时间 */
  @Column({ type: 'timestamptz', nullable: true })
  bidOpeningAt: Date | null

  /** 招标文件资产 ID 列表 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  tenderFileIds: string[]

  /** 工程量清单文件资产 ID 列表 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  boqFileIds: string[]

  /** 工程图纸文件资产 ID 列表 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  drawingFileIds: string[]

  /** 招标文件汇总解析 Markdown 原文（供左栏对照与全文检索高亮） */
  @Column({ type: 'text', nullable: true })
  parsedTenderMarkdown: string | null

  /** AI 抽取/人工校对的招标要求 */
  @Column({ type: 'text', nullable: true })
  tenderRequirements: string | null

  /** AI 抽取/人工校对的投标文件组成目录 */
  @Column({ type: 'text', nullable: true })
  bidComposition: string | null

  /** AI 抽取/人工校对的结构化技术评分标准 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  scoringCriteria: BidScoringCriterion[]

  /** 清单解析摘要 */
  @Column({ type: 'text', nullable: true })
  boqSummary: string | null

  /** 图纸解析摘要 */
  @Column({ type: 'text', nullable: true })
  drawingSummary: string | null

  /** 招标文件解析状态：none / parsing / ready / failed */
  @Column({ type: 'varchar', length: 20, default: 'none' })
  parseStatus: BidParseStatus

  /** 最近一次招标解析异步任务 ID */
  @Column({ type: 'uuid', nullable: true })
  parseTaskId: string | null

  /** 最近一次招标解析失败原因 */
  @Column({ type: 'text', nullable: true })
  parseErrorMessage: string | null
}
