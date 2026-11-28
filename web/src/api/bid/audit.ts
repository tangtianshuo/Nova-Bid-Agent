/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: 工程暗标合规与废标项一键扫描及自动脱敏 API 客户端
 */
import { http } from '../http'

export type DarkBidRiskSeverity = 'high' | 'medium' | 'low'
export type DarkBidRiskCategory = 'identity_leak' | 'placeholder' | 'person_name' | 'format_noise' | 'style_config'

export interface DarkBidAuditIssueVO {
  id: string
  severity: DarkBidRiskSeverity
  category: DarkBidRiskCategory
  categoryLabel: string
  chapterId: string | null
  chapterTitle: string
  matchedText: string
  excerpt: string
  suggestion: string
  suggestedReplacement: string | null
  canAutoFix: boolean
}

export interface DarkBidScanResultVO {
  score: number
  riskLevel: 'safe' | 'warning' | 'danger'
  summary: {
    total: number
    high: number
    medium: number
    low: number
    autoFixable: number
  }
  issues: DarkBidAuditIssueVO[]
}

export interface DarkBidAutoFixResultVO {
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

export async function scanProposalDarkBid(
  proposalId: string,
  customForbiddenTerms: string[] = [],
): Promise<DarkBidScanResultVO> {
  const { data } = await http.post<DarkBidScanResultVO>(`/bid/proposal/${proposalId}/audit/dark-bid`, {
    customForbiddenTerms,
  })
  return data
}

export async function autoFixProposalDarkBid(
  proposalId: string,
  customForbiddenTerms: string[] = [],
): Promise<DarkBidAutoFixResultVO> {
  const { data } = await http.post<DarkBidAutoFixResultVO>(`/bid/proposal/${proposalId}/audit/dark-bid/auto-fix`, {
    customForbiddenTerms,
  })
  return data
}
