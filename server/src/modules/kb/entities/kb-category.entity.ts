/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库共用目录树实体（支持 doc / image / product 三类知识库）
 */

import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'
import type { KbType } from '../kb.constants'

@Entity('kb_category')
@Index('idx_kb_category_tenant_type', ['tenantId', 'kbType'])
@Index('idx_kb_category_tenant_parent', ['tenantId', 'parentId'])
export class KbCategoryEntity extends TenantBaseEntity {
  /** 知识库类型：doc / image / product */
  @Column({ type: 'varchar', length: 20 })
  kbType: KbType

  /** 父目录 ID（根目录为 null） */
  @Column({ type: 'uuid', nullable: true })
  parentId: string | null

  /** 目录名称 */
  @Column({ type: 'varchar', length: 100 })
  name: string

  /** 排序号（升序） */
  @Column({ type: 'int', default: 0 })
  sort: number
}
