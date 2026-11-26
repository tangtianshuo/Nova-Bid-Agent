/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户文件资产实体：记录租户在对象存储中的所有文件元数据、状态机与业务关联
 */

import { Column, Entity, Index } from 'typeorm'

import { TenantBaseEntity } from '../../../common/orm/tenant-base.entity'

export type FileAssetCategory = 'tender' | 'boq' | 'drawing' | 'kb_doc' | 'kb_img' | 'export' | 'temp'
export type FileAssetStatus = 'uploading' | 'ready' | 'deleted'

@Entity('tenant_file_asset')
@Index('uk_tenant_file_asset_object_key', ['objectKey'], { unique: true, where: 'deleted_at IS NULL' })
@Index('idx_tenant_file_asset_tenant_category', ['tenantId', 'category'])
@Index('idx_tenant_file_asset_status_expires', ['status', 'expiresAt'])
export class FileAssetEntity extends TenantBaseEntity {
  /** S3 对象键（强制 {tenantId}/{category}/{yyyyMM}/{uuid}{ext} 前缀隔离） */
  @Column({ type: 'varchar', length: 512 })
  objectKey: string

  /** 所属存储桶名称 */
  @Column({ type: 'varchar', length: 100 })
  bucket: string

  /** 文件业务分类 */
  @Column({ type: 'varchar', length: 32 })
  category: FileAssetCategory

  /** 原始文件名 */
  @Column({ type: 'varchar', length: 255 })
  originalName: string

  /** MIME 类型 */
  @Column({ type: 'varchar', length: 120 })
  mimeType: string

  /** 文件字节大小（PostgreSQL bigint 以字符串存储，应用层按整数处理） */
  @Column({ type: 'bigint', default: '0' })
  sizeBytes: string

  /** 内容 SHA-256 摘要（可选，用于同租户去重与防篡改校验） */
  @Column({ type: 'varchar', length: 64, nullable: true })
  sha256: string | null

  /** 状态：uploading（预签名已签发待上传） / ready（已确认落库） / deleted（已软删） */
  @Column({ type: 'varchar', length: 20, default: 'uploading' })
  status: FileAssetStatus

  /** 关联业务类型（如 bid_project / kb_document） */
  @Column({ type: 'varchar', length: 50, nullable: true })
  bizType: string | null

  /** 关联业务记录主键 */
  @Column({ type: 'uuid', nullable: true })
  bizId: string | null

  /** 预签名上传过期时间或临时文件过期时间 */
  @Column({ type: 'timestamptz', nullable: true })
  expiresAt: Date | null
}
