/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户持久化异步任务实体：承载 AI 文档解析、知识库索引、标书分章生成与导出渲染全生命周期状态
 */

import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'

export type AsyncTaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'

@Entity('tenant_async_task')
@Index('idx_tenant_async_task_tenant_status', ['tenantId', 'status'])
@Index('idx_tenant_async_task_biz', ['tenantId', 'bizType', 'bizId'])
export class AsyncTaskEntity extends TenantBaseEntity {
  /** 发起人用户 id */
  @Column({ type: 'uuid', nullable: true })
  operatorId: string | null

  /** 任务类型：tender_parse / kb_index / bid_outline / bid_generate / bid_appendix / bid_export */
  @Column({ type: 'varchar', length: 64 })
  taskType: string

  /** 关联业务类型 */
  @Column({ type: 'varchar', length: 50, nullable: true })
  bizType: string | null

  /** 关联业务 ID */
  @Column({ type: 'varchar', length: 128, nullable: true })
  bizId: string | null

  /** 任务状态：pending / running / completed / failed / cancelled */
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: AsyncTaskStatus

  /** 进度百分比（0~100） */
  @Column({ type: 'smallint', default: 0 })
  progress: number

  /** 当前阶段可读描述 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  stageMessage: string | null

  /** 任务入参摘要（脱敏，禁存密钥） */
  @Column({ type: 'jsonb', nullable: true })
  payloadSummary: Record<string, unknown> | null

  /** 任务输出结果摘要（如产物 fileAssetId、实际字数等） */
  @Column({ type: 'jsonb', nullable: true })
  resultSummary: Record<string, unknown> | null

  /** 失败错误码 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  errorCode: string | null

  /** 失败详情 */
  @Column({ type: 'text', nullable: true })
  errorMessage: string | null

  /** 关联积分预冻结单 ID（用于完成实扣与失败自动解冻） */
  @Column({ type: 'uuid', nullable: true })
  creditReservationId: string | null

  /** 开始执行时间 */
  @Column({ type: 'timestamptz', nullable: true })
  startedAt: Date | null

  /** 结束时间 */
  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null
}
