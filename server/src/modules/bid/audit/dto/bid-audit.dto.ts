/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: 工程暗标合规与废标项扫描 DTO 定义
 */
import { ApiPropertyOptional } from '@nestjs/swagger'
import { IsArray, IsOptional, IsString, MaxLength } from 'class-validator'

export class BidDarkBidAuditDto {
  @ApiPropertyOptional({ description: '自定义敏感词/黑名单列表（如本公司全称、简称、项目经理姓名）', type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  customForbiddenTerms?: string[]
}

export interface BidDarkBidAutoFixVo {
  fixedChapterCount: number
  fixedIssueCount: number
  remainingReport: {
    score: number
    riskLevel: 'safe' | 'warning' | 'danger'
    summary: {
      total: number
      high: number
      medium: number
      low: number
      autoFixable: number
    }
  }
}
