/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业图库 DTO 与 VO 定义
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsArray, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { KbImageParseStatus } from '../../kb.constants'

export class KbImagePageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string

  @ApiPropertyOptional({ description: '来源文档 ID' })
  @IsOptional()
  @IsUUID()
  sourceDocId?: string

  @ApiPropertyOptional({ description: '标题或图注模糊关键词' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  keyword?: string
}

export class KbImageCreateDto {
  @ApiProperty({ description: '已确认落库的 S3 图片资产 ID' })
  @IsUUID()
  fileAssetId: string

  @ApiPropertyOptional({ description: '所属目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null

  @ApiPropertyOptional({ description: '图片标题' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string

  @ApiPropertyOptional({ description: '图片说明/图注（用于语义搜图）' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string

  @ApiPropertyOptional({ description: '标签列表', type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[]

  @ApiPropertyOptional({ description: '图片宽度（px）' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  width?: number

  @ApiPropertyOptional({ description: '图片高度（px）' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  height?: number
}

export class KbImageUpdateDto {
  @ApiPropertyOptional({ description: '所属目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null

  @ApiPropertyOptional({ description: '图片标题' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string

  @ApiPropertyOptional({ description: '图片说明/图注' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string | null

  @ApiPropertyOptional({ description: '标签列表', type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[]
}

export class KbImageExtractFromDocDto {
  @ApiProperty({ description: '要抽图的企业文档素材 ID' })
  @IsUUID()
  documentId: string
}

export interface KbImageVo {
  id: string
  categoryId: string | null
  fileAssetId: string
  sourceDocId: string | null
  title: string
  caption: string | null
  tags: string[]
  width: number | null
  height: number | null
  parseStatus: KbImageParseStatus
  previewUrl: string | null
  createTime: Date
  updateTime: Date
}
