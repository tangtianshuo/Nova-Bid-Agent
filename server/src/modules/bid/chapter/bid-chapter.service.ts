/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书目录与章节正文服务：量化目录树批量编排、环路检测、Tiptap 正文与版本快照、划词微调、方案统计与 contentHash 同步及单章 DOCX 导出
 */
import { Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { createHash, randomUUID } from 'node:crypto'
import { Not } from 'typeorm'
import type { Repository } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import { WordRenderService } from '../../infra/doc/word-render.service'
import { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import { KbImageEntity } from '../../kb/entities/kb-image.entity'
import { DataScopeService } from '../../system/data-scope.service'
import { BidInlineEditAgent } from '../agent/orchestrator/bid-inline-edit.agent'
import { countBidWords } from '../agent/prompts/bid-prompt-fragments'
import { ChapterIllustrationSkill } from '../agent/skills/chapter-illustration.skill'
import {
  BID_CHAPTER_GENERATE_CREDITS,
  BID_OUTLINE_GENERATE_CREDITS,
  BID_TASK_TYPES,
  BID_WORDS_PER_PAGE,
  mergeBidStyleConfig,
  type BidRagCitation,
} from '../bid.constants'
import { BidChapterVersionEntity } from '../entities/bid-chapter-version.entity'
import { BidChapterEntity } from '../entities/bid-chapter.entity'
import { BidExportApprovalEntity } from '../entities/bid-export-approval.entity'
import { BidProjectEntity } from '../entities/bid-project.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'
import { BidErrorCode } from '../error-codes'
import type {
  BidChapterBatchSaveDto,
  BidChapterDetailVo,
  BidChapterGenerateDto,
  BidChapterGeneratedImageVo,
  BidChapterGenerateImageDto,
  BidChapterSaveContentDto,
  BidChapterTreeNodeVo,
  BidChapterTreeResultVo,
  BidChapterVersionVo,
  BidInlineEditDto,
  BidOutlineGenerateDto,
  BidProposalGenerateAllDto,
} from './dto/bid-chapter.dto'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

@Injectable()
export class BidChapterService {
  constructor(
    @InjectRepository(BidChapterEntity)
    private readonly chapterRepo: Repository<BidChapterEntity>,
    @InjectRepository(BidChapterVersionEntity)
    private readonly versionRepo: Repository<BidChapterVersionEntity>,
    @InjectRepository(BidProposalEntity)
    private readonly proposalRepo: Repository<BidProposalEntity>,
    @InjectRepository(BidProjectEntity)
    private readonly projectRepo: Repository<BidProjectEntity>,
    private readonly taskService: TenantTaskService,
    private readonly wordRenderService: WordRenderService,
    private readonly inlineEditAgent: BidInlineEditAgent,
    @Optional()
    private readonly dataScopeService?: DataScopeService,
    @Optional()
    @InjectRepository(BidExportApprovalEntity)
    private readonly approvalRepo?: Repository<BidExportApprovalEntity>,
    @Optional()
    private readonly illustrationSkill?: ChapterIllustrationSkill,
    @Optional()
    private readonly storageService?: TenantStorageService,
    @Optional()
    @InjectRepository(KbImageEntity)
    private readonly kbImageRepo?: Repository<KbImageEntity>,
  ) {}

  /** Step 3：提交 AI 量化目录规划与细化任务 */
  async enqueueOutlineGenerate(
    proposalId: string,
    memberId: string,
    dto: BidOutlineGenerateDto,
  ): Promise<{ taskId: string }> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const proposal = await this.getAccessibleProposal(proposalId, tenantId)

    const strategy = dto.strategy ?? proposal.outlineStrategy ?? 'merged'
    const targetPages = dto.targetPages ?? proposal.targetPages ?? 100
    const estimatedCredits = tenantId === PLATFORM_TENANT_ID ? 0 : BID_OUTLINE_GENERATE_CREDITS

    const task = await this.taskService.submit({
      tenantId,
      operatorId: memberId,
      taskType: BID_TASK_TYPES.OUTLINE_GENERATE,
      bizType: 'bid_proposal',
      bizId: proposal.id,
      estimatedCredits,
      payload: {
        proposalId: proposal.id,
        strategy,
        targetPages,
        targetWords: targetPages * BID_WORDS_PER_PAGE,
      },
      payloadSummary: {
        proposalId: proposal.id,
        strategy,
        targetPages,
      },
    })

    return { taskId: task.id }
  }

  /** Step 3 / Step 4：查询方案完整多级目录树与汇总体量 */
  async getTree(proposalId: string): Promise<BidChapterTreeResultVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    await this.getAccessibleProposal(proposalId, tenantId)
    const rows = await this.chapterRepo.find({
      where: { tenantId, proposalId },
      order: { level: 'ASC', sortOrder: 'ASC', createTime: 'ASC' },
    })
    return this.buildTreeResult(proposalId, rows)
  }

  /**
   * Step 3：批量保存目录树（增删改、重排、自动重编序号、可选按比例重设总页数）：
   * 强制校验无环路 parentId（否则抛 CHAPTER_CYCLE_DETECTED）。
   */
  async batchSaveChapters(
    proposalId: string,
    dto: BidChapterBatchSaveDto,
  ): Promise<BidChapterTreeResultVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const proposal = await this.getAccessibleProposal(proposalId, tenantId)

    const existing = await this.chapterRepo.find({
      where: { tenantId, proposalId },
    })
    const existingById = new Map(existing.map(c => [c.id, c]))

    // 为客户端临时 ID 或缺失 ID 分配合法 UUID
    const idRemap = new Map<string, string>()
    const normalizedItems = dto.items.map((item, idx) => {
      const trimmedId = item.id?.trim()
      const rawKey = trimmedId && trimmedId.length > 0 ? trimmedId : `tmp-${idx}`
      const resolvedId = trimmedId && UUID_REGEX.test(trimmedId) ? trimmedId : randomUUID()
      idRemap.set(rawKey, resolvedId)
      const trimmedParent = item.parentId?.trim()
      return {
        rawKey,
        resolvedId,
        rawParentId: trimmedParent && trimmedParent.length > 0 ? trimmedParent : null,
        title: item.title.trim(),
        sortOrder: item.sortOrder ?? idx + 1,
        targetPages: Number(item.targetPages ?? 2),
        targetWords: item.targetWords,
        scoringPointRefs: item.scoringPointRefs ?? [],
      }
    })

    const resolvedItems = normalizedItems.map(item => ({
      ...item,
      parentId: item.rawParentId ? (idRemap.get(item.rawParentId) ?? (UUID_REGEX.test(item.rawParentId) ? item.rawParentId : null)) : null,
    }))

    // 环路检测（含自指与多节点环）
    const parentMap = new Map(resolvedItems.map(item => [item.resolvedId, item.parentId]))
    for (const item of resolvedItems) {
      const visited = new Set<string>([item.resolvedId])
      let curr = item.parentId
      while (curr) {
        if (visited.has(curr)) {
          throw businessError(BidErrorCode.CHAPTER_CYCLE_DETECTED.message, {
            code: BidErrorCode.CHAPTER_CYCLE_DETECTED,
          })
        }
        visited.add(curr)
        curr = parentMap.get(curr) ?? null
      }
    }

    // 若要求按比例重设全篇总页数，按一级章（根节点）总页数等比缩放
    if (dto.rescaleTotalPages && dto.rescaleTotalPages > 0) {
      const roots = resolvedItems.filter(i => !i.parentId || !parentMap.has(i.parentId))
      const currentRootSum = roots.reduce((acc, r) => acc + Math.max(0.5, r.targetPages), 0) || 1
      const factor = dto.rescaleTotalPages / currentRootSum
      for (const item of resolvedItems) {
        item.targetPages = Number(Math.max(0.5, item.targetPages * factor).toFixed(2))
        item.targetWords = Math.max(250, Math.round(item.targetPages * BID_WORDS_PER_PAGE))
      }
      // 修正一级章尾差
      if (roots.length > 0) {
        const scaledSum = roots.reduce((acc, r) => acc + r.targetPages, 0)
        const diff = Number((dto.rescaleTotalPages - scaledSum).toFixed(2))
        roots[0].targetPages = Number(Math.max(0.5, roots[0].targetPages + diff).toFixed(2))
        roots[0].targetWords = Math.max(250, Math.round(roots[0].targetPages * BID_WORDS_PER_PAGE))
      }
      proposal.targetPages = dto.rescaleTotalPages
      proposal.targetWords = dto.rescaleTotalPages * BID_WORDS_PER_PAGE
      await this.proposalRepo.save(proposal)
    }

    // 计算层级与自动编号（1 / 1.1 / 1.1.1）
    const childrenMap = new Map<string | null, typeof resolvedItems>()
    for (const item of resolvedItems) {
      const pKey = item.parentId && parentMap.has(item.parentId) ? item.parentId : null
      const bucket = childrenMap.get(pKey) ?? []
      bucket.push(item)
      childrenMap.set(pKey, bucket)
    }

    const toSave: BidChapterEntity[] = []
    const walk = (parentId: string | null, level: number, prefix: string): void => {
      const siblings = (childrenMap.get(parentId) ?? []).sort((a, b) => a.sortOrder - b.sortOrder)
      siblings.forEach((item, idx) => {
        const numbering = prefix ? `${prefix}.${idx + 1}` : String(idx + 1)
        const old = existingById.get(item.resolvedId)
        const targetWords = item.targetWords ?? Math.max(250, Math.round(item.targetPages * BID_WORDS_PER_PAGE))

        const entity = old
          ? Object.assign(old, {
              parentId,
              level: Math.min(6, level),
              sortOrder: idx + 1,
              numbering,
              title: item.title,
              targetPages: item.targetPages,
              targetWords,
              scoringPointRefs: item.scoringPointRefs,
            })
          : this.chapterRepo.create({
              id: item.resolvedId,
              tenantId,
              proposalId,
              parentId,
              level: Math.min(6, level),
              sortOrder: idx + 1,
              numbering,
              title: item.title,
              scoringPointRefs: item.scoringPointRefs,
              writingIdea: null,
              targetPages: item.targetPages,
              targetWords,
              actualWords: 0,
              contentHtml: null,
              contentJson: null,
              status: 'pending',
              currentVersion: 0,
              lastTaskId: null,
            })

        toSave.push(entity)
        walk(item.resolvedId, level + 1, numbering)
      })
    }
    walk(null, 1, '')

    // 软删已从目录中移除的旧节点
    const keptIds = new Set(toSave.map(c => c.id))
    const removed = existing.filter(c => !keptIds.has(c.id))
    if (removed.length > 0)
      await this.chapterRepo.softRemove(removed)

    if (toSave.length > 0)
      await this.chapterRepo.save(toSave)

    await this.recalculateProposalStats(proposalId, tenantId)
    return this.buildTreeResult(proposalId, toSave)
  }

  /** Step 4：单查章节正文详情（含最新版本的 RAG 溯源引用） */
  async getChapter(chapterId: string): Promise<BidChapterDetailVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const chapter = await this.getAccessibleChapter(chapterId, tenantId)
    const versions = await this.versionRepo.find({
      where: { tenantId, chapterId: chapter.id },
      order: { versionNo: 'DESC' },
    })
    return this.toDetailVo(chapter, versions[0]?.ragCitations ?? [])
  }

  /** Step 4：手工保存 Tiptap 正文并生成 manual_save 版本，同步刷新方案统计与 contentHash */
  async saveChapterContent(
    chapterId: string,
    dto: BidChapterSaveContentDto,
  ): Promise<BidChapterDetailVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const chapter = await this.getAccessibleChapter(chapterId, tenantId)

    if (dto.title !== undefined)
      chapter.title = dto.title.trim()
    if (dto.contentHtml !== undefined)
      chapter.contentHtml = dto.contentHtml
    if (dto.contentJson !== undefined)
      chapter.contentJson = dto.contentJson

    const wordCount = countBidWords(chapter.contentHtml ?? '')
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
        promptSnapshot: null,
      }),
    )

    await this.recalculateProposalStats(saved.proposalId, tenantId)
    return this.toDetailVo(saved, [])
  }

  /** Step 4：触发单章 AI 流式生成/重写任务 */
  async enqueueChapterGenerate(
    chapterId: string,
    memberId: string,
    dto: BidChapterGenerateDto,
  ): Promise<{ taskId: string }> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const chapter = await this.getAccessibleChapter(chapterId, tenantId)

    if (chapter.status === 'generating') {
      throw businessError(BidErrorCode.CHAPTER_GENERATING.message, {
        code: BidErrorCode.CHAPTER_GENERATING,
      })
    }

    const estimatedCredits = tenantId === PLATFORM_TENANT_ID ? 0 : BID_CHAPTER_GENERATE_CREDITS
    const task = await this.taskService.submit({
      tenantId,
      operatorId: memberId,
      taskType: BID_TASK_TYPES.CHAPTER_GENERATE,
      bizType: 'bid_chapter',
      bizId: chapter.id,
      estimatedCredits,
      payload: {
        proposalId: chapter.proposalId,
        chapterId: chapter.id,
        customInstruction: dto.customInstruction?.trim() ? dto.customInstruction.trim() : undefined,
        rewrite: dto.rewrite ?? true,
      },
      payloadSummary: {
        proposalId: chapter.proposalId,
        chapterId: chapter.id,
        title: chapter.title,
      },
    })

    chapter.status = 'generating'
    chapter.lastTaskId = task.id
    await this.chapterRepo.save(chapter)
    return { taskId: task.id }
  }

  /** Step 4：触发全篇一键生成（预冻结全部待写章节积分，Worker 逐章分步核销） */
  async enqueueGenerateAll(
    proposalId: string,
    memberId: string,
    dto: BidProposalGenerateAllDto,
  ): Promise<{ taskId: string, chapterCount: number }> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const proposal = await this.getAccessibleProposal(proposalId, tenantId)

    const allChapters = await this.chapterRepo.find({
      where: { tenantId, proposalId: proposal.id },
      order: { level: 'ASC', sortOrder: 'ASC' },
    })
    const parentIds = new Set(allChapters.map(c => c.parentId).filter(Boolean))
    const leafChapters = allChapters.filter(c => !parentIds.has(c.id))
    const onlyPending = dto.onlyPending ?? true
    const targets = onlyPending
      ? leafChapters.filter(c => c.status === 'pending')
      : leafChapters

    if (targets.length === 0) {
      throw businessError(BidErrorCode.PROPOSAL_HAS_NO_CHAPTERS.message, {
        code: BidErrorCode.PROPOSAL_HAS_NO_CHAPTERS,
      })
    }

    const estimatedCredits = tenantId === PLATFORM_TENANT_ID
      ? 0
      : targets.length * BID_CHAPTER_GENERATE_CREDITS

    const task = await this.taskService.submit({
      tenantId,
      operatorId: memberId,
      taskType: BID_TASK_TYPES.PROPOSAL_GENERATE_ALL,
      bizType: 'bid_proposal',
      bizId: proposal.id,
      estimatedCredits,
      payload: {
        proposalId: proposal.id,
        onlyPending,
      },
      payloadSummary: {
        proposalId: proposal.id,
        chapterCount: targets.length,
      },
    })

    return { taskId: task.id, chapterCount: targets.length }
  }

  /** Step 4：Tiptap 划词微调（改写/扩写 150%/缩写 50%/转表格/流程图） */
  async inlineEdit(
    chapterId: string,
    dto: BidInlineEditDto,
  ): Promise<{ resultText: string, wordCount: number }> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const chapter = await this.getAccessibleChapter(chapterId, tenantId)
    const proposal = await this.getAccessibleProposal(chapter.proposalId, tenantId)

    return this.inlineEditAgent.editSelection(
      {
        tenantId,
        projectId: proposal.projectId,
        proposalId: proposal.id,
      },
      {
        action: dto.action,
        selectedText: dto.selectedText,
        customRequirement: dto.customRequirement,
      },
    )
  }

  /** 生成当前章节工程配图并沉淀至租户企业图库 */
  async generateChapterImage(
    chapterId: string,
    dto: BidChapterGenerateImageDto,
  ): Promise<BidChapterGeneratedImageVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const chapter = await this.getAccessibleChapter(chapterId, tenantId)
    const proposal = await this.getAccessibleProposal(chapter.proposalId, tenantId)
    const project = await this.projectRepo.findOne({ where: { id: proposal.projectId, tenantId } })
    const style = mergeBidStyleConfig(proposal.styleConfig)

    if (!this.illustrationSkill || !this.storageService)
      throw businessError('AI 配图服务或对象存储未就绪')

    const generated = await this.illustrationSkill.execute(
      {
        tenantId,
        projectId: proposal.projectId,
        proposalId: proposal.id,
      },
      {
        projectTitle: project?.title ?? proposal.name,
        chapterTitle: chapter.title,
        scene: dto.scene,
        customPrompt: dto.customPrompt,
        darkBidMode: style.darkBidMode,
      },
    )

    const safeTitle = generated.caption.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80)
    const savedAsset = await this.storageService.saveBuffer({
      tenantId,
      category: 'kb_img',
      originalName: `${safeTitle}.png`,
      mimeType: generated.mimeType,
      buffer: generated.buffer,
      bizType: 'bid_chapter_image',
      bizId: chapter.id,
    })

    let imageId: string | null = null
    if (this.kbImageRepo) {
      const savedImg = await this.kbImageRepo.save(
        this.kbImageRepo.create({
          tenantId,
          categoryId: null,
          fileAssetId: savedAsset.id,
          sourceDocId: null,
          title: generated.caption.slice(0, 180),
          caption: generated.revisedPrompt.slice(0, 1000),
          tags: ['ai_generated', dto.scene],
          width: 640,
          height: 360,
          parseStatus: 'ready',
        }),
      )
      imageId = savedImg.id
    }

    const presigned = await this.storageService.presignDownload(savedAsset.id, tenantId)

    return {
      imageId,
      fileId: savedAsset.id,
      url: presigned.downloadUrl,
      caption: generated.caption,
      revisedPrompt: generated.revisedPrompt,
      model: generated.model,
      isMock: generated.isMock,
    }
  }

  /** 查询章节历史版本列表 */
  async listVersions(chapterId: string): Promise<BidChapterVersionVo[]> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    await this.getAccessibleChapter(chapterId, tenantId)
    const rows = await this.versionRepo.find({
      where: { tenantId, chapterId },
      order: { versionNo: 'DESC' },
    })
    return rows.map(v => ({
      id: v.id,
      chapterId: v.chapterId,
      versionNo: v.versionNo,
      source: v.source,
      contentHtml: v.contentHtml,
      wordCount: v.wordCount,
      ragCitations: v.ragCitations ?? [],
      createTime: v.createTime,
    }))
  }

  /** 恢复指定历史版本正文并生成新的 restore 版本快照 */
  async restoreVersion(chapterId: string, versionId: string): Promise<BidChapterDetailVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const chapter = await this.getAccessibleChapter(chapterId, tenantId)
    const version = await this.versionRepo.findOne({
      where: { id: versionId, chapterId: chapter.id, tenantId },
    })
    if (!version) {
      throw businessError(BidErrorCode.CHAPTER_VERSION_NOT_EXISTS.message, {
        code: BidErrorCode.CHAPTER_VERSION_NOT_EXISTS,
      })
    }

    chapter.contentHtml = version.contentHtml
    chapter.contentJson = version.contentJson
    chapter.actualWords = version.wordCount
    chapter.status = version.wordCount > 0 ? 'edited' : 'pending'
    chapter.currentVersion = (chapter.currentVersion ?? 0) + 1
    const saved = await this.chapterRepo.save(chapter)

    await this.versionRepo.save(
      this.versionRepo.create({
        tenantId,
        chapterId: saved.id,
        proposalId: saved.proposalId,
        versionNo: saved.currentVersion,
        source: 'restore',
        contentHtml: saved.contentHtml,
        contentJson: saved.contentJson,
        wordCount: saved.actualWords,
        ragCitations: version.ragCitations ?? [],
        promptSnapshot: { restoredFromVersionId: version.id, restoredFromVersionNo: version.versionNo },
      }),
    )

    await this.recalculateProposalStats(saved.proposalId, tenantId)
    return this.toDetailVo(saved, version.ragCitations ?? [])
  }

  /** 单章导出为标准 Word（.docx），套用方案暗标/排版样式 */
  async exportChapterDocx(chapterId: string): Promise<{ filename: string, buffer: Buffer }> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const chapter = await this.getAccessibleChapter(chapterId, tenantId)
    const proposal = await this.getAccessibleProposal(chapter.proposalId, tenantId)
    const project = await this.projectRepo.findOne({
      where: { id: proposal.projectId, tenantId },
    })
    const style = mergeBidStyleConfig(proposal.styleConfig)

    const plainParagraphs = (chapter.contentHtml ?? '')
      .replace(/<\/(p|h[1-6]|li|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean)

    const buffer = await this.wordRenderService.renderDocx({
      title: `${chapter.numbering ? `${chapter.numbering} ` : ''}${chapter.title}`,
      subtitle: project?.title,
      style: {
        darkBidMode: style.darkBidMode,
        stripSpaces: style.stripSpaces,
        includeToc: false,
        includePageNumber: style.includeFooterPageNo,
        headerText: style.includeHeader ? style.headerText : undefined,
        bodyFont: style.bodyFont,
        bodyFontSizePt: style.bodyFontSizePt,
        marginMm: style.marginMm,
      },
      sections: [
        {
          level: Math.min(6, Math.max(1, chapter.level)) as 1 | 2 | 3 | 4 | 5 | 6,
          title: `${chapter.numbering ? `${chapter.numbering} ` : ''}${chapter.title}`,
          paragraphs: plainParagraphs.length > 0 ? plainParagraphs : ['（本章节尚未编写正文内容）'],
        },
      ],
    })

    const safeTitle = chapter.title.replace(/[\\/:*?"<>|]/g, '_')
    return {
      filename: `${chapter.numbering || 'chapter'}-${safeTitle}.docx`,
      buffer,
    }
  }

  /** 重算方案累计字数、编制完成度与内容 SHA-256 哈希（供 M8 导出审批变更失效校验） */
  async recalculateProposalStats(proposalId: string, tenantId: string): Promise<void> {
    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId } })
    if (!proposal)
      return

    const chapters = await this.chapterRepo.find({
      where: { tenantId, proposalId },
      order: { numbering: 'ASC', sortOrder: 'ASC' },
    })

    const parentIds = new Set(chapters.map(c => c.parentId).filter(Boolean))
    const leaves = chapters.filter(c => !parentIds.has(c.id))
    const totalWords = chapters.reduce((acc, c) => acc + (Number(c.actualWords) || 0), 0)
    const doneLeaves = leaves.filter(c => c.status === 'generated' || c.status === 'edited').length
    const progressPercent = leaves.length > 0 ? Math.round((doneLeaves / leaves.length) * 100) : 0

    const hashSource = chapters
      .map(c => `${c.id}:${c.numbering}:${c.title}:${c.currentVersion}:${c.actualWords}`)
      .join('|')
    const contentHash = createHash('sha256').update(hashSource).digest('hex')

    proposal.totalWords = totalWords
    proposal.progressPercent = progressPercent
    proposal.contentHash = contentHash
    await this.proposalRepo.save(proposal)

    // 核心风控联动（M8）：正文变更导致 contentHash 变化时，旧 approved 导出审批单自动流转为 expired（已失效）
    if (this.approvalRepo && typeof this.approvalRepo.update === 'function') {
      await this.approvalRepo.update(
        {
          tenantId,
          proposalId,
          status: 'approved',
          contentHash: Not(contentHash),
        },
        { status: 'expired' },
      )
    }
  }

  private async getAccessibleProposal(proposalId: string, tenantId: string): Promise<BidProposalEntity> {
    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId } })
    if (!proposal) {
      throw businessError(BidErrorCode.PROPOSAL_NOT_EXISTS.message, {
        code: BidErrorCode.PROPOSAL_NOT_EXISTS,
      })
    }
    if (this.dataScopeService && requestContext.userId) {
      const resolved = await this.dataScopeService.resolveScope(requestContext.userId, tenantId)
      if (!this.dataScopeService.matchesRecord(resolved, { deptId: proposal.deptId, creator: proposal.creator })) {
        throw businessError(BidErrorCode.PROPOSAL_NOT_EXISTS.message, {
          code: BidErrorCode.PROPOSAL_NOT_EXISTS,
        })
      }
    }
    return proposal
  }

  private async getAccessibleChapter(chapterId: string, tenantId: string): Promise<BidChapterEntity> {
    const chapter = await this.chapterRepo.findOne({ where: { id: chapterId, tenantId } })
    if (!chapter) {
      throw businessError(BidErrorCode.CHAPTER_NOT_EXISTS.message, {
        code: BidErrorCode.CHAPTER_NOT_EXISTS,
      })
    }
    await this.getAccessibleProposal(chapter.proposalId, tenantId)
    return chapter
  }

  private buildTreeResult(proposalId: string, rows: BidChapterEntity[]): BidChapterTreeResultVo {
    const nodeMap = new Map<string, BidChapterTreeNodeVo>()
    for (const row of rows) {
      nodeMap.set(row.id, {
        id: row.id,
        proposalId: row.proposalId,
        parentId: row.parentId,
        level: row.level,
        sortOrder: row.sortOrder,
        numbering: row.numbering,
        title: row.title,
        scoringPointRefs: row.scoringPointRefs ?? [],
        writingIdea: row.writingIdea ?? null,
        targetPages: Number(row.targetPages),
        targetWords: row.targetWords,
        actualWords: row.actualWords,
        status: row.status,
        currentVersion: row.currentVersion,
        lastTaskId: row.lastTaskId ?? null,
        children: [],
      })
    }

    const roots: BidChapterTreeNodeVo[] = []
    for (const node of nodeMap.values()) {
      if (node.parentId && nodeMap.has(node.parentId))
        nodeMap.get(node.parentId)!.children.push(node)
      else
        roots.push(node)
    }

    const sortRec = (list: BidChapterTreeNodeVo[]): void => {
      list.sort((a, b) => a.sortOrder - b.sortOrder)
      list.forEach(item => sortRec(item.children))
    }
    sortRec(roots)

    const totalTargetPages = Number(
      roots.reduce((acc, r) => acc + r.targetPages, 0).toFixed(2),
    )
    const totalTargetWords = roots.reduce((acc, r) => acc + r.targetWords, 0)
    const totalActualWords = rows.reduce((acc, r) => acc + (Number(r.actualWords) || 0), 0)
    const generatedChapters = rows.filter(r => r.status === 'generated' || r.status === 'edited').length

    return {
      proposalId,
      totalChapters: rows.length,
      generatedChapters,
      totalTargetPages,
      totalTargetWords,
      totalActualWords,
      chapters: roots,
    }
  }

  private toDetailVo(chapter: BidChapterEntity, latestRagCitations: BidRagCitation[]): BidChapterDetailVo {
    return {
      id: chapter.id,
      proposalId: chapter.proposalId,
      parentId: chapter.parentId,
      level: chapter.level,
      sortOrder: chapter.sortOrder,
      numbering: chapter.numbering,
      title: chapter.title,
      scoringPointRefs: chapter.scoringPointRefs ?? [],
      writingIdea: chapter.writingIdea ?? null,
      targetPages: Number(chapter.targetPages),
      targetWords: chapter.targetWords,
      actualWords: chapter.actualWords,
      contentHtml: chapter.contentHtml ?? null,
      contentJson: chapter.contentJson ?? null,
      status: chapter.status,
      currentVersion: chapter.currentVersion,
      lastTaskId: chapter.lastTaskId ?? null,
      latestRagCitations,
      updateTime: chapter.updateTime,
    }
  }
}
