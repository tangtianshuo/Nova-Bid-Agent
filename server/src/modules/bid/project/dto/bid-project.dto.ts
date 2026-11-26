/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目 DTO：分页查询、新建、更新、AI 生成入参与出参契约
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { BidProjectStatus } from '../../entities/bid-project.entity'

export interface BidProjectVo {
  id: string
  tenantId: string
  projectCode: string
  title: string
  customerName: string
  budget: number
  status: BidProjectStatus
  outlineContent: string | null
  aiRunCount: number
  createTime: Date
  updateTime: Date
}

export interface BidGenerateResultVo {
  project: BidProjectVo
  creditsCharged: number
  remainingBalance: number | null
}

export interface BidExportVo {
  filename: string
  content: string
}

export class BidProjectPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '项目名称模糊匹配' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string

  @ApiPropertyOptional({ description: '项目编号模糊匹配' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  projectCode?: string

  @ApiPropertyOptional({ description: '编标状态', enum: ['draft', 'generating', 'completed', 'failed'] })
  @IsOptional()
  @IsIn(['draft', 'generating', 'completed', 'failed'])
  status?: BidProjectStatus
}

export class BidProjectCreateDto {
  @ApiProperty({ description: '项目编号（租户内唯一，如 BID-2026-001）' })
  @IsString({ message: '项目编号必须为字符串' })
  @IsNotEmpty({ message: '项目编号不能为空' })
  @MaxLength(64, { message: '项目编号不能超过 64 个字符' })
  projectCode: string

  @ApiProperty({ description: '标书项目名称' })
  @IsString({ message: '项目名称必须为字符串' })
  @IsNotEmpty({ message: '项目名称不能为空' })
  @MaxLength(150, { message: '项目名称不能超过 150 个字符' })
  title: string

  @ApiProperty({ description: '招标单位名称' })
  @IsString({ message: '招标单位必须为字符串' })
  @IsNotEmpty({ message: '招标单位不能为空' })
  @MaxLength(120, { message: '招标单位不能超过 120 个字符' })
  customerName: string

  @ApiProperty({ description: '预算金额（万元）' })
  @Type(() => Number)
  @IsNumber({}, { message: '预算金额必须为数字' })
  @Min(0, { message: '预算金额不能为负数' })
  budget: number
}

export class BidProjectUpdateDto {
  @ApiProperty({ description: '标书项目 id' })
  @IsUUID('all', { message: '项目 id 格式不正确' })
  id: string

  @ApiProperty({ description: '项目编号（租户内唯一）' })
  @IsString()
  @IsNotEmpty({ message: '项目编号不能为空' })
  @MaxLength(64)
  projectCode: string

  @ApiProperty({ description: '标书项目名称' })
  @IsString()
  @IsNotEmpty({ message: '项目名称不能为空' })
  @MaxLength(150)
  title: string

  @ApiProperty({ description: '招标单位名称' })
  @IsString()
  @IsNotEmpty({ message: '招标单位不能为空' })
  @MaxLength(120)
  customerName: string

  @ApiProperty({ description: '预算金额（万元）' })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  budget: number
}

export class BidProjectGenerateDto {
  @ApiPropertyOptional({ description: '是否模拟 AI 生成失败（用于测试预扣 + 失败原路退还积分闭环）' })
  @IsOptional()
  @IsBoolean()
  simulateFail?: boolean
}
