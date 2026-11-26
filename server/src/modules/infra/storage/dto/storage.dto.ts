/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户对象存储 DTO 与视图对象定义（预签名直传 / 确认落库 / 预签名下载 / 用量查询 / 分页）
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { FileAssetCategory, FileAssetStatus } from '../../entities/file-asset.entity'

export const FILE_ASSET_CATEGORIES: readonly FileAssetCategory[] = [
  'tender',
  'boq',
  'drawing',
  'kb_doc',
  'kb_img',
  'export',
  'temp',
] as const

export class StoragePresignUploadDto {
  @ApiProperty({ description: '文件分类', enum: FILE_ASSET_CATEGORIES })
  @IsIn(FILE_ASSET_CATEGORIES)
  category: FileAssetCategory

  @ApiProperty({ description: '原始文件名', example: '招标文件.pdf' })
  @IsString()
  @MaxLength(255)
  originalName: string

  @ApiProperty({ description: 'MIME 类型', example: 'application/pdf' })
  @IsString()
  @MaxLength(120)
  mimeType: string

  @ApiProperty({ description: '文件大小（字节）', example: 1048576 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200 * 1024 * 1024)
  sizeBytes: number

  @ApiPropertyOptional({ description: '文件 SHA-256 摘要（可选）' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sha256?: string

  @ApiPropertyOptional({ description: '关联业务类型（如 bid_project / kb_document）' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  bizType?: string

  @ApiPropertyOptional({ description: '关联业务 ID' })
  @IsOptional()
  @IsUUID()
  bizId?: string
}

export class StoragePageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '按文件分类过滤', enum: FILE_ASSET_CATEGORIES })
  @IsOptional()
  @IsIn(FILE_ASSET_CATEGORIES)
  category?: FileAssetCategory

  @ApiPropertyOptional({ description: '按关联业务类型过滤' })
  @IsOptional()
  @IsString()
  bizType?: string

  @ApiPropertyOptional({ description: '按关联业务 ID 过滤' })
  @IsOptional()
  @IsUUID()
  bizId?: string
}

export interface StoragePresignUploadVo {
  fileId: string
  objectKey: string
  uploadUrl: string
  expiresIn: number
  headers: Record<string, string>
}

export interface StoragePresignDownloadVo {
  fileId: string
  originalName: string
  mimeType: string
  sizeBytes: number
  downloadUrl: string
  expiresIn: number
}

export interface FileAssetVo {
  id: string
  category: FileAssetCategory
  originalName: string
  mimeType: string
  sizeBytes: number
  sha256: string | null
  status: FileAssetStatus
  bizType: string | null
  bizId: string | null
  createTime: Date
}

export interface StorageUsageVo {
  usedBytes: number
  reservedBytes: number
  fileCount: number
  /** 配额字节数，-1 表示不限 */
  maxStorageBytes: number
  /** 配额 MB，-1 表示不限 */
  maxStorageMb: number
}
