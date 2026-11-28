/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: AI 编标经营与效能分析看板 DTO 与出参类型定义
 */
import { ApiPropertyOptional } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator'

export type DashboardRange = '7d' | '30d' | 'quarter' | 'year'
export type EfficiencyDimension = 'dept' | 'user'
export type DashboardStageGroup = 'creating' | 'outlining' | 'writing' | 'exported'

export class DashboardRangeDto {
  @ApiPropertyOptional({ description: '时间范围', enum: ['7d', '30d', 'quarter', 'year'] })
  @IsOptional()
  @IsIn(['7d', '30d', 'quarter', 'year'])
  range?: DashboardRange
}

export class DashboardEfficiencyDto {
  @ApiPropertyOptional({ description: '时间范围', enum: ['7d', '30d', 'quarter', 'year'] })
  @IsOptional()
  @IsIn(['7d', '30d', 'quarter', 'year'])
  range?: DashboardRange

  @ApiPropertyOptional({ description: '统计维度', enum: ['dept', 'user'] })
  @IsOptional()
  @IsIn(['dept', 'user'])
  dimension?: EfficiencyDimension
}

export class DashboardTrackingDto {
  @ApiPropertyOptional({ description: '页码', default: 1 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  pageNo = 1

  @ApiPropertyOptional({ description: '每页条数', default: 10 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 10

  @ApiPropertyOptional({ description: '时间范围', enum: ['7d', '30d', 'quarter', 'year'] })
  @IsOptional()
  @IsIn(['7d', '30d', 'quarter', 'year'])
  range?: DashboardRange

  @ApiPropertyOptional({ description: '阶段筛选', enum: ['creating', 'outlining', 'writing', 'exported'] })
  @IsOptional()
  @IsIn(['creating', 'outlining', 'writing', 'exported'])
  stage?: DashboardStageGroup

  @ApiPropertyOptional({ description: '项目名称/方案名称关键词' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  keyword?: string
}

export interface DashboardOverviewVo {
  activeProposals: number
  activeMomPercent: number
  monthWords: number
  todayWords: number
  monthCompleted: number
  todayCompleted: number
  avgDurationDays: number
  avgDurationMomPercent: number
}

export interface DashboardStageDistributionItemVo {
  stage: DashboardStageGroup
  label: string
  count: number
  ratio: number
}

export interface DashboardEfficiencyItemVo {
  id: string
  name: string
  projectCount: number
  proposalCount: number
  totalWords: number
}

export interface DashboardTrackingItemVo {
  proposalId: string
  projectId: string
  projectTitle: string
  proposalName: string
  deptName: string
  ownerName: string
  stageGroup: DashboardStageGroup
  stageLabel: string
  progressPercent: number
  totalWords: number
  targetWords: number
  updateTime: Date
}
