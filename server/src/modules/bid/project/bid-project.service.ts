/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目服务：多租户隔离与 DataScope、多方案聚合、招标附件校验与异步解析入队、人工校对与原文预览、积分预扣/退还
 */
import { Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { randomUUID } from 'node:crypto'
import { In, Like, Not } from 'typeorm'
import type { FindOptionsWhere, Repository } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import { DataScopeType } from '../../../common/data-scope/data-scope.constants'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { FileAssetEntity } from '../../infra/entities/file-asset.entity'
import { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import { DataScopeService } from '../../system/data-scope.service'
import { CreditService } from '../../tenant/credit/credit.service'
import { EntitlementService } from '../../tenant/entitlement/entitlement.service'
import {
  BID_TASK_TYPES,
  BID_TENDER_PARSE_ESTIMATED_CREDITS,
} from '../bid.constants'
import { BidProjectEntity } from '../entities/bid-project.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'
import { BidErrorCode } from '../error-codes'
import type {
  BidExportVo,
  BidGenerateResultVo,
  BidProjectCreateDto,
  BidProjectGenerateDto,
  BidProjectPageDto,
  BidProjectParseTenderDto,
  BidProjectRequirementsDto,
  BidProjectUpdateDto,
  BidProjectVo,
  BidProposalSummaryVo,
  BidTenderParseEnqueueVo,
  BidTenderPreviewFileVo,
  BidTenderPreviewVo,
} from './dto/bid-project.dto'

/** 每次 AI 生成标书大纲消耗的租户共享积分 */
export const BID_OUTLINE_CREDIT_COST = 10

@Injectable()
export class BidProjectService {
  constructor(
    @InjectRepository(BidProjectEntity)
    private readonly projectRepository: Repository<BidProjectEntity>,
    private readonly creditService: CreditService,
    private readonly entitlementService: EntitlementService,
    @Optional()
    private readonly dataScopeService?: DataScopeService,
    @Optional()
    @InjectRepository(BidProposalEntity)
    private readonly proposalRepository?: Repository<BidProposalEntity>,
    @Optional()
    @InjectRepository(FileAssetEntity)
    private readonly fileAssetRepository?: Repository<FileAssetEntity>,
    @Optional()
    private readonly storageService?: TenantStorageService,
    @Optional()
    private readonly taskService?: TenantTaskService,
  ) {}

  /** 分页查询（严格按当前生效租户隔离，叠加 DataScope，并聚合返回每个项目下属方案列表） */
  async getPage(dto: BidProjectPageDto): Promise<PageResult<BidProjectVo>> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const resolvedScope = this.dataScopeService && requestContext.userId
      ? await this.dataScopeService.resolveScope(requestContext.userId, tenantId)
      : null

    let list: BidProjectEntity[]
    let total: number

    if (resolvedScope && resolvedScope.scope !== DataScopeType.ALL && typeof this.projectRepository.createQueryBuilder === 'function') {
      const qb = this.projectRepository
        .createQueryBuilder('p')
        .where('p.tenant_id = :tenantId', { tenantId })
      if (dto.title !== undefined && dto.title !== '')
        qb.andWhere('p.title LIKE :title', { title: `%${dto.title}%` })
      if (dto.projectCode !== undefined && dto.projectCode !== '')
        qb.andWhere('p.project_code LIKE :projectCode', { projectCode: `%${dto.projectCode}%` })
      if (dto.status !== undefined)
        qb.andWhere('p.status = :status', { status: dto.status })
      if (dto.projectType !== undefined)
        qb.andWhere('p.project_type = :projectType', { projectType: dto.projectType })

      this.dataScopeService!.applyToQueryBuilder(qb, 'p', resolvedScope)
      ;[list, total] = await qb
        .orderBy('p.create_time', 'DESC')
        .skip((dto.pageNo - 1) * dto.pageSize)
        .take(dto.pageSize)
        .getManyAndCount()
    }
    else {
      const where: FindOptionsWhere<BidProjectEntity> = { tenantId }
      if (dto.title !== undefined && dto.title !== '')
        where.title = Like(`%${dto.title}%`)
      if (dto.projectCode !== undefined && dto.projectCode !== '')
        where.projectCode = Like(`%${dto.projectCode}%`)
      if (dto.status !== undefined)
        where.status = dto.status
      if (dto.projectType !== undefined)
        where.projectType = dto.projectType

      ;[list, total] = await this.projectRepository.findAndCount({
        where,
        skip: (dto.pageNo - 1) * dto.pageSize,
        take: dto.pageSize,
        order: { createTime: 'DESC' },
      })
    }

    const proposalMap = await this.loadProposalsByProjectIds(
      tenantId,
      list.map(item => item.id),
    )

    return {
      list: list.map(item => this.toVo(item, proposalMap.get(item.id) ?? [])),
      total,
    }
  }

  /** 单查标书项目（跨租户或越 DataScope 返回 PROJECT_NOT_EXISTS） */
  async get(id: string): Promise<BidProjectVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getExistsProject(id, tenantId)
    const proposalMap = await this.loadProposalsByProjectIds(tenantId, [project.id])
    return this.toVo(project, proposalMap.get(project.id) ?? [])
  }

  /** 新建标书项目（租户内编号查重，附件租户归属校验，自动回填创建人主部门） */
  async create(dto: BidProjectCreateDto): Promise<string> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    await this.validateCodeAvailable(dto.projectCode, tenantId)
    await this.assertOwnedFileIds(
      [...(dto.tenderFileIds ?? []), ...(dto.boqFileIds ?? []), ...(dto.drawingFileIds ?? [])],
      tenantId,
    )
    const deptId = this.dataScopeService && requestContext.userId
      ? await this.dataScopeService.getUserDeptId(requestContext.userId, tenantId)
      : null
    const saved = await this.projectRepository.save(
      this.projectRepository.create({
        tenantId,
        deptId,
        projectCode: dto.projectCode.trim(),
        title: dto.title.trim(),
        customerName: dto.customerName.trim(),
        budget: dto.budget,
        status: 'draft',
        outlineContent: null,
        aiRunCount: 0,
        projectType: dto.projectType ?? 'engineering',
        bidOpeningAt: dto.bidOpeningAt ? new Date(dto.bidOpeningAt) : null,
        tenderFileIds: dto.tenderFileIds ?? [],
        boqFileIds: dto.boqFileIds ?? [],
        drawingFileIds: dto.drawingFileIds ?? [],
        parsedTenderMarkdown: null,
        tenderRequirements: null,
        bidComposition: null,
        scoringCriteria: [],
        boqSummary: null,
        drawingSummary: null,
        parseStatus: 'none',
        parseTaskId: null,
        parseErrorMessage: null,
      }),
    )
    return saved.id
  }

  /** 更新标书项目（仅限本租户，编号查重排除自身，可选更新附件与项目类型/开标时间） */
  async update(dto: BidProjectUpdateDto): Promise<void> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getExistsProject(dto.id, tenantId)
    await this.validateCodeAvailable(dto.projectCode.trim(), tenantId, project.id)
    await this.assertOwnedFileIds(
      [...(dto.tenderFileIds ?? []), ...(dto.boqFileIds ?? []), ...(dto.drawingFileIds ?? [])],
      tenantId,
    )
    project.projectCode = dto.projectCode.trim()
    project.title = dto.title.trim()
    project.customerName = dto.customerName.trim()
    project.budget = dto.budget
    if (dto.projectType !== undefined)
      project.projectType = dto.projectType
    if (dto.bidOpeningAt !== undefined)
      project.bidOpeningAt = dto.bidOpeningAt ? new Date(dto.bidOpeningAt) : null
    if (dto.tenderFileIds !== undefined)
      project.tenderFileIds = dto.tenderFileIds
    if (dto.boqFileIds !== undefined)
      project.boqFileIds = dto.boqFileIds
    if (dto.drawingFileIds !== undefined)
      project.drawingFileIds = dto.drawingFileIds
    await this.projectRepository.save(project)
  }

  /** 软删标书项目（严格限定本租户） */
  async remove(id: string): Promise<void> {
    const project = await this.getExistsProject(id, requestContext.getTenantIdOrPlatform())
    await this.projectRepository.softRemove(project)
  }

  /**
   * 触发招标文件/清单/图纸 AI 异步解析（M6 核心入口）：
   * 1. 校验至少绑定 1 份文件，且当前未在解析中；
   * 2. 提交 bid.tender.parse 任务（非平台租户预冻结积分，失败自动退还）；
   * 3. 更新 parseStatus = 'parsing' 并记录 parseTaskId。
   */
  async parseTender(
    id: string,
    memberId: string,
    dto: BidProjectParseTenderDto,
  ): Promise<BidTenderParseEnqueueVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getExistsProject(id, tenantId)

    const allFiles = [
      ...(project.tenderFileIds ?? []),
      ...(project.boqFileIds ?? []),
      ...(project.drawingFileIds ?? []),
    ]
    if (allFiles.length === 0) {
      throw businessError(BidErrorCode.TENDER_FILES_REQUIRED.message, {
        code: BidErrorCode.TENDER_FILES_REQUIRED,
      })
    }
    if (project.parseStatus === 'parsing') {
      throw businessError(BidErrorCode.TENDER_PARSE_IN_PROGRESS.message, {
        code: BidErrorCode.TENDER_PARSE_IN_PROGRESS,
      })
    }
    if (!this.taskService) {
      throw businessError('异步任务中心未就绪，无法提交招标解析任务')
    }

    const estimatedCredits = tenantId === PLATFORM_TENANT_ID ? 0 : BID_TENDER_PARSE_ESTIMATED_CREDITS
    const task = await this.taskService.submit({
      tenantId,
      operatorId: memberId,
      taskType: BID_TASK_TYPES.TENDER_PARSE,
      bizType: 'bid_project',
      bizId: project.id,
      estimatedCredits,
      payload: {
        projectId: project.id,
        proposalId: dto.proposalId,
        extractDarkBidStyle: dto.extractDarkBidStyle ?? false,
      },
      payloadSummary: {
        projectId: project.id,
        title: project.title,
        fileCount: allFiles.length,
        extractDarkBidStyle: dto.extractDarkBidStyle ?? false,
      },
    })

    project.parseStatus = 'parsing'
    project.parseTaskId = task.id
    project.parseErrorMessage = null
    await this.projectRepository.save(project)

    return {
      taskId: task.id,
      parseStatus: 'parsing',
    }
  }

  /** Step 2 人工校对保存招标要求、组成目录、结构化评分标准及清单/图纸摘要 */
  async updateRequirements(id: string, dto: BidProjectRequirementsDto): Promise<BidProjectVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getExistsProject(id, tenantId)

    if (dto.title !== undefined)
      project.title = dto.title.trim()
    if (dto.bidOpeningAt !== undefined)
      project.bidOpeningAt = dto.bidOpeningAt ? new Date(dto.bidOpeningAt) : null
    if (dto.tenderRequirements !== undefined)
      project.tenderRequirements = dto.tenderRequirements
    if (dto.bidComposition !== undefined)
      project.bidComposition = dto.bidComposition
    if (dto.scoringCriteria !== undefined)
      project.scoringCriteria = dto.scoringCriteria
    if (dto.boqSummary !== undefined)
      project.boqSummary = dto.boqSummary
    if (dto.drawingSummary !== undefined)
      project.drawingSummary = dto.drawingSummary

    const saved = await this.projectRepository.save(project)
    return this.toVo(saved)
  }

  /** Step 2 左栏原文对照：批量签发已绑定文件预签名预览 URL 并返回解析 Markdown 原文 */
  async getTenderPreview(id: string): Promise<BidTenderPreviewVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getExistsProject(id, tenantId)

    const slots: { slot: 'tender' | 'boq' | 'drawing', fileId: string }[] = [
      ...(project.tenderFileIds ?? []).map(fileId => ({ slot: 'tender' as const, fileId })),
      ...(project.boqFileIds ?? []).map(fileId => ({ slot: 'boq' as const, fileId })),
      ...(project.drawingFileIds ?? []).map(fileId => ({ slot: 'drawing' as const, fileId })),
    ]

    const files: BidTenderPreviewFileVo[] = []
    if (this.storageService) {
      for (const item of slots) {
        try {
          const dl = await this.storageService.presignDownload(item.fileId, tenantId)
          files.push({
            fileId: dl.fileId,
            slot: item.slot,
            originalName: dl.originalName,
            mimeType: dl.mimeType,
            sizeBytes: dl.sizeBytes,
            downloadUrl: dl.downloadUrl,
            expiresIn: dl.expiresIn,
          })
        }
        catch {
          // 单个文件已删除或不可用时容错跳过，保留其余文件与 Markdown 对照能力
        }
      }
    }

    return {
      projectId: project.id,
      parseStatus: project.parseStatus ?? 'none',
      parsedTenderMarkdown: project.parsedTenderMarkdown ?? null,
      files,
    }
  }

  /**
   * AI 生成标书大纲（保留一期验证能力：预扣共享积分 + 异常失败原路退还）
   */
  async generateOutline(
    id: string,
    memberId: string,
    dto: BidProjectGenerateDto,
  ): Promise<BidGenerateResultVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getExistsProject(id, tenantId)
    const taskId = randomUUID()
    const consumeKey = `bid_outline:${project.id}:${taskId}`
    const shouldCharge = tenantId !== PLATFORM_TENANT_ID

    let remainingBalance: number | null = null
    if (shouldCharge) {
      const deducted = await this.creditService.consume({
        tenantId,
        memberId,
        amount: BID_OUTLINE_CREDIT_COST,
        bizType: 'bid_outline_generate',
        bizId: project.id,
        idempotencyKey: consumeKey,
        remark: `AI 生成标书大纲：${project.projectCode} ${project.title}`,
      })
      remainingBalance = deducted.totalBalance
    }

    try {
      if (dto.simulateFail)
        throw new Error('模拟大模型调用超时')

      project.outlineContent = this.buildMockOutline(project)
      project.status = 'completed'
      project.aiRunCount += 1
      const saved = await this.projectRepository.save(project)

      return {
        project: this.toVo(saved),
        creditsCharged: shouldCharge ? BID_OUTLINE_CREDIT_COST : 0,
        remainingBalance,
      }
    }
    catch {
      if (shouldCharge) {
        await this.creditService.refund({
          tenantId,
          memberId,
          origConsumeIdempotencyKey: consumeKey,
          refundIdempotencyKey: `refund:${consumeKey}`,
          remark: `标书大纲生成失败原路退还：${project.projectCode}`,
        })
      }
      project.status = 'failed'
      await this.projectRepository.save(project)
      throw businessError(BidErrorCode.AI_GENERATE_FAILED.message, {
        code: BidErrorCode.AI_GENERATE_FAILED,
      })
    }
  }

  /** 导出标书大纲（验证套餐功能开关 featureExport） */
  async exportMarkdown(id: string): Promise<BidExportVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const enabled = await this.entitlementService.hasFeature(tenantId, 'featureExport')
    if (!enabled)
      throw businessError(BidErrorCode.FEATURE_EXPORT_DISABLED.message, {
        code: BidErrorCode.FEATURE_EXPORT_DISABLED,
      })

    const project = await this.getExistsProject(id, tenantId)
    const content = project.outlineContent ?? this.buildMockOutline(project)
    return {
      filename: `${project.projectCode}-${project.title}.md`,
      content,
    }
  }

  /** 校验所有传入 fileAssetId 属于当前租户且状态为 ready */
  private async assertOwnedFileIds(fileIds: string[], tenantId: string): Promise<void> {
    const uniqueIds = Array.from(new Set(fileIds.filter(Boolean)))
    if (uniqueIds.length === 0 || !this.fileAssetRepository)
      return

    const owned = await this.fileAssetRepository.find({
      where: {
        id: In(uniqueIds),
        tenantId,
        status: 'ready',
      },
    })
    if (owned.length !== uniqueIds.length) {
      throw businessError(BidErrorCode.PROPOSAL_FILE_ASSET_FORBIDDEN.message, {
        code: BidErrorCode.PROPOSAL_FILE_ASSET_FORBIDDEN,
      })
    }
  }

  /** 批量加载项目下属方案摘要（按首创优先 + 更新时间倒序） */
  private async loadProposalsByProjectIds(
    tenantId: string,
    projectIds: string[],
  ): Promise<Map<string, BidProposalSummaryVo[]>> {
    const map = new Map<string, BidProposalSummaryVo[]>()
    if (!this.proposalRepository || projectIds.length === 0)
      return map

    const rows = await this.proposalRepository.find({
      where: { tenantId, projectId: In(projectIds) },
      order: { isPrimary: 'DESC', updateTime: 'DESC' },
    })
    for (const row of rows) {
      const list = map.get(row.projectId) ?? []
      list.push({
        id: row.id,
        projectId: row.projectId,
        name: row.name,
        isPrimary: row.isPrimary,
        targetPages: row.targetPages,
        targetWords: row.targetWords,
        stage: row.stage,
        progressPercent: row.progressPercent,
        totalWords: row.totalWords,
        updateTime: row.updateTime,
      })
      map.set(row.projectId, list)
    }
    return map
  }

  /** 租户内编号查重（排除自身） */
  private async validateCodeAvailable(projectCode: string, tenantId: string, excludeId?: string): Promise<void> {
    const duplicated = await this.projectRepository.findOne({
      where: excludeId
        ? { projectCode, tenantId, id: Not(excludeId) }
        : { projectCode, tenantId },
    })
    if (duplicated)
      throw businessError(BidErrorCode.PROJECT_CODE_DUPLICATE.message, {
        code: BidErrorCode.PROJECT_CODE_DUPLICATE,
      })
  }

  /** 按主键与当前租户查标书项目：不存在、跨租户或超出租户内 DataScope 均统一抛 PROJECT_NOT_EXISTS */
  private async getExistsProject(id: string, tenantId: string): Promise<BidProjectEntity> {
    const project = await this.projectRepository.findOne({ where: { id, tenantId } })
    if (!project)
      throw businessError(BidErrorCode.PROJECT_NOT_EXISTS.message, {
        code: BidErrorCode.PROJECT_NOT_EXISTS,
      })
    if (this.dataScopeService && requestContext.userId) {
      const resolved = await this.dataScopeService.resolveScope(requestContext.userId, tenantId)
      if (!this.dataScopeService.matchesRecord(resolved, { deptId: project.deptId, creator: project.creator })) {
        throw businessError(BidErrorCode.PROJECT_NOT_EXISTS.message, {
          code: BidErrorCode.PROJECT_NOT_EXISTS,
        })
      }
    }
    return project
  }

  private buildMockOutline(project: BidProjectEntity): string {
    return [
      `# ${project.title} — 投标技术方案大纲`,
      '',
      `- **项目编号**：${project.projectCode}`,
      `- **招标单位**：${project.customerName}`,
      `- **预算规模**：${Number(project.budget).toFixed(2)} 万元`,
      `- **所属租户**：${project.tenantId}`,
      '',
      '## 一、项目理解与需求响应',
      '1. 招标核心目标与关键痛点拆解',
      '2. 评分标准逐条应答矩阵',
      '',
      '## 二、总体技术架构与实施方案',
      '1. 架构设计与高可用保障',
      '2. 数据安全与合规交付路径',
      '',
      '## 三、项目里程碑与售后服务承诺',
      '1. 实施进度计划与团队配置',
      '2. 培训、运维与 SLA 响应承诺',
    ].join('\n')
  }

  toVo(project: BidProjectEntity, proposals?: BidProposalSummaryVo[]): BidProjectVo {
    return {
      id: project.id,
      tenantId: project.tenantId,
      projectCode: project.projectCode,
      title: project.title,
      customerName: project.customerName,
      budget: Number(project.budget),
      status: project.status,
      outlineContent: project.outlineContent,
      aiRunCount: project.aiRunCount,
      projectType: project.projectType ?? 'engineering',
      bidOpeningAt: project.bidOpeningAt ?? null,
      tenderFileIds: project.tenderFileIds ?? [],
      boqFileIds: project.boqFileIds ?? [],
      drawingFileIds: project.drawingFileIds ?? [],
      parsedTenderMarkdown: project.parsedTenderMarkdown ?? null,
      tenderRequirements: project.tenderRequirements ?? null,
      bidComposition: project.bidComposition ?? null,
      scoringCriteria: project.scoringCriteria ?? [],
      boqSummary: project.boqSummary ?? null,
      drawingSummary: project.drawingSummary ?? null,
      parseStatus: project.parseStatus ?? 'none',
      parseTaskId: project.parseTaskId ?? null,
      parseErrorMessage: project.parseErrorMessage ?? null,
      ...(proposals !== undefined ? { proposals } : {}),
      createTime: project.createTime,
      updateTime: project.updateTime,
    }
  }
}
