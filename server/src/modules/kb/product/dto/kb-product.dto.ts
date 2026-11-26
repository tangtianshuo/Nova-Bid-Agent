/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业产品素材库 DTO 与 VO 定义
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'

export class KbProductPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string

  @ApiPropertyOptional({ description: '产品名称/品牌/规格型号模糊关键词' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  keyword?: string
}

export class KbProductCreateDto {
  @ApiPropertyOptional({ description: '所属目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null

  @ApiProperty({ description: '产品名称' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string

  @ApiPropertyOptional({ description: '产品分类/类型' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  productType?: string

  @ApiPropertyOptional({ description: '规格型号' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  modelSpec?: string

  @ApiPropertyOptional({ description: '计量单位' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  unit?: string

  @ApiPropertyOptional({ description: '品牌/厂商' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  brand?: string

  @ApiPropertyOptional({ description: '结构化技术参数键值对', type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  techParams?: Record<string, string>

  @ApiPropertyOptional({ description: '产品说明' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string
}

export class KbProductUpdateDto {
  @ApiPropertyOptional({ description: '所属目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null

  @ApiPropertyOptional({ description: '产品名称' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string

  @ApiPropertyOptional({ description: '产品分类/类型' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  productType?: string | null

  @ApiPropertyOptional({ description: '规格型号' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  modelSpec?: string | null

  @ApiPropertyOptional({ description: '计量单位' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  unit?: string | null

  @ApiPropertyOptional({ description: '品牌/厂商' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  brand?: string | null

  @ApiPropertyOptional({ description: '结构化技术参数键值对', type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  techParams?: Record<string, string>

  @ApiPropertyOptional({ description: '产品说明' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null
}

export class KbProductAiImportDto {
  @ApiProperty({ description: '已确认落库的 S3 产品手册或清单文件资产 ID' })
  @IsUUID()
  fileAssetId: string

  @ApiPropertyOptional({ description: '导入归属目录 ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null
}

export interface KbProductVo {
  id: string
  categoryId: string | null
  name: string
  productType: string | null
  modelSpec: string | null
  unit: string | null
  brand: string | null
  techParams: Record<string, string>
  description: string | null
  sourceFileId: string | null
  createTime: Date
  updateTime: Date
}
