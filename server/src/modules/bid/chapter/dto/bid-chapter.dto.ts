/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书目录树、章节正文、划词微调与历史版本 DTO 及视图对象契约
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator'

import type {
  BidChapterStatus,
  BidChapterVersionSource,
  BidInlineEditAction,
  BidOutlineStrategy,
  BidRagCitation,
} from '../../bid.constants'

export interface BidChapterTreeNodeVo {
  id: string
  proposalId: string
  parentId: string | null
  level: number
  sortOrder: number
  numbering: string
  title: string
  scoringPointRefs: string[]
  writingIdea: string | null
  targetPages: number
  targetWords: number
  actualWords: number
  status: BidChapterStatus
  currentVersion: number
  lastTaskId: string | null
  children: BidChapterTreeNodeVo[]
}

export interface BidChapterTreeResultVo {
  proposalId: string
  totalChapters: number
  generatedChapters: number
  totalTargetPages: number
  totalTargetWords: number
  totalActualWords: number
  chapters: BidChapterTreeNodeVo[]
}

export interface BidChapterDetailVo {
  id: string
  proposalId: string
  parentId: string | null
  level: number
  sortOrder: number
  numbering: string
  title: string
  scoringPointRefs: string[]
  writingIdea: string | null
  targetPages: number
  targetWords: number
  actualWords: number
  contentHtml: string | null
  contentJson: Record<string, unknown> | null
  status: BidChapterStatus
  currentVersion: number
  lastTaskId: string | null
  latestRagCitations: BidRagCitation[]
  updateTime: Date
}

export interface BidChapterVersionVo {
  id: string
  chapterId: string
  versionNo: number
  source: BidChapterVersionSource
  contentHtml: string | null
  wordCount: number
  ragCitations: BidRagCitation[]
  createTime: Date
}

export class BidOutlineGenerateDto {
  @ApiPropertyOptional({ description: '目录生成策略（缺省沿用方案当前策略）' })
  @IsOptional()
  @IsIn(['merged', 'scoring_only', 'composition_only', 'custom'])
  strategy?: BidOutlineStrategy

  @ApiPropertyOptional({ description: '目标总页数（缺省沿用方案目标页数）' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  targetPages?: number
}

export class BidChapterBatchItemDto {
  @ApiPropertyOptional({ description: '已有章节 ID（新建节点可传客户端临时 UUID 或省略）' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  id?: string

  @ApiPropertyOptional({ description: '父级章节 ID（一级章为 null）' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  parentId?: string | null

  @ApiProperty({ description: '章节标题' })
  @IsString()
  @IsNotEmpty({ message: '章节标题不能为空' })
  @MaxLength(200)
  title: string

  @ApiPropertyOptional({ description: '同级排序序号' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number

  @ApiPropertyOptional({ description: '目标页数' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.1)
  targetPages?: number

  @ApiPropertyOptional({ description: '目标字数' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  targetWords?: number

  @ApiPropertyOptional({ description: '关联评分点 ID 列表' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scoringPointRefs?: string[]
}

export class BidChapterBatchSaveDto {
  @ApiProperty({ description: '完整目录节点列表（增删改与排序统一落库）', type: [BidChapterBatchItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BidChapterBatchItemDto)
  items: BidChapterBatchItemDto[]

  @ApiPropertyOptional({ description: '可选：按比例重设全篇目标总页数' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  rescaleTotalPages?: number
}

export class BidChapterSaveContentDto {
  @ApiPropertyOptional({ description: '章节标题（可选同时修改）' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string

  @ApiPropertyOptional({ description: '章节正文 HTML' })
  @IsOptional()
  @IsString()
  contentHtml?: string | null

  @ApiPropertyOptional({ description: '章节正文 Tiptap ProseMirror JSON AST' })
  @IsOptional()
  @IsObject()
  contentJson?: Record<string, unknown> | null
}

export class BidChapterGenerateDto {
  @ApiPropertyOptional({ description: '用户补充写作指令（可选）' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  customInstruction?: string

  @ApiPropertyOptional({ description: '是否覆盖重写（默认 true）' })
  @IsOptional()
  @IsBoolean()
  rewrite?: boolean
}

export class BidProposalGenerateAllDto {
  @ApiPropertyOptional({ description: '是否仅生成尚未完成的正文章节（默认 true）' })
  @IsOptional()
  @IsBoolean()
  onlyPending?: boolean
}

export class BidInlineEditDto {
  @ApiProperty({ description: '划词微调动作', enum: ['rewrite', 'expand', 'shorten', 'to_table', 'flowchart'] })
  @IsIn(['rewrite', 'expand', 'shorten', 'to_table', 'flowchart'])
  action: BidInlineEditAction

  @ApiProperty({ description: '选中的正文文本' })
  @IsString()
  @IsNotEmpty({ message: '请先选中要修改的文本内容' })
  @MaxLength(8000)
  selectedText: string

  @ApiPropertyOptional({ description: '补充修改要求' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  customRequirement?: string
}

export class BidVersionRestoreParamDto {
  @IsUUID('all')
  id: string

  @IsUUID('all')
  versionId: string
}

export class BidChapterGenerateImageDto {
  @ApiProperty({ description: '工程配图场景', enum: ['process', 'safety', 'layout', 'structure'] })
  @IsIn(['process', 'safety', 'layout', 'structure'])
  scene: 'process' | 'safety' | 'layout' | 'structure'

  @ApiPropertyOptional({ description: '补充绘图描述（可选）' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  customPrompt?: string
}

export interface BidChapterGeneratedImageVo {
  imageId: string | null
  fileId: string
  url: string
  caption: string
  revisedPrompt: string
  model: string
  isMock: boolean
}
