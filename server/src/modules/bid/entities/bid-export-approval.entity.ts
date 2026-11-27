/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 技术标整份导出审批单实体：记录本轮新增字数、累计字数、内容哈希与审批全生命周期（正文变更后旧 approved 自动置 expired）
 */
import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { BidExportApprovalStatus } from '../bid.constants'

@Entity('bid_export_approval')
@Index('idx_bid_export_approval_tenant_status', ['tenantId', 'status'])
@Index('idx_bid_export_approval_tenant_proposal', ['tenantId', 'proposalId'])
export class BidExportApprovalEntity extends TenantBaseEntity {
  /** 归属部门 id（DataScope 隔离） */
  @Column({ type: 'uuid', nullable: true })
  deptId: string | null

  /** 所属标书项目 id */
  @Column({ type: 'uuid' })
  projectId: string

  /** 所属投标方案 id */
  @Column({ type: 'uuid' })
  proposalId: string

  /** 申请人用户 id */
  @Column({ type: 'uuid' })
  applicantId: string

  /** 本轮新增字数（较上次已导出累计字数增量） */
  @Column({ type: 'int', default: 0 })
  deltaWords: number

  /** 提交时方案累计总字数 */
  @Column({ type: 'int', default: 0 })
  cumulativeWords: number

  /** 提交审批时的方案正文内容 SHA-256 哈希（先审后改失效依据） */
  @Column({ type: 'varchar', length: 64, default: '' })
  contentHash: string

  /** 审批状态：pending 待审批 / approved 已同意 / rejected 已驳回 / expired 已失效 */
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: BidExportApprovalStatus

  /** 审批人用户 id */
  @Column({ type: 'uuid', nullable: true })
  approverId: string | null

  /** 审批时间 */
  @Column({ type: 'timestamptz', nullable: true })
  approvedAt: Date | null

  /** 驳回原因 */
  @Column({ type: 'text', nullable: true })
  rejectReason: string | null

  /** 导出生成的 .docx 文件资产 id */
  @Column({ type: 'uuid', nullable: true })
  exportDocxFileId: string | null

  /** 导出生成的 .pdf 文件资产 id（Gotenberg 转换） */
  @Column({ type: 'uuid', nullable: true })
  exportPdfFileId: string | null

  /** Gotenberg 回算的精确物理页数 */
  @Column({ type: 'int', nullable: true })
  physicalPageCount: number | null

  /** 关联异步导出任务 id */
  @Column({ type: 'uuid', nullable: true })
  exportTaskId: string | null
}
