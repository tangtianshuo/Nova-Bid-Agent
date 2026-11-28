/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标 Worker 异步任务处理器：承载招标文件解析（M6）、量化目录生成、单章流式写作与全篇一键分章生成（M7）
 */
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { ImageGenService, type GanttBarItem } from '../../infra/ai/image-gen.service'
import { LlmService } from '../../infra/ai/llm.service'
import { DocumentParserService } from '../../infra/doc/document-parser.service'
import { WordRenderService } from '../../infra/doc/word-render.service'
import { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import type {
  TaskExecutionHelpers,
  TaskHandlerResult,
  TenantJobContext,
} from '../../infra/task/task.types'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import { BidOutlineAgent } from '../agent/orchestrator/bid-outline.agent'
import { BidWriterAgent } from '../agent/orchestrator/bid-writer.agent'
import { AppendixTableSkill } from '../agent/skills/appendix-table.skill'
import {
  BID_APPENDIX_GENERATE_CREDITS,
  BID_CHAPTER_GENERATE_CREDITS,
  BID_OUTLINE_GENERATE_CREDITS,
  BID_TASK_TYPES,
  BID_TENDER_PARSE_ESTIMATED_CREDITS,
  mergeBidStyleConfig,
  type BidAppendixColumnSchema,
  type BidAppendixType,
  type BidOutlineStrategy,
  type BidScoringCriterion,
  type BidStyleConfig,
} from '../bid.constants'
import { BidChapterService } from '../chapter/bid-chapter.service'
import { BidAppendixTableEntity } from '../entities/bid-appendix-table.entity'
import { BidChapterVersionEntity } from '../entities/bid-chapter-version.entity'
import { BidChapterEntity } from '../entities/bid-chapter.entity'
import { BidExportApprovalEntity } from '../entities/bid-export-approval.entity'
import { BidProjectEntity } from '../entities/bid-project.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'

export interface BidTenderParsePayload extends Record<string, unknown> {
  projectId: string
  proposalId?: string
  extractDarkBidStyle?: boolean
}

export interface BidOutlineGeneratePayload extends Record<string, unknown> {
  proposalId: string
  strategy?: BidOutlineStrategy
  targetPages?: number
}

export interface BidChapterGeneratePayload extends Record<string, unknown> {
  proposalId: string
  chapterId: string
  customInstruction?: string
  rewrite?: boolean
}

export interface BidProposalGenerateAllPayload extends Record<string, unknown> {
  proposalId: string
  onlyPending?: boolean
}

export interface BidAppendixGeneratePayload extends Record<string, unknown> {
  proposalId: string
  items: {
    appendixType: BidAppendixType
    title?: string
    columnsSchema?: BidAppendixColumnSchema[]
    rowCount?: number
  }[]
}

export interface BidProposalExportPayload extends Record<string, unknown> {
  proposalId: string
  approvalId: string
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
    @Optional()
    @InjectRepository(BidChapterEntity)
    private readonly chapterRepo?: Repository<BidChapterEntity>,
    @Optional()
    @InjectRepository(BidChapterVersionEntity)
    private readonly versionRepo?: Repository<BidChapterVersionEntity>,
    @Optional()
    private readonly outlineAgent?: BidOutlineAgent,
    @Optional()
    private readonly writerAgent?: BidWriterAgent,
    @Optional()
    private readonly chapterService?: BidChapterService,
    @Optional()
    @InjectRepository(BidAppendixTableEntity)
    private readonly appendixRepo?: Repository<BidAppendixTableEntity>,
    @Optional()
    @InjectRepository(BidExportApprovalEntity)
    private readonly approvalRepo?: Repository<BidExportApprovalEntity>,
    @Optional()
    private readonly appendixSkill?: AppendixTableSkill,
    @Optional()
    private readonly wordRenderService?: WordRenderService,
    @Optional()
    private readonly imageGenService?: ImageGenService,
  ) {}

  onModuleInit(): void {
    this.taskService.registerHandler<BidTenderParsePayload>(
      BID_TASK_TYPES.TENDER_PARSE,
      (ctx, helpers) => this.handleTenderParse(ctx, helpers),
    )
    this.taskService.registerHandler<BidOutlineGeneratePayload>(
      BID_TASK_TYPES.OUTLINE_GENERATE,
      (ctx, helpers) => this.handleOutlineGenerate(ctx, helpers),
    )
    this.taskService.registerHandler<BidChapterGeneratePayload>(
      BID_TASK_TYPES.CHAPTER_GENERATE,
      (ctx, helpers) => this.handleChapterGenerate(ctx, helpers),
    )
    this.taskService.registerHandler<BidProposalGenerateAllPayload>(
      BID_TASK_TYPES.PROPOSAL_GENERATE_ALL,
      (ctx, helpers) => this.handleProposalGenerateAll(ctx, helpers),
    )
    this.taskService.registerHandler<BidAppendixGeneratePayload>(
      BID_TASK_TYPES.APPENDIX_GENERATE,
      (ctx, helpers) => this.handleAppendixGenerate(ctx, helpers),
    )
    this.taskService.registerHandler<BidProposalExportPayload>(
      BID_TASK_TYPES.PROPOSAL_EXPORT,
      (ctx, helpers) => this.handleProposalExport(ctx, helpers),
    )
  }

  /** M6：解析招标/清单/图纸 → 汇总原文 Markdown → LLM 抽取评分标准与暗标格式建议 → 回写项目/方案 */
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

  /** M7 Step 3：调用 BidOutlineAgent 规划并细化量化目录树，替换方案章节并核销积分 */
  async handleOutlineGenerate(
    ctx: TenantJobContext<BidOutlineGeneratePayload>,
    helpers: TaskExecutionHelpers,
  ): Promise<TaskHandlerResult> {
    if (!this.chapterRepo || !this.outlineAgent)
      throw new Error('BidOutlineAgent 未就绪')

    const { proposalId } = ctx.payload
    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId: ctx.tenantId } })
    if (!proposal)
      return { resultSummary: { proposalId, skipped: true } }

    const project = await this.projectRepo.findOne({ where: { id: proposal.projectId, tenantId: ctx.tenantId } })
    if (!project)
      return { resultSummary: { proposalId, skipped: true } }

    await helpers.reportProgress(20, '正在调用目录规划 Agent 生成一级目录与 A~E 权重配页')
    const strategy = ctx.payload.strategy ?? proposal.outlineStrategy ?? 'merged'
    const targetPages = ctx.payload.targetPages ?? proposal.targetPages ?? 100

    const generatedNodes = await this.outlineAgent.generateOutline(
      { tenantId: ctx.tenantId, projectId: project.id, proposalId: proposal.id },
      {
        projectTitle: project.title,
        projectType: project.projectType ?? 'engineering',
        strategy,
        targetPages,
        tenderRequirements: project.tenderRequirements,
        bidComposition: project.bidComposition,
        boqSummary: project.boqSummary,
        scoringCriteria: project.scoringCriteria ?? [],
      },
    )

    await helpers.reportProgress(80, `正在落库 ${generatedNodes.length} 个量化目录节点`)
    const existing = await this.chapterRepo.find({ where: { tenantId: ctx.tenantId, proposalId: proposal.id } })
    if (existing.length > 0)
      await this.chapterRepo.softRemove(existing)

    const entities = generatedNodes.map(node =>
      this.chapterRepo!.create({
        id: node.id,
        tenantId: ctx.tenantId,
        proposalId: proposal.id,
        parentId: node.parentId,
        level: node.level,
        sortOrder: node.sortOrder,
        numbering: node.numbering,
        title: node.title,
        scoringPointRefs: node.scoringPointRefs,
        writingIdea: null,
        targetPages: node.targetPages,
        targetWords: node.targetWords,
        actualWords: 0,
        contentHtml: null,
        contentJson: null,
        status: 'pending',
        currentVersion: 0,
        lastTaskId: ctx.taskId,
      }),
    )
    await this.chapterRepo.save(entities)

    proposal.outlineStrategy = strategy
    proposal.targetPages = targetPages
    proposal.stage = 'step3_outline'
    await this.proposalRepo.save(proposal)
    await this.chapterService?.recalculateProposalStats(proposal.id, ctx.tenantId)

    return {
      resultSummary: {
        proposalId: proposal.id,
        chapterCount: entities.length,
        targetPages,
      },
      actualCredits: BID_OUTLINE_GENERATE_CREDITS,
    }
  }

  /** M7 Step 4：单章 RAG 融合 + 两阶段思路/流式写作，逐片推流 SSE，异常强制回落章状态 */
  async handleChapterGenerate(
    ctx: TenantJobContext<BidChapterGeneratePayload>,
    helpers: TaskExecutionHelpers,
  ): Promise<TaskHandlerResult> {
    if (!this.chapterRepo || !this.versionRepo || !this.writerAgent)
      throw new Error('BidWriterAgent 未就绪')

    const { proposalId, chapterId, customInstruction, rewrite = true } = ctx.payload
    const chapter = await this.chapterRepo.findOne({ where: { id: chapterId, proposalId, tenantId: ctx.tenantId } })
    if (!chapter)
      return { resultSummary: { chapterId, skipped: true } }

    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId: ctx.tenantId } })
    const project = proposal
      ? await this.projectRepo.findOne({ where: { id: proposal.projectId, tenantId: ctx.tenantId } })
      : null
    if (!proposal || !project)
      return { resultSummary: { chapterId, skipped: true } }

    const fallbackStatus = (chapter.actualWords ?? 0) > 0 ? 'edited' : 'pending'
    chapter.status = 'generating'
    chapter.lastTaskId = ctx.taskId
    await this.chapterRepo.save(chapter)

    try {
      await helpers.reportProgress(15, `正在检索企业知识库并规划「${chapter.title}」编写思路`)
      const matchedCriteria = (chapter.scoringPointRefs ?? []).length > 0
        ? (project.scoringCriteria ?? []).filter(c => chapter.scoringPointRefs.includes(c.id))
        : (project.scoringCriteria ?? []).slice(0, 3)

      let streamedChars = 0
      const written = await this.writerAgent.writeChapter(
        {
          tenantId: ctx.tenantId,
          projectId: project.id,
          proposalId: proposal.id,
          onDelta: async (delta) => {
            streamedChars += delta.length
            const pct = Math.min(90, 25 + Math.round((streamedChars / Math.max(300, chapter.targetWords)) * 60))
            await helpers.reportProgress(pct, `正在流式撰写「${chapter.title}」`, delta)
          },
        },
        {
          projectTitle: project.title,
          projectType: project.projectType ?? 'engineering',
          chapterTitle: chapter.title,
          chapterNumbering: chapter.numbering,
          targetWords: chapter.targetWords,
          totalPages: proposal.targetPages,
          styleConfig: mergeBidStyleConfig(proposal.styleConfig),
          tenderRequirements: project.tenderRequirements,
          boqSummary: project.boqSummary,
          scoringCriteria: matchedCriteria,
          linkedKbDocIds: proposal.linkedKbDocIds ?? [],
          linkedKbProductIds: proposal.linkedKbProductIds ?? [],
          existingWritingIdea: rewrite ? null : chapter.writingIdea,
          customInstruction,
        },
      )

      chapter.writingIdea = written.writingIdea
      chapter.contentHtml = written.contentHtml
      chapter.contentJson = written.contentJson
      chapter.actualWords = written.wordCount
      chapter.status = 'generated'
      chapter.currentVersion = (chapter.currentVersion ?? 0) + 1
      await this.chapterRepo.save(chapter)

      await this.versionRepo.save(
        this.versionRepo.create({
          tenantId: ctx.tenantId,
          chapterId: chapter.id,
          proposalId: proposal.id,
          versionNo: chapter.currentVersion,
          source: rewrite && chapter.currentVersion > 1 ? 'ai_rewrite' : 'ai_generate',
          contentHtml: written.contentHtml,
          contentJson: written.contentJson,
          wordCount: written.wordCount,
          ragCitations: written.ragCitations,
          promptSnapshot: written.promptSnapshot,
        }),
      )

      await this.chapterService?.recalculateProposalStats(proposal.id, ctx.tenantId)
      return {
        resultSummary: {
          chapterId: chapter.id,
          versionNo: chapter.currentVersion,
          wordCount: written.wordCount,
          ragCitationCount: written.ragCitations.length,
        },
        actualCredits: BID_CHAPTER_GENERATE_CREDITS,
      }
    }
    catch (err) {
      chapter.status = fallbackStatus
      await this.chapterRepo.save(chapter)
      throw err
    }
  }

  /** M7 Step 4：全篇一键生成（每完成一章立即落库 + 分步核销积分，中途失败已写章保留、余量积分自动退还） */
  async handleProposalGenerateAll(
    ctx: TenantJobContext<BidProposalGenerateAllPayload>,
    helpers: TaskExecutionHelpers,
  ): Promise<TaskHandlerResult> {
    if (!this.chapterRepo || !this.versionRepo || !this.writerAgent)
      throw new Error('BidWriterAgent 未就绪')

    const { proposalId, onlyPending = true } = ctx.payload
    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId: ctx.tenantId } })
    const project = proposal
      ? await this.projectRepo.findOne({ where: { id: proposal.projectId, tenantId: ctx.tenantId } })
      : null
    if (!proposal || !project)
      return { resultSummary: { proposalId, skipped: true } }

    const allChapters = await this.chapterRepo.find({
      where: { tenantId: ctx.tenantId, proposalId: proposal.id },
      order: { level: 'ASC', sortOrder: 'ASC' },
    })
    const parentIds = new Set(allChapters.map(c => c.parentId).filter(Boolean))
    const leaves = allChapters.filter(c => !parentIds.has(c.id))
    const targets = onlyPending ? leaves.filter(c => c.status === 'pending') : leaves

    let completedCount = 0
    for (let idx = 0; idx < targets.length; idx++) {
      const chapter = targets[idx]
      const fallbackStatus = (chapter.actualWords ?? 0) > 0 ? 'edited' : 'pending'
      chapter.status = 'generating'
      chapter.lastTaskId = ctx.taskId
      await this.chapterRepo.save(chapter)

      const baseProgress = Math.round((idx / Math.max(1, targets.length)) * 90)
      await helpers.reportProgress(baseProgress, `正在撰写第 ${idx + 1}/${targets.length} 节：${chapter.title}`)

      try {
        const matchedCriteria = (chapter.scoringPointRefs ?? []).length > 0
          ? (project.scoringCriteria ?? []).filter(c => chapter.scoringPointRefs.includes(c.id))
          : (project.scoringCriteria ?? []).slice(0, 3)

        const written = await this.writerAgent.writeChapter(
          { tenantId: ctx.tenantId, projectId: project.id, proposalId: proposal.id },
          {
            projectTitle: project.title,
            projectType: project.projectType ?? 'engineering',
            chapterTitle: chapter.title,
            chapterNumbering: chapter.numbering,
            targetWords: chapter.targetWords,
            totalPages: proposal.targetPages,
            styleConfig: mergeBidStyleConfig(proposal.styleConfig),
            tenderRequirements: project.tenderRequirements,
            boqSummary: project.boqSummary,
            scoringCriteria: matchedCriteria,
            linkedKbDocIds: proposal.linkedKbDocIds ?? [],
            linkedKbProductIds: proposal.linkedKbProductIds ?? [],
          },
        )

        chapter.writingIdea = written.writingIdea
        chapter.contentHtml = written.contentHtml
        chapter.contentJson = written.contentJson
        chapter.actualWords = written.wordCount
        chapter.status = 'generated'
        chapter.currentVersion = (chapter.currentVersion ?? 0) + 1
        await this.chapterRepo.save(chapter)

        await this.versionRepo.save(
          this.versionRepo.create({
            tenantId: ctx.tenantId,
            chapterId: chapter.id,
            proposalId: proposal.id,
            versionNo: chapter.currentVersion,
            source: 'ai_generate',
            contentHtml: written.contentHtml,
            contentJson: written.contentJson,
            wordCount: written.wordCount,
            ragCitations: written.ragCitations,
            promptSnapshot: written.promptSnapshot,
          }),
        )

        await this.chapterService?.recalculateProposalStats(proposal.id, ctx.tenantId)
        await helpers.settlePartialCredits(
          BID_CHAPTER_GENERATE_CREDITS,
          `chapter:${chapter.id}:v${chapter.currentVersion}`,
          `全篇生成分步核销：${chapter.numbering} ${chapter.title}`,
        )
        completedCount++
      }
      catch (err) {
        chapter.status = fallbackStatus
        await this.chapterRepo.save(chapter)
        throw err
      }
    }

    return {
      resultSummary: {
        proposalId: proposal.id,
        completedCount,
        totalTargets: targets.length,
      },
      // 每章均已分步核销，最终补核销额为 0（余量由 TenantTaskService 自动释放）
      actualCredits: 0,
    }
  }

  /** M8：批量生成工程 5 大专项附表并落库 bid_appendix_table */
  async handleAppendixGenerate(
    ctx: TenantJobContext<BidAppendixGeneratePayload>,
    helpers: TaskExecutionHelpers,
  ): Promise<TaskHandlerResult> {
    if (!this.appendixRepo || !this.appendixSkill)
      throw new Error('AppendixTableSkill 未就绪')

    const { proposalId, items } = ctx.payload
    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId: ctx.tenantId } })
    const project = proposal
      ? await this.projectRepo.findOne({ where: { id: proposal.projectId, tenantId: ctx.tenantId } })
      : null
    if (!proposal || !project)
      return { resultSummary: { proposalId, skipped: true } }

    const createdIds: string[] = []
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      await helpers.reportProgress(
        Math.round(((i + 0.3) / Math.max(1, items.length)) * 90),
        `正在生成附表（${i + 1}/${items.length}）：${item.title ?? item.appendixType}`,
      )
      const generated = await this.appendixSkill.execute(
        { tenantId: ctx.tenantId, projectId: project.id, proposalId: proposal.id },
        {
          projectTitle: project.title,
          appendixType: item.appendixType,
          title: item.title,
          columnsSchema: item.columnsSchema,
          rowCount: item.rowCount,
          tenderRequirements: project.tenderRequirements,
          boqSummary: project.boqSummary,
        },
      )

      const saved = await this.appendixRepo.save(
        this.appendixRepo.create({
          tenantId: ctx.tenantId,
          proposalId: proposal.id,
          chapterId: null,
          appendixType: item.appendixType,
          title: generated.title,
          templateSource: 'system',
          columnsSchema: generated.columnsSchema,
          rowsData: generated.rowsData,
          chartConfig: generated.chartConfig,
        }),
      )
      createdIds.push(saved.id)
    }

    return {
      resultSummary: { proposalId, createdCount: createdIds.length, appendixIds: createdIds },
      actualCredits: createdIds.length * BID_APPENDIX_GENERATE_CREDITS,
    }
  }

  /** M8：整份暗标 Word + PDF 编译、Gotenberg 精确物理算页并上传 S3 落库审批单 */
  async handleProposalExport(
    ctx: TenantJobContext<BidProposalExportPayload>,
    helpers: TaskExecutionHelpers,
  ): Promise<TaskHandlerResult> {
    if (!this.chapterRepo || !this.approvalRepo || !this.wordRenderService)
      throw new Error('WordRenderService 未就绪')

    const { proposalId, approvalId } = ctx.payload
    const approval = await this.approvalRepo.findOne({ where: { id: approvalId, tenantId: ctx.tenantId } })
    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId: ctx.tenantId } })
    const project = proposal
      ? await this.projectRepo.findOne({ where: { id: proposal.projectId, tenantId: ctx.tenantId } })
      : null
    if (!approval || !proposal || !project)
      return { resultSummary: { approvalId, skipped: true } }

    await helpers.reportProgress(20, '正在汇总全部章节 Tiptap 正文与工程附表')
    const chapters = await this.chapterRepo.find({
      where: { tenantId: ctx.tenantId, proposalId: proposal.id },
      order: { numbering: 'ASC', sortOrder: 'ASC' },
    })
    const appendices = this.appendixRepo
      ? await this.appendixRepo.find({ where: { tenantId: ctx.tenantId, proposalId: proposal.id } })
      : []

    const sections = chapters.map(ch =>
      this.wordRenderService!.tiptapJsonToWordSection({
        level: Math.min(6, Math.max(1, ch.level)) as 1 | 2 | 3 | 4 | 5 | 6,
        title: `${ch.numbering ? `${ch.numbering} ` : ''}${ch.title}`,
        contentJson: ch.contentJson,
        fallbackHtml: ch.contentHtml,
      }),
    )

    const style = mergeBidStyleConfig(proposal.styleConfig)
    for (const app of appendices) {
      const cols = app.columnsSchema ?? []
      if (cols.length === 0)
        continue
      const appendixImages: { buffer: Buffer, caption?: string, width?: number, height?: number }[] = []
      if (app.appendixType === 'schedule' && this.imageGenService) {
        const rawChart = app.chartConfig as { tableData?: GanttBarItem[] } | null
        const ganttItems = Array.isArray(rawChart?.tableData) ? rawChart.tableData : []
        if (ganttItems.length > 0) {
          appendixImages.push({
            buffer: this.imageGenService.renderGanttPng(ganttItems, style.darkBidMode),
            caption: `附图：${app.title}（工程进度横道图）`,
            width: 520,
            height: 240,
          })
        }
      }
      sections.push({
        level: 2,
        title: app.title,
        tables: [
          {
            headers: cols.map(c => c.label),
            rows: (app.rowsData ?? []).map(r => cols.map(c => String(r[c.key] ?? ''))),
          },
        ],
        images: appendixImages.length > 0 ? appendixImages : undefined,
      })
    }

    await helpers.reportProgress(55, '正在编译暗标 Word (.docx) 并尝试 Gotenberg 精确算页')

    const wordInput = {
      title: proposal.name,
      subtitle: project.title,
      sections: sections.length > 0 ? sections : [{ level: 1 as const, title: proposal.name, paragraphs: ['（正文为空）'] }],
      style: {
        darkBidMode: style.darkBidMode,
        stripSpaces: style.stripSpaces,
        includeToc: style.includeToc,
        includePageNumber: style.includeFooterPageNo,
        headerText: style.includeHeader ? style.headerText : undefined,
        bodyFont: style.bodyFont,
        bodyFontSizePt: style.bodyFontSizePt,
        marginMm: style.marginMm,
      },
    }

    let docxBuffer: Buffer
    let pdfBuffer: Buffer | null = null
    let pageCount: number | null = null
    try {
      const rendered = await this.wordRenderService.renderDocxAndPdf(wordInput)
      docxBuffer = rendered.docxBuffer
      pdfBuffer = rendered.pdfBuffer
      pageCount = rendered.pageCount
    }
    catch (err) {
      this.logger.warn(`Gotenberg 转 PDF 不可用，降级为纯 DOCX 导出：${(err as Error).message}`)
      docxBuffer = await this.wordRenderService.renderDocx(wordInput)
      pageCount = Math.max(1, Math.ceil((proposal.totalWords || 500) / 500))
    }

    await helpers.reportProgress(82, '正在上传导出成果至多租户对象存储')
    const safeName = proposal.name.replace(/[\\/:*?"<>|]/g, '_')
    const savedDocx = await this.storageService.saveBuffer({
      tenantId: ctx.tenantId,
      category: 'export',
      originalName: `${safeName}.docx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docxBuffer,
      bizType: 'bid_export_approval',
      bizId: approval.id,
    })

    let savedPdfId: string | null = null
    if (pdfBuffer) {
      const savedPdf = await this.storageService.saveBuffer({
        tenantId: ctx.tenantId,
        category: 'export',
        originalName: `${safeName}.pdf`,
        mimeType: 'application/pdf',
        buffer: pdfBuffer,
        bizType: 'bid_export_approval',
        bizId: approval.id,
      })
      savedPdfId = savedPdf.id
    }

    approval.exportDocxFileId = savedDocx.id
    approval.exportPdfFileId = savedPdfId
    approval.physicalPageCount = pageCount
    await this.approvalRepo.save(approval)

    proposal.exportedAt = new Date()
    proposal.stage = 'exported'
    await this.proposalRepo.save(proposal)

    return {
      resultSummary: {
        approvalId: approval.id,
        exportDocxFileId: savedDocx.id,
        exportPdfFileId: savedPdfId,
        physicalPageCount: pageCount,
      },
      actualCredits: 0,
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
