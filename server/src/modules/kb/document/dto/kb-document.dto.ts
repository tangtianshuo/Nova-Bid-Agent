/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业文档素材 DTO 与 VO 定义
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { KbDocumentParseStatus } from '../../kb.constants'

const PARSE_STATUSES: readonly KbDocumentParseStatus[] = ['pending', 'parsing', 'ready', 'failed']

export class KbDocumentPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string

  @ApiPropertyOptional({ description: '标题模糊关键词' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  keyword?: string

  @ApiPropertyOptional({ description: '解析状态', enum: PARSE_STATUSES })
  @IsOptional()
  @IsIn(PARSE_STATUSES)
  parseStatus?: KbDocumentParseStatus
}

export class KbDocumentCreateDto {
  @ApiProperty({ description: '已确认落库的 S3 文件资产 ID' })
  @IsUUID()
  fileAssetId: string

  @ApiPropertyOptional({ description: '所属目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null

  @ApiPropertyOptional({ description: '文档标题（不传默认取文件名去扩展名）' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string

  @ApiPropertyOptional({ description: '标签列表', type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[]

  @ApiPropertyOptional({ description: '是否自动从 DOCX 抽取图片至图库', default: true })
  @IsOptional()
  @IsBoolean()
  extractImages?: boolean
}

export class KbDocumentReparseDto {
  @ApiPropertyOptional({ description: '重解析时是否自动抽图', default: true })
  @IsOptional()
  @IsBoolean()
  extractImages?: boolean
}

export interface KbDocumentVo {
  id: string
  categoryId: string | null
  fileAssetId: string
  title: string
  tags: string[]
  parseStatus: KbDocumentParseStatus
  chunkCount: number
  extractedImageCount: number
  parseTaskId: string | null
  errorMessage: string | null
  createTime: Date
  updateTime: Date
}

export interface KbDocumentChunkVo {
  id: string
  chunkIndex: number
  headingPath: string | null
  content: string
  tokenCount: number
}
