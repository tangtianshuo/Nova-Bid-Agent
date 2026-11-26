/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户存储空间用量汇总实体：一租户一条，实时原子维护已用字节、上传预占字节与文件计数
 */

import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm'

@Entity('tenant_storage_usage')
export class StorageUsageEntity {
  /** 租户 id（主键） */
  @PrimaryColumn({ type: 'uuid' })
  tenantId: string

  /** 已确认就绪的文件总字节数 */
  @Column({ type: 'bigint', default: '0' })
  usedBytes: string

  /** 预签名上传中预占的字节数（防并发上传穿透 max_storage_mb 配额） */
  @Column({ type: 'bigint', default: '0' })
  reservedBytes: string

  /** 就绪状态文件总数 */
  @Column({ type: 'int', default: 0 })
  fileCount: number

  @UpdateDateColumn({ type: 'timestamptz' })
  updateTime: Date
}
