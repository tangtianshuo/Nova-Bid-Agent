/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: 工程暗标合规与废标项一键扫描与自动脱敏修复服务：联动章节版本快照与方案 contentHash（自动触发旧导出审批失效）
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import { countBidWords } from '../agent/prompts/bid-prompt-fragments'
import { DarkBidAuditSkill, type DarkBidScanResult } from '../agent/skills/dark-bid-audit.skill'
import { mergeBidStyleConfig } from '../bid.constants'
import { BidChapterService } from '../chapter/bid-chapter.service'
import { BidChapterVersionEntity } from '../entities/bid-chapter-version.entity'
import { BidChapterEntity } from '../entities/bid-chapter.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'
import { BidErrorCode } from '../error-codes'
import type { BidDarkBidAuditDto, BidDarkBidAutoFixVo } from './dto/bid-audit.dto'

function replaceTextInProseMirrorJson(
  node: unknown,
  replacements: { from: string, to: string }[],
): unknown {
  if (Array.isArray(node))
    return node.map(item => replaceTextInProseMirrorJson(item, replacements))
  if (node !== null && typeof node === 'object') {
    const rec = { ...(node as Record<string, unknown>) }
    if (typeof rec.text === 'string') {
      let next = rec.text
      for (const r of replacements) {
        if (r.from)
          next = next.split(r.from).join(r.to)
      }
      rec.text = next
    }
    if (Array.isArray(rec.content))
      rec.content = replaceTextInProseMirrorJson(rec.content, replacements)
    return rec
  }
  return node
}

@Injectable()
export class BidAuditService {
  constructor(
    @InjectRepository(BidProposalEntity)
    private readonly proposalRepo: Repository<BidProposalEntity>,
    @InjectRepository(BidChapterEntity)
    private readonly chapterRepo: Repository<BidChapterEntity>,
    @InjectRepository(BidChapterVersionEntity)
    private readonly versionRepo: Repository<BidChapterVersionEntity>,
    private readonly darkBidAuditSkill: DarkBidAuditSkill,
    private readonly chapterService: BidChapterService,
  ) {}

  /** 扫描整份技术标方案的暗标合规与废标风险项 */
  async scanDarkBid(proposalId: string, dto: BidDarkBidAuditDto = {}): Promise<DarkBidScanResult> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId } })
    if (!proposal) {
      throw businessError(BidErrorCode.PROPOSAL_NOT_EXISTS.message, {
        code: BidErrorCode.PROPOSAL_NOT_EXISTS,
      })
    }

    const chapters = await this.chapterRepo.find({
      where: { tenantId, proposalId: proposal.id },
      order: { sortOrder: 'ASC', createTime: 'ASC' },
    })
    const style = mergeBidStyleConfig(proposal.styleConfig)

    return this.darkBidAuditSkill.scan({
      chapters: chapters.map(ch => ({
        id: ch.id,
        numbering: ch.numbering,
        title: ch.title,
        contentHtml: ch.contentHtml,
      })),
      customForbiddenTerms: dto.customForbiddenTerms,
      darkBidMode: style.darkBidMode,
      includeHeader: style.includeHeader,
      headerText: style.headerText,
    })
  }

  /** 一键智能脱敏修复所有可自动修复的暗标/废标项，并留存版本快照与触发审批防篡改哈希刷新 */
  async autoFixDarkBid(proposalId: string, dto: BidDarkBidAuditDto = {}): Promise<BidDarkBidAutoFixVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const report = await this.scanDarkBid(proposalId, dto)
    const fixable = report.issues.filter(i => i.canAutoFix && i.chapterId && i.suggestedReplacement !== null)

    if (fixable.length === 0) {
      return {
        fixedChapterCount: 0,
        fixedIssueCount: 0,
        remainingReport: {
          score: report.score,
          riskLevel: report.riskLevel,
          summary: report.summary,
        },
      }
    }

    // 按章节聚合待替换文本（按长度降序，避免短词先替换破坏长词）
    const byChapter = new Map<string, { from: string, to: string }[]>()
    for (const issue of fixable) {
      if (!issue.chapterId)
        continue
      const list = byChapter.get(issue.chapterId) ?? []
      list.push({ from: issue.matchedText, to: issue.suggestedReplacement ?? '' })
      byChapter.set(issue.chapterId, list)
    }

    let fixedChapterCount = 0
    for (const [chapterId, rawReplacements] of byChapter.entries()) {
      const chapter = await this.chapterRepo.findOne({ where: { id: chapterId, proposalId, tenantId } })
      if (!chapter?.contentHtml)
        continue

      const replacements = [...rawReplacements].sort((a, b) => b.from.length - a.from.length)
      let nextHtml = chapter.contentHtml
      for (const r of replacements) {
        if (r.from)
          nextHtml = nextHtml.split(r.from).join(r.to)
      }
      if (nextHtml === chapter.contentHtml)
        continue

      const nextJson = chapter.contentJson
        ? (replaceTextInProseMirrorJson(chapter.contentJson, replacements) as Record<string, unknown>)
        : null
      const wordCount = countBidWords(nextHtml)

      chapter.contentHtml = nextHtml
      chapter.contentJson = nextJson
      chapter.actualWords = wordCount
      chapter.status = wordCount > 0 ? 'edited' : 'pending'
      chapter.currentVersion = (chapter.currentVersion ?? 0) + 1
      const saved = await this.chapterRepo.save(chapter)

      await this.versionRepo.save(
        this.versionRepo.create({
          tenantId,
          chapterId: saved.id,
          proposalId: saved.proposalId,
          versionNo: saved.currentVersion,
          source: 'manual_save',
          contentHtml: saved.contentHtml,
          contentJson: saved.contentJson,
          wordCount,
          ragCitations: [],
          promptSnapshot: { action: 'dark_bid_auto_fix', replacedCount: replacements.length },
        }),
      )
      fixedChapterCount += 1
    }

    if (fixedChapterCount > 0)
      await this.chapterService.recalculateProposalStats(proposalId, tenantId)

    const remaining = await this.scanDarkBid(proposalId, dto)
    return {
      fixedChapterCount,
      fixedIssueCount: fixable.length,
      remainingReport: {
        score: remaining.score,
        riskLevel: remaining.riskLevel,
        summary: remaining.summary,
      },
    }
  }
}
