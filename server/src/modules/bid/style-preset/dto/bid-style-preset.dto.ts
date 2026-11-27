/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 暗标排版样式方案 DTO 与视图对象契约
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'

import type { BidStyleConfig } from '../../bid.constants'

export interface BidStylePresetVo {
  id: string
  name: string
  isDefault: boolean
  styleConfig: BidStyleConfig
  createTime: Date
  updateTime: Date
}

export class BidStylePresetCreateDto {
  @ApiProperty({ description: '样式方案名称（同租户唯一）' })
  @IsString({ message: '样式方案名称必须为字符串' })
  @IsNotEmpty({ message: '样式方案名称不能为空' })
  @MaxLength(100, { message: '样式方案名称不能超过 100 个字符' })
  name: string

  @ApiPropertyOptional({ description: '是否设为当前租户默认样式方案' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean

  @ApiPropertyOptional({ description: 'Word / 暗标排版样式配置 JSON' })
  @IsOptional()
  @IsObject()
  styleConfig?: Partial<BidStyleConfig>
}

export class BidStylePresetUpdateDto {
  @ApiProperty({ description: '样式方案 id' })
  @IsUUID('all', { message: '样式方案 id 格式不正确' })
  id: string

  @ApiProperty({ description: '样式方案名称（同租户唯一）' })
  @IsString({ message: '样式方案名称必须为字符串' })
  @IsNotEmpty({ message: '样式方案名称不能为空' })
  @MaxLength(100, { message: '样式方案名称不能超过 100 个字符' })
  name: string

  @ApiPropertyOptional({ description: '是否设为当前租户默认样式方案' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean

  @ApiPropertyOptional({ description: 'Word / 暗标排版样式配置 JSON' })
  @IsOptional()
  @IsObject()
  styleConfig?: Partial<BidStyleConfig>
}
