/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 工程专项附表实体（5 大高频表：机械/仪器/劳动力/临时用地及场布/横道图网络图），支持列字段拖拽调整与结构化行数据
 */
import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { BidAppendixColumnSchema, BidAppendixType } from '../bid.constants'

@Entity('bid_appendix_table')
@Index('idx_bid_appendix_tenant_proposal', ['tenantId', 'proposalId'])
export class BidAppendixTableEntity extends TenantBaseEntity {
  /** 所属投标方案 id */
  @Column({ type: 'uuid' })
  proposalId: string

  /** 可选关联插入的章节 id */
  @Column({ type: 'uuid', nullable: true })
  chapterId: string | null

  /** 附表类型：machinery / instrument / labor / temp_site / schedule */
  @Column({ type: 'varchar', length: 30 })
  appendixType: BidAppendixType

  /** 附表标题 */
  @Column({ type: 'varchar', length: 200 })
  title: string

  /** 表样来源：system 系统预设 / ai_extracted 招标文件 AI 提取 */
  @Column({ type: 'varchar', length: 20, default: 'system' })
  templateSource: 'system' | 'ai_extracted'

  /** 列头定义（支持前端拖拽调序与删减） */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  columnsSchema: BidAppendixColumnSchema[]

  /** 结构化行数据 */
  @Column({ type: 'jsonb', default: () => '\'[]\'::jsonb' })
  rowsData: Record<string, string>[]

  /** 横道图/双代号网络图或场布图配置数据 */
  @Column({ type: 'jsonb', nullable: true })
  chartConfig: Record<string, unknown> | null
}
