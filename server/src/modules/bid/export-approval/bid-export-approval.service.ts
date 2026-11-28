/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 技术标整份导出与字数风控审批服务：支持免审直出、本轮新增字数计算、审批通过自动入队编译、驳回留痕及正文变更自动失效（approved → expired）
 */
import { Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Not } from 'typeorm'
import type { FindOptionsWhere, Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { DataScopeType } from '../../../common/data-scope/data-scope.constants'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import { DataScopeService } from '../../system/data-scope.service'
import { TenantConfigService } from '../../tenant/config/tenant-config.service'
import { BID_TASK_TYPES } from '../bid.constants'
import { BidExportApprovalEntity } from '../entities/bid-export-approval.entity'
import { BidProjectEntity } from '../entities/bid-project.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'
import { BidErrorCode } from '../error-codes'
import type {
  BidExportApprovalPageDto,
  BidExportApprovalVo,
  BidExportDownloadVo,
} from './dto/bid-export-approval.dto'

@Injectable()
export class BidExportApprovalService {
  constructor(
    @InjectRepository(BidExportApprovalEntity)
    private readonly approvalRepo: Repository<BidExportApprovalEntity>,
    @InjectRepository(BidProposalEntity)
    private readonly proposalRepo: Repository<BidProposalEntity>,
    @InjectRepository(BidProjectEntity)
    private readonly projectRepo: Repository<BidProjectEntity>,
    private readonly taskService: TenantTaskService,
    private readonly storageService: TenantStorageService,
    @Optional()
    private readonly tenantConfigService?: TenantConfigService,
    @Optional()
    private readonly dataScopeService?: DataScopeService,
  ) {}

  /**
   * 发起整份技术标导出申请：
   * 1. 计算本轮新增字数 deltaWords = max(0, proposal.totalWords - 上次已批准累计字数)；
   * 2. 读取租户配置 bid.export.approval_required 与 bid.export.free_word_threshold；
   * 3. 若免审（未开启审批或新增字数 <= 阈值），直接生成 approved 审批单并自动入队 bid.proposal.export；
   * 4. 若需审，生成 pending 审批单待租户管理员审核放行。
   */
  async apply(proposalId: string, applicantId: string): Promise<BidExportApprovalVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const proposal = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId } })
    if (!proposal) {
      throw businessError(BidErrorCode.PROPOSAL_NOT_EXISTS.message, {
        code: BidErrorCode.PROPOSAL_NOT_EXISTS,
      })
    }
    const project = await this.projectRepo.findOne({ where: { id: proposal.projectId, tenantId } })
    if (!project) {
      throw businessError(BidErrorCode.PROJECT_NOT_EXISTS.message, {
        code: BidErrorCode.PROJECT_NOT_EXISTS,
      })
    }

    const prevApproved = await this.approvalRepo.find({
      where: { tenantId, proposalId: proposal.id, status: In(['approved', 'expired']) },
      order: { createTime: 'DESC' },
    })
    const lastCumulative = prevApproved[0]?.cumulativeWords ?? 0
    const cumulativeWords = Math.max(0, proposal.totalWords ?? 0)
    const deltaWords = Math.max(0, cumulativeWords - lastCumulative)
    const contentHash = proposal.contentHash ?? ''

    const { approvalRequired, freeThreshold } = await this.resolveApprovalPolicy(tenantId)
    const needManualApprove = approvalRequired && deltaWords > freeThreshold

    const entity = await this.approvalRepo.save(
      this.approvalRepo.create({
        tenantId,
        deptId: proposal.deptId ?? project.deptId ?? null,
        projectId: project.id,
        proposalId: proposal.id,
        applicantId,
        deltaWords,
        cumulativeWords,
        contentHash,
        status: needManualApprove ? 'pending' : 'approved',
        approverId: needManualApprove ? null : applicantId,
        approvedAt: needManualApprove ? null : new Date(),
        rejectReason: null,
        exportDocxFileId: null,
        exportPdfFileId: null,
        physicalPageCount: null,
        exportTaskId: null,
      }),
    )

    if (!needManualApprove) {
      const task = await this.enqueueExportTask(tenantId, applicantId, proposal.id, entity.id)
      entity.exportTaskId = task.id
      await this.approvalRepo.save(entity)
    }

    return this.toVo(entity, project.title, proposal.name)
  }

  /** 分页查询导出审批列表（支持 待审批 / 已处理 / 审批历史三视图与 DataScope 隔离） */
  async getPage(dto: BidExportApprovalPageDto): Promise<PageResult<BidExportApprovalVo>> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const resolvedScope = this.dataScopeService && requestContext.userId
      ? await this.dataScopeService.resolveScope(requestContext.userId, tenantId)
      : null

    let rows: BidExportApprovalEntity[]
    let total: number

    if (resolvedScope && resolvedScope.scope !== DataScopeType.ALL && typeof this.approvalRepo.createQueryBuilder === 'function') {
      const qb = this.approvalRepo
        .createQueryBuilder('a')
        .where('a.tenant_id = :tenantId', { tenantId })
      if (dto.status)
        qb.andWhere('a.status = :status', { status: dto.status })
      else if (dto.tab === 'pending')
        qb.andWhere('a.status = :st', { st: 'pending' })
      else if (dto.tab === 'processed')
        qb.andWhere('a.status IN (:...sts)', { sts: ['approved', 'rejected', 'expired'] })
      if (dto.proposalId)
        qb.andWhere('a.proposal_id = :proposalId', { proposalId: dto.proposalId })

      this.dataScopeService!.applyToQueryBuilder(qb, 'a', resolvedScope)
      ;[rows, total] = await qb
        .orderBy('a.create_time', 'DESC')
        .skip((dto.pageNo - 1) * dto.pageSize)
        .take(dto.pageSize)
        .getManyAndCount()
    }
    else {
      const where: FindOptionsWhere<BidExportApprovalEntity> = { tenantId }
      if (dto.status)
        where.status = dto.status
      else if (dto.tab === 'pending')
        where.status = 'pending'
      else if (dto.tab === 'processed')
        where.status = In(['approved', 'rejected', 'expired'])
      if (dto.proposalId)
        where.proposalId = dto.proposalId

      ;[rows, total] = await this.approvalRepo.findAndCount({
        where,
        order: { createTime: 'DESC' },
        skip: (dto.pageNo - 1) * dto.pageSize,
        take: dto.pageSize,
      })
    }

    const projectIds = Array.from(new Set(rows.map(r => r.projectId)))
    const proposalIds = Array.from(new Set(rows.map(r => r.proposalId)))
    const [projects, proposals] = await Promise.all([
      projectIds.length > 0 ? this.projectRepo.find({ where: { tenantId, id: In(projectIds) } }) : Promise.resolve([]),
      proposalIds.length > 0 ? this.proposalRepo.find({ where: { tenantId, id: In(proposalIds) } }) : Promise.resolve([]),
    ])
    const projectMap = new Map(projects.map(p => [p.id, p.title]))
    const proposalMap = new Map(proposals.map(p => [p.id, p.name]))

    return {
      list: rows.map(row => this.toVo(
        row,
        projectMap.get(row.projectId) ?? '标书项目',
        proposalMap.get(row.proposalId) ?? '技术标方案',
      )),
      total,
    }
  }

  /** 审批通过并自动触发整份暗标 Word/PDF 编译入队 */
  async approve(id: string, approverId: string): Promise<BidExportApprovalVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const entity = await this.getExistsApproval(id, tenantId)
    if (entity.status !== 'pending') {
      throw businessError(BidErrorCode.EXPORT_APPROVAL_STATUS_INVALID.message, {
        code: BidErrorCode.EXPORT_APPROVAL_STATUS_INVALID,
      })
    }

    entity.status = 'approved'
    entity.approverId = approverId
    entity.approvedAt = new Date()
    entity.rejectReason = null

    const task = await this.enqueueExportTask(tenantId, approverId, entity.proposalId, entity.id)
    entity.exportTaskId = task.id
    const saved = await this.approvalRepo.save(entity)

    const [project, proposal] = await Promise.all([
      this.projectRepo.findOne({ where: { id: saved.projectId, tenantId } }),
      this.proposalRepo.findOne({ where: { id: saved.proposalId, tenantId } }),
    ])
    return this.toVo(saved, project?.title ?? '标书项目', proposal?.name ?? '技术标方案')
  }

  /** 驳回导出申请并记录原因 */
  async reject(id: string, approverId: string, rejectReason: string): Promise<BidExportApprovalVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const entity = await this.getExistsApproval(id, tenantId)
    if (entity.status !== 'pending') {
      throw businessError(BidErrorCode.EXPORT_APPROVAL_STATUS_INVALID.message, {
        code: BidErrorCode.EXPORT_APPROVAL_STATUS_INVALID,
      })
    }

    entity.status = 'rejected'
    entity.approverId = approverId
    entity.approvedAt = new Date()
    entity.rejectReason = rejectReason.trim()
    const saved = await this.approvalRepo.save(entity)

    const [project, proposal] = await Promise.all([
      this.projectRepo.findOne({ where: { id: saved.projectId, tenantId } }),
      this.proposalRepo.findOne({ where: { id: saved.proposalId, tenantId } }),
    ])
    return this.toVo(saved, project?.title ?? '标书项目', proposal?.name ?? '技术标方案')
  }

  /** 获取已放行且编译完成的 DOCX / PDF 预签名下载链接 */
  async getDownloadLinks(id: string): Promise<BidExportDownloadVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const entity = await this.getExistsApproval(id, tenantId)
    if (entity.status !== 'approved' || !entity.exportDocxFileId) {
      throw businessError(BidErrorCode.EXPORT_FILE_NOT_READY.message, {
        code: BidErrorCode.EXPORT_FILE_NOT_READY,
      })
    }

    const docx = await this.storageService.presignDownload(entity.exportDocxFileId, tenantId)
    let pdfUrl: string | null = null
    let pdfFilename: string | null = null
    if (entity.exportPdfFileId) {
      try {
        const pdf = await this.storageService.presignDownload(entity.exportPdfFileId, tenantId)
        pdfUrl = pdf.downloadUrl
        pdfFilename = pdf.originalName
      }
      catch {
        // PDF 不可用时保留 DOCX 下载
      }
    }

    return {
      approvalId: entity.id,
      physicalPageCount: entity.physicalPageCount ?? null,
      docxUrl: docx.downloadUrl,
      docxFilename: docx.originalName,
      pdfUrl,
      pdfFilename,
    }
  }

  /**
   * 核心风控联动：当方案正文修改导致 contentHash 变化时，自动将同方案下旧哈希的 approved 审批单置为 expired（已失效）。
   */
  async expireOutdatedApprovals(proposalId: string, tenantId: string, latestContentHash: string): Promise<void> {
    await this.approvalRepo.update(
      {
        tenantId,
        proposalId,
        status: 'approved',
        contentHash: Not(latestContentHash),
      },
      { status: 'expired' },
    )
  }

  private async enqueueExportTask(
    tenantId: string,
    operatorId: string,
    proposalId: string,
    approvalId: string,
  ): Promise<{ id: string }> {
    return this.taskService.submit({
      tenantId,
      operatorId,
      taskType: BID_TASK_TYPES.PROPOSAL_EXPORT,
      bizType: 'bid_export_approval',
      bizId: approvalId,
      estimatedCredits: 0,
      payload: { proposalId, approvalId },
      payloadSummary: { proposalId, approvalId },
    })
  }

  private async resolveApprovalPolicy(tenantId: string): Promise<{
    approvalRequired: boolean
    freeThreshold: number
  }> {
    if (!this.tenantConfigService)
      return { approvalRequired: false, freeThreshold: 0 }

    const list = await this.tenantConfigService
      .list(tenantId)
      .catch(() => [] as { configKey: string, configValue: Record<string, unknown> }[])
    const reqCfg = list.find(c => c.configKey === 'bid.export.approval_required')
    const legacyCfg = list.find(c => c.configKey === 'bid.export.approval_enabled')
    const thresholdCfg = list.find(c => c.configKey === 'bid.export.free_word_threshold')

    const rawReq = (reqCfg?.configValue ?? legacyCfg?.configValue) as
      | { enabled?: boolean, value?: boolean, wordThreshold?: number, freeThreshold?: number, threshold?: number }
      | undefined
    const approvalRequired = Boolean(rawReq?.enabled ?? rawReq?.value ?? false)
    const rawThreshold = thresholdCfg?.configValue as { threshold?: number, value?: number, wordThreshold?: number } | undefined
    const freeThreshold = Number(
      rawThreshold?.threshold
      ?? rawThreshold?.value
      ?? rawThreshold?.wordThreshold
      ?? rawReq?.freeThreshold
      ?? rawReq?.wordThreshold
      ?? rawReq?.threshold
      ?? 0,
    ) || 0

    return { approvalRequired, freeThreshold }
  }

  private async getExistsApproval(id: string, tenantId: string): Promise<BidExportApprovalEntity> {
    const entity = await this.approvalRepo.findOne({ where: { id, tenantId } })
    if (!entity) {
      throw businessError(BidErrorCode.EXPORT_APPROVAL_NOT_EXISTS.message, {
        code: BidErrorCode.EXPORT_APPROVAL_NOT_EXISTS,
      })
    }
    return entity
  }

  private toVo(entity: BidExportApprovalEntity, projectTitle: string, proposalName: string): BidExportApprovalVo {
    return {
      id: entity.id,
      projectId: entity.projectId,
      projectTitle,
      proposalId: entity.proposalId,
      proposalName,
      applicantId: entity.applicantId,
      deltaWords: entity.deltaWords,
      cumulativeWords: entity.cumulativeWords,
      contentHash: entity.contentHash,
      status: entity.status,
      approverId: entity.approverId ?? null,
      approvedAt: entity.approvedAt ?? null,
      rejectReason: entity.rejectReason ?? null,
      exportDocxFileId: entity.exportDocxFileId ?? null,
      exportPdfFileId: entity.exportPdfFileId ?? null,
      physicalPageCount: entity.physicalPageCount ?? null,
      exportTaskId: entity.exportTaskId ?? null,
      createTime: entity.createTime,
      updateTime: entity.updateTime,
    }
  }
}
