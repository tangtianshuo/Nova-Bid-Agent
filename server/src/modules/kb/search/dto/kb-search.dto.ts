/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库混合检索 DTO 与 VO 定义
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'

import type { KbChunkType } from '../../../infra/entities/kb-chunk-embedding.entity'
import type { VectorSearchHit } from '../../../infra/vector/tenant-vector.service'

const KB_CHUNK_TYPES: readonly KbChunkType[] = ['tech_doc', 'product', 'tender_case', 'image_caption']

export class KbSearchDto {
  @ApiProperty({ description: '检索关键词或语义查询句' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  query: string

  @ApiPropertyOptional({ description: '限定知识库切片类型', enum: KB_CHUNK_TYPES, isArray: true })
  @IsOptional()
  @IsArray()
  @IsIn(KB_CHUNK_TYPES, { each: true })
  kbTypes?: KbChunkType[]

  @ApiPropertyOptional({ description: '限定文档/产品/图片 ID 范围', type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  documentIds?: string[]

  @ApiPropertyOptional({ description: '返回条数上限（1-50）', default: 8 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  topK?: number
}

export interface KbSearchHitVo extends VectorSearchHit {
  sourceTitle: string | null
}
