/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 工程专项附表 DTO 与视图对象契约
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator'

import type { BidAppendixColumnSchema, BidAppendixType } from '../../bid.constants'

const APPENDIX_TYPES: BidAppendixType[] = ['machinery', 'instrument', 'labor', 'temp_site', 'schedule']

export interface BidAppendixTableVo {
  id: string
  proposalId: string
  chapterId: string | null
  appendixType: BidAppendixType
  title: string
  templateSource: 'system' | 'ai_extracted'
  columnsSchema: BidAppendixColumnSchema[]
  rowsData: Record<string, string>[]
  chartConfig: Record<string, unknown> | null
  createTime: Date
  updateTime: Date
}

export class BidAppendixColumnDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  key: string

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string
}

export class BidAppendixGenerateItemDto {
  @ApiProperty({ enum: APPENDIX_TYPES })
  @IsIn(APPENDIX_TYPES)
  appendixType: BidAppendixType

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string

  @ApiPropertyOptional({ type: [BidAppendixColumnDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BidAppendixColumnDto)
  columnsSchema?: BidAppendixColumnDto[]

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  rowCount?: number
}

export class BidAppendixGenerateBatchDto {
  @ApiProperty({ description: '支持勾选 1~5 类工程附表批量生成', type: [BidAppendixGenerateItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BidAppendixGenerateItemDto)
  items: BidAppendixGenerateItemDto[]
}

export class BidAppendixUpdateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string

  @ApiPropertyOptional({ type: [BidAppendixColumnDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BidAppendixColumnDto)
  columnsSchema?: BidAppendixColumnDto[]

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  rowsData?: Record<string, string>[]

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  chartConfig?: Record<string, unknown> | null
}

export class BidAppendixInsertChapterDto {
  @ApiProperty({ description: '目标插入的章节 ID' })
  @IsUUID('all')
  chapterId: string
}
