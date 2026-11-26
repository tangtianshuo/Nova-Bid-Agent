/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目实体：继承 TenantBaseEntity 获得租户隔离与软删，project_code 在租户内未删行唯一
 */
import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'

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

  /** AI 生成的标书大纲内容（Markdown） */
  @Column({ type: 'text', nullable: true })
  outlineContent: string | null

  /** 成功执行 AI 生成次数 */
  @Column({ type: 'int', default: 0 })
  aiRunCount: number
}
