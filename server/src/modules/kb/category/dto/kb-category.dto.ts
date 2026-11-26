/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库目录树 DTO 与 VO 定义
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator'

import type { KbType } from '../../kb.constants'

const KB_TYPES: readonly KbType[] = ['doc', 'image', 'product']

export class KbCategoryTreeQueryDto {
  @ApiProperty({ description: '知识库类型', enum: KB_TYPES })
  @IsIn(KB_TYPES)
  kbType: KbType
}

export class KbCategoryCreateDto {
  @ApiProperty({ description: '知识库类型', enum: KB_TYPES })
  @IsIn(KB_TYPES)
  kbType: KbType

  @ApiPropertyOptional({ description: '父目录 ID（根目录可不传或传 null）' })
  @IsOptional()
  @IsUUID()
  parentId?: string | null

  @ApiProperty({ description: '目录名称' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string

  @ApiPropertyOptional({ description: '排序号（升序）', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort?: number
}

export class KbCategoryUpdateDto {
  @ApiProperty({ description: '目录 ID' })
  @IsUUID()
  id: string

  @ApiPropertyOptional({ description: '父目录 ID（移至根目录传 null）' })
  @IsOptional()
  @IsUUID()
  parentId?: string | null

  @ApiPropertyOptional({ description: '目录名称' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string

  @ApiPropertyOptional({ description: '排序号（升序）' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort?: number
}

export interface KbCategoryTreeNodeVo {
  id: string
  kbType: KbType
  parentId: string | null
  name: string
  sort: number
  children: KbCategoryTreeNodeVo[]
}
