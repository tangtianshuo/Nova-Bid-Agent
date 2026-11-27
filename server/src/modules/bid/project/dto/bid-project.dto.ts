/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目 DTO：分页查询、新建、更新、多方案聚合、招标解析、人工校对与原文预览入出参契约
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type {
  BidParseStatus,
  BidProjectType,
  BidProposalStage,
  BidScoringCriterion,
} from '../../bid.constants'
import type { BidProjectStatus } from '../../entities/bid-project.entity'

export interface BidProposalSummaryVo {
  id: string
  projectId: string
  name: string
  isPrimary: boolean
  targetPages: number
  targetWords: number
  stage: BidProposalStage
  progressPercent: number
  totalWords: number
  updateTime: Date
}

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
  projectType: BidProjectType
  bidOpeningAt: Date | null
  tenderFileIds: string[]
  boqFileIds: string[]
  drawingFileIds: string[]
  parsedTenderMarkdown: string | null
  tenderRequirements: string | null
  bidComposition: string | null
  scoringCriteria: BidScoringCriterion[]
  boqSummary: string | null
  drawingSummary: string | null
  parseStatus: BidParseStatus
  parseTaskId: string | null
  parseErrorMessage: string | null
  proposals?: BidProposalSummaryVo[]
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

export interface BidTenderParseEnqueueVo {
  taskId: string
  parseStatus: BidParseStatus
}

export interface BidTenderPreviewFileVo {
  fileId: string
  slot: 'tender' | 'boq' | 'drawing'
  originalName: string
  mimeType: string
  sizeBytes: number
  downloadUrl: string
  expiresIn: number
}

export interface BidTenderPreviewVo {
  projectId: string
  parseStatus: BidParseStatus
  parsedTenderMarkdown: string | null
  files: BidTenderPreviewFileVo[]
}

const PROJECT_TYPES: BidProjectType[] = ['engineering', 'service', 'general', 'software', 'goods']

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

  @ApiPropertyOptional({ description: '项目类型', enum: PROJECT_TYPES })
  @IsOptional()
  @IsIn(PROJECT_TYPES)
  projectType?: BidProjectType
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

  @ApiPropertyOptional({ description: '项目类型', enum: PROJECT_TYPES })
  @IsOptional()
  @IsIn(PROJECT_TYPES)
  projectType?: BidProjectType

  @ApiPropertyOptional({ description: '开标时间（ISO 8601）' })
  @IsOptional()
  @IsDateString()
  bidOpeningAt?: string | null

  @ApiPropertyOptional({ description: '招标文件资产 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  tenderFileIds?: string[]

  @ApiPropertyOptional({ description: '清单文件资产 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  boqFileIds?: string[]

  @ApiPropertyOptional({ description: '图纸文件资产 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  drawingFileIds?: string[]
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

  @ApiPropertyOptional({ description: '项目类型', enum: PROJECT_TYPES })
  @IsOptional()
  @IsIn(PROJECT_TYPES)
  projectType?: BidProjectType

  @ApiPropertyOptional({ description: '开标时间（ISO 8601）' })
  @IsOptional()
  @IsDateString()
  bidOpeningAt?: string | null

  @ApiPropertyOptional({ description: '招标文件资产 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  tenderFileIds?: string[]

  @ApiPropertyOptional({ description: '清单文件资产 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  boqFileIds?: string[]

  @ApiPropertyOptional({ description: '图纸文件资产 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  drawingFileIds?: string[]
}

export class BidProjectGenerateDto {
  @ApiPropertyOptional({ description: '是否模拟 AI 生成失败（用于测试预扣 + 失败原路退还积分闭环）' })
  @IsOptional()
  @IsBoolean()
  simulateFail?: boolean
}

export class BidProjectParseTenderDto {
  @ApiPropertyOptional({ description: '关联方案 ID（勾选提取暗标格式时自动回填该方案样式）' })
  @IsOptional()
  @IsUUID('all')
  proposalId?: string

  @ApiPropertyOptional({ description: '是否同时 AI 提取暗标排版格式建议' })
  @IsOptional()
  @IsBoolean()
  extractDarkBidStyle?: boolean
}

export class BidScoringCriterionDto {
  @ApiProperty({ description: '评分项唯一标识' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  id: string

  @ApiProperty({ description: '评分类别' })
  @IsString()
  @MaxLength(100)
  category: string

  @ApiProperty({ description: '评分点名称' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  item: string

  @ApiProperty({ description: '满分分值' })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxScore: number

  @ApiProperty({ description: '评分细则说明' })
  @IsString()
  @MaxLength(2000)
  detail: string
}

export class BidProjectRequirementsDto {
  @ApiPropertyOptional({ description: '招标项目名称' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title?: string

  @ApiPropertyOptional({ description: '开标时间（ISO 8601 或 null）' })
  @IsOptional()
  @IsDateString()
  bidOpeningAt?: string | null

  @ApiPropertyOptional({ description: '招标要求' })
  @IsOptional()
  @IsString()
  tenderRequirements?: string | null

  @ApiPropertyOptional({ description: '投标文件组成目录' })
  @IsOptional()
  @IsString()
  bidComposition?: string | null

  @ApiPropertyOptional({ description: '结构化技术评分标准', type: [BidScoringCriterionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BidScoringCriterionDto)
  scoringCriteria?: BidScoringCriterionDto[]

  @ApiPropertyOptional({ description: '清单解析摘要' })
  @IsOptional()
  @IsString()
  boqSummary?: string | null

  @ApiPropertyOptional({ description: '图纸解析摘要' })
  @IsOptional()
  @IsString()
  drawingSummary?: string | null
}
