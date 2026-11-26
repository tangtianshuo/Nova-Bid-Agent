/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 结构化企业产品库实体（保存时自动拼装结构化文本写入 kb_chunk_embedding(kbType='product')）
 */

import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'

@Entity('kb_product')
@Index('idx_kb_product_tenant_category', ['tenantId', 'categoryId'])
@Index('idx_kb_product_tenant_name', ['tenantId', 'name'])
export class KbProductEntity extends TenantBaseEntity {
  /** 所属目录 ID */
  @Column({ type: 'uuid', nullable: true })
  categoryId: string | null

  /** 产品名称 */
  @Column({ type: 'varchar', length: 200 })
  name: string

  /** 产品分类/类型 */
  @Column({ type: 'varchar', length: 100, nullable: true })
  productType: string | null

  /** 规格型号 */
  @Column({ type: 'varchar', length: 200, nullable: true })
  modelSpec: string | null

  /** 计量单位 */
  @Column({ type: 'varchar', length: 50, nullable: true })
  unit: string | null

  /** 品牌/厂商 */
  @Column({ type: 'varchar', length: 100, nullable: true })
  brand: string | null

  /** 结构化技术参数键值对 */
  @Column({ type: 'jsonb', default: () => '\'{}\'::jsonb' })
  techParams: Record<string, string>

  /** 产品说明/应用场景 */
  @Column({ type: 'text', nullable: true })
  description: string | null

  /** 若由 AI 分析录入，记录来源文件资产 ID */
  @Column({ type: 'uuid', nullable: true })
  sourceFileId: string | null
}
