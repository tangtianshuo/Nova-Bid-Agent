/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标 Worker 异步任务处理器：承载 bid.tender.parse（招标文件/清单/图纸解析、结构化评分标准与暗标排版格式抽取）
 */
import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { LlmService } from '../../infra/ai/llm.service'
import { DocumentParserService } from '../../infra/doc/document-parser.service'
import { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import type {
  TaskExecutionHelpers,
  TaskHandlerResult,
  TenantJobContext,
} from '../../infra/task/task.types'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import {
  BID_TASK_TYPES,
  BID_TENDER_PARSE_ESTIMATED_CREDITS,
  mergeBidStyleConfig,
  type BidScoringCriterion,
  type BidStyleConfig,
} from '../bid.constants'
import { BidProjectEntity } from '../entities/bid-project.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'

export interface BidTenderParsePayload extends Record<string, unknown> {
  projectId: string
  proposalId?: string
  extractDarkBidStyle?: boolean
}

interface RawTenderExtraction {
  tenderRequirements?: string
  bidComposition?: string
  scoringCriteria?: {
    id?: string
    category?: string
    item?: string
    maxScore?: number | string
    detail?: string
  }[]
  boqSummary?: string
  drawingSummary?: string
  darkBidStyleSuggestion?: Partial<BidStyleConfig>
}

@Injectable()
export class BidTaskHandler implements OnModuleInit {
  private readonly logger = new Logger(BidTaskHandler.name)

  constructor(
    @InjectRepository(BidProjectEntity)
    private readonly projectRepo: Repository<BidProjectEntity>,
    @InjectRepository(BidProposalEntity)
    private readonly proposalRepo: Repository<BidProposalEntity>,
    private readonly storageService: TenantStorageService,
    private readonly docParser: DocumentParserService,
    private readonly llmService: LlmService,
    private readonly taskService: TenantTaskService,
  ) {}

  onModuleInit(): void {
    this.taskService.registerHandler<BidTenderParsePayload>(
      BID_TASK_TYPES.TENDER_PARSE,
      (ctx, helpers) => this.handleTenderParse(ctx, helpers),
    )
  }

  /** 解析招标/清单/图纸 → 汇总原文 Markdown → LLM 抽取评分标准与暗标格式建议 → 回写项目/方案 */
  async handleTenderParse(
    ctx: TenantJobContext<BidTenderParsePayload>,
    helpers: TaskExecutionHelpers,
  ): Promise<TaskHandlerResult> {
    const { projectId, proposalId, extractDarkBidStyle = false } = ctx.payload
    const project = await this.projectRepo.findOne({
      where: { id: projectId, tenantId: ctx.tenantId },
    })
    if (!project) {
      this.logger.warn(`bid.tender.parse 目标项目不存在或已删除（projectId=${projectId}）`)
      return { resultSummary: { projectId, skipped: true } }
    }

    project.parseStatus = 'parsing'
    project.parseErrorMessage = null
    await this.projectRepo.save(project)

    try {
      await helpers.reportProgress(15, '正在读取并解析招标文件')
      const tenderSections = await this.parseFileGroup(project.tenderFileIds ?? [], ctx.tenantId, '招标文件')

      await helpers.reportProgress(42, '正在解析工程量清单文件')
      const boqSections = await this.parseFileGroup(project.boqFileIds ?? [], ctx.tenantId, '清单文件')

      await helpers.reportProgress(56, '正在解析工程图纸文件')
      const drawingSections = await this.parseFileGroup(project.drawingFileIds ?? [], ctx.tenantId, '图纸文件')

      const combinedMarkdown = [
        ...tenderSections,
        ...boqSections,
        ...drawingSections,
      ].join('\n\n---\n\n')

      const tenderText = tenderSections.join('\n\n').slice(0, 24_000)
      const boqText = boqSections.join('\n\n').slice(0, 6_000)
      const drawingText = drawingSections.join('\n\n').slice(0, 6_000)

      await helpers.reportProgress(70, '正在调用 AI 抽取招标要求、评分标准与暗标排版规则')
      const { data } = await this.llmService.generateStructuredJson<RawTenderExtraction>({
        tenantId: ctx.tenantId,
        messages: [
          {
            role: 'system',
            content: [
              '你是资深工程与政企招投标文件结构化解析专家。',
              '请严格输出合法 JSON，结构为：',
              '{"tenderRequirements":"","bidComposition":"","scoringCriteria":[{"id":"sc-1","category":"","item":"","maxScore":10,"detail":""}],"boqSummary":"","drawingSummary":"","darkBidStyleSuggestion":{"darkBidMode":true,"bwImages":true,"stripSpaces":true,"noSubject":true,"includeHeader":false,"includeFooterPageNo":true,"bodyFont":"SimSun","bodyFontSizePt":12,"marginMm":{"top":25.4,"bottom":25.4,"left":31.8,"right":31.8}}}。',
            ].join(''),
          },
          {
            role: 'user',
            content: [
              `项目名称：${project.title}`,
              extractDarkBidStyle ? '请重点抽取招标文件中的暗标排版要求并填充 darkBidStyleSuggestion。' : '',
              tenderText ? `【招标文件正文】\n${tenderText}` : '',
              boqText ? `【工程量清单内容】\n${boqText}` : '',
              drawingText ? `【图纸资料内容】\n${drawingText}` : '',
            ].filter(Boolean).join('\n\n'),
          },
        ],
      })

      const scoringCriteria = this.normalizeScoringCriteria(data?.scoringCriteria)

      await helpers.reportProgress(90, '正在保存解析结果与结构化评分标准')
      project.parsedTenderMarkdown = combinedMarkdown || null
      project.tenderRequirements = typeof data?.tenderRequirements === 'string'
        ? data.tenderRequirements.trim()
        : null
      project.bidComposition = typeof data?.bidComposition === 'string'
        ? data.bidComposition.trim()
        : null
      project.scoringCriteria = scoringCriteria
      project.boqSummary = typeof data?.boqSummary === 'string' && data.boqSummary.trim()
        ? data.boqSummary.trim()
        : (boqText ? boqText.slice(0, 1500) : null)
      project.drawingSummary = typeof data?.drawingSummary === 'string' && data.drawingSummary.trim()
        ? data.drawingSummary.trim()
        : (drawingText ? drawingText.slice(0, 1500) : null)
      project.parseStatus = 'ready'
      project.parseErrorMessage = null
      await this.projectRepo.save(project)

      let darkBidStyleApplied = false
      if (extractDarkBidStyle && proposalId && data?.darkBidStyleSuggestion) {
        const proposal = await this.proposalRepo.findOne({
          where: { id: proposalId, tenantId: ctx.tenantId, projectId: project.id },
        })
        if (proposal) {
          proposal.styleConfig = mergeBidStyleConfig(proposal.styleConfig, data.darkBidStyleSuggestion)
          await this.proposalRepo.save(proposal)
          darkBidStyleApplied = true
        }
      }

      return {
        resultSummary: {
          projectId: project.id,
          criteriaCount: scoringCriteria.length,
          darkBidStyleApplied,
        },
        actualCredits: BID_TENDER_PARSE_ESTIMATED_CREDITS,
      }
    }
    catch (err) {
      const message = (err as Error)?.message ?? '招标文件解析失败'
      project.parseStatus = 'failed'
      project.parseErrorMessage = message.slice(0, 1000)
      await this.projectRepo.save(project)
      throw err
    }
  }

  private async parseFileGroup(
    fileIds: string[],
    tenantId: string,
    groupLabel: string,
  ): Promise<string[]> {
    const sections: string[] = []
    for (const fileId of fileIds) {
      const { asset, buffer } = await this.storageService.readBuffer(fileId, tenantId)
      const parsed = await this.docParser.parse({
        filename: asset.originalName,
        buffer,
        mimeType: asset.mimeType,
      })
      const body = (parsed.markdown || parsed.plainText || '').trim()
      sections.push(`# [${groupLabel}] ${asset.originalName}\n\n${body}`)
    }
    return sections
  }

  private normalizeScoringCriteria(
    raw: RawTenderExtraction['scoringCriteria'],
  ): BidScoringCriterion[] {
    if (!Array.isArray(raw))
      return []
    return raw
      .map((entry, idx) => {
        const item = typeof entry?.item === 'string' ? entry.item.trim() : ''
        if (!item)
          return null
        const id = typeof entry?.id === 'string' && entry.id.trim() ? entry.id.trim().slice(0, 64) : `sc-${idx + 1}`
        const category = typeof entry?.category === 'string' && entry.category.trim()
          ? entry.category.trim().slice(0, 100)
          : '技术评分'
        const numericScore = Number(entry?.maxScore ?? 0)
        const maxScore = Number.isFinite(numericScore) && numericScore >= 0 ? numericScore : 0
        const detail = typeof entry?.detail === 'string' ? entry.detail.trim().slice(0, 2000) : ''
        return { id, category, item: item.slice(0, 200), maxScore, detail }
      })
      .filter((x): x is BidScoringCriterion => x !== null)
  }
}
