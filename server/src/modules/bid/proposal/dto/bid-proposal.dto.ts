/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 投标方案 DTO 与视图对象契约（支持多方案创建、克隆衍生、局部更新与工作台联合详情）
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
} from 'class-validator'

import type {
  BidOutlineStrategy,
  BidProposalStage,
  BidStyleConfig,
} from '../../bid.constants'
import type { BidProjectVo } from '../../project/dto/bid-project.dto'

const OUTLINE_STRATEGIES: BidOutlineStrategy[] = ['merged', 'scoring_only', 'composition_only', 'custom']
const PROPOSAL_STAGES: BidProposalStage[] = ['step1_setup', 'step2_requirements', 'step3_outline', 'step4_writing', 'exported']

export interface BidProposalVo {
  id: string
  tenantId: string
  deptId: string | null
  projectId: string
  name: string
  isPrimary: boolean
  targetPages: number
  targetWords: number
  styleConfig: BidStyleConfig
  outlineStrategy: BidOutlineStrategy
  linkedKbDocIds: string[]
  linkedKbProductIds: string[]
  stage: BidProposalStage
  progressPercent: number
  totalWords: number
  contentHash: string | null
  exportedAt: Date | null
  createTime: Date
  updateTime: Date
}

export interface BidProposalDetailVo extends BidProposalVo {
  project: BidProjectVo
}

export class BidProposalCreateDto {
  @ApiProperty({ description: '所属标书项目 id' })
  @IsUUID('all', { message: '项目 id 格式不正确' })
  projectId: string

  @ApiProperty({ description: '投标方案名称' })
  @IsString({ message: '方案名称必须为字符串' })
  @IsNotEmpty({ message: '方案名称不能为空' })
  @MaxLength(150, { message: '方案名称不能超过 150 个字符' })
  name: string

  @ApiPropertyOptional({ description: '目标页数（默认 100，最大 5000）' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  targetPages?: number

  @ApiPropertyOptional({ description: '估算目标字数（不传则按 targetPages × 500 推算）' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  targetWords?: number

  @ApiPropertyOptional({ description: '引用的样式方案预设 id' })
  @IsOptional()
  @IsUUID('all')
  stylePresetId?: string

  @ApiPropertyOptional({ description: 'Word / 暗标排版样式局部覆写配置' })
  @IsOptional()
  @IsObject()
  styleConfig?: Partial<BidStyleConfig>

  @ApiPropertyOptional({ description: '目录生成策略', enum: OUTLINE_STRATEGIES })
  @IsOptional()
  @IsIn(OUTLINE_STRATEGIES)
  outlineStrategy?: BidOutlineStrategy

  @ApiPropertyOptional({ description: '关联企业知识库文档素材 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  linkedKbDocIds?: string[]

  @ApiPropertyOptional({ description: '关联企业知识库产品素材 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  linkedKbProductIds?: string[]
}

export class BidProposalUpdateDto {
  @ApiPropertyOptional({ description: '投标方案名称' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string

  @ApiPropertyOptional({ description: '目标页数（1~5000）' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  targetPages?: number

  @ApiPropertyOptional({ description: '估算目标字数' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  targetWords?: number

  @ApiPropertyOptional({ description: 'Word / 暗标排版样式局部覆写配置' })
  @IsOptional()
  @IsObject()
  styleConfig?: Partial<BidStyleConfig>

  @ApiPropertyOptional({ description: '目录生成策略', enum: OUTLINE_STRATEGIES })
  @IsOptional()
  @IsIn(OUTLINE_STRATEGIES)
  outlineStrategy?: BidOutlineStrategy

  @ApiPropertyOptional({ description: '关联企业知识库文档素材 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  linkedKbDocIds?: string[]

  @ApiPropertyOptional({ description: '关联企业知识库产品素材 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  linkedKbProductIds?: string[]

  @ApiPropertyOptional({ description: '当前编标向导阶段', enum: PROPOSAL_STAGES })
  @IsOptional()
  @IsIn(PROPOSAL_STAGES)
  stage?: BidProposalStage
}

export class BidProposalCloneDto {
  @ApiPropertyOptional({ description: '新衍生方案名称（缺省为原名称-副本）' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string
}
