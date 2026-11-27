/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 投标方案服务：一对多方案管理、首创标识自动判定、+ 再写一份克隆衍生、知识库资产跨租户校验与 DataScope 隔离
 */
import { Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import { KbDocumentEntity } from '../../kb/entities/kb-document.entity'
import { KbProductEntity } from '../../kb/entities/kb-product.entity'
import { DataScopeService } from '../../system/data-scope.service'
import {
  BID_WORDS_PER_PAGE,
  mergeBidStyleConfig,
} from '../bid.constants'
import { BidProjectEntity } from '../entities/bid-project.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'
import { BidStylePresetEntity } from '../entities/bid-style-preset.entity'
import { BidErrorCode } from '../error-codes'
import type {
  BidProposalCloneDto,
  BidProposalCreateDto,
  BidProposalDetailVo,
  BidProposalUpdateDto,
  BidProposalVo,
} from './dto/bid-proposal.dto'
import type { BidProjectVo } from '../project/dto/bid-project.dto'

@Injectable()
export class BidProposalService {
  constructor(
    @InjectRepository(BidProposalEntity)
    private readonly proposalRepo: Repository<BidProposalEntity>,
    @InjectRepository(BidProjectEntity)
    private readonly projectRepo: Repository<BidProjectEntity>,
    @InjectRepository(BidStylePresetEntity)
    private readonly stylePresetRepo: Repository<BidStylePresetEntity>,
    @InjectRepository(KbDocumentEntity)
    private readonly kbDocRepo: Repository<KbDocumentEntity>,
    @InjectRepository(KbProductEntity)
    private readonly kbProductRepo: Repository<KbProductEntity>,
    @Optional()
    private readonly dataScopeService?: DataScopeService,
  ) {}

  /** 新建投标方案（首份自动标记 isPrimary=true，校验项目与知识库素材租户归属） */
  async create(dto: BidProposalCreateDto): Promise<BidProposalVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getAccessibleProject(dto.projectId, tenantId)

    const linkedDocIds = Array.from(new Set(dto.linkedKbDocIds ?? []))
    const linkedProductIds = Array.from(new Set(dto.linkedKbProductIds ?? []))
    await this.assertOwnedKbAssets(linkedDocIds, linkedProductIds, tenantId)

    let baseStyle = undefined
    if (dto.stylePresetId) {
      const preset = await this.stylePresetRepo.findOne({
        where: { id: dto.stylePresetId, tenantId },
      })
      if (!preset) {
        throw businessError(BidErrorCode.STYLE_PRESET_NOT_EXISTS.message, {
          code: BidErrorCode.STYLE_PRESET_NOT_EXISTS,
        })
      }
      baseStyle = preset.styleConfig
    }

    const existingCount = await this.proposalRepo.count({
      where: { tenantId, projectId: project.id },
    })

    const targetPages = dto.targetPages ?? 100
    const targetWords = dto.targetWords ?? targetPages * BID_WORDS_PER_PAGE

    const saved = await this.proposalRepo.save(
      this.proposalRepo.create({
        tenantId,
        deptId: project.deptId ?? null,
        projectId: project.id,
        name: dto.name.trim(),
        isPrimary: existingCount === 0,
        targetPages,
        targetWords,
        styleConfig: mergeBidStyleConfig(baseStyle, dto.styleConfig),
        outlineStrategy: dto.outlineStrategy ?? 'merged',
        linkedKbDocIds: linkedDocIds,
        linkedKbProductIds: linkedProductIds,
        stage: 'step1_setup',
        progressPercent: 0,
        totalWords: 0,
        contentHash: null,
        exportedAt: null,
      }),
    )

    return this.toVo(saved)
  }

  /** 「+ 再写一份」：复用同一项目的样式配置与关联素材快速衍生新方案（isPrimary 强制 false，重置进度） */
  async clone(id: string, dto?: BidProposalCloneDto): Promise<BidProposalVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const source = await this.getAccessibleProposal(id, tenantId)
    const trimmedName = dto?.name?.trim()
    const cloneName = (trimmedName && trimmedName.length > 0 ? trimmedName : `${source.name}-副本`).slice(0, 150)

    const saved = await this.proposalRepo.save(
      this.proposalRepo.create({
        tenantId,
        deptId: source.deptId,
        projectId: source.projectId,
        name: cloneName,
        isPrimary: false,
        targetPages: source.targetPages,
        targetWords: source.targetWords,
        styleConfig: mergeBidStyleConfig(source.styleConfig),
        outlineStrategy: source.outlineStrategy,
        linkedKbDocIds: [...(source.linkedKbDocIds ?? [])],
        linkedKbProductIds: [...(source.linkedKbProductIds ?? [])],
        stage: 'step1_setup',
        progressPercent: 0,
        totalWords: 0,
        contentHash: null,
        exportedAt: null,
      }),
    )

    return this.toVo(saved)
  }

  /** 单查投标方案详情（携带所属项目上下文，供工作台一次加载） */
  async get(id: string): Promise<BidProposalDetailVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const proposal = await this.getAccessibleProposal(id, tenantId)
    const project = await this.getAccessibleProject(proposal.projectId, tenantId)
    return {
      ...this.toVo(proposal),
      project: this.toProjectVo(project),
    }
  }

  /** 更新投标方案配置（样式局部合并、关联素材租户校验、阶段推进） */
  async update(id: string, dto: BidProposalUpdateDto): Promise<BidProposalVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const proposal = await this.getAccessibleProposal(id, tenantId)

    if (dto.linkedKbDocIds !== undefined || dto.linkedKbProductIds !== undefined) {
      const docIds = dto.linkedKbDocIds !== undefined ? Array.from(new Set(dto.linkedKbDocIds)) : []
      const prodIds = dto.linkedKbProductIds !== undefined ? Array.from(new Set(dto.linkedKbProductIds)) : []
      await this.assertOwnedKbAssets(docIds, prodIds, tenantId)
      if (dto.linkedKbDocIds !== undefined)
        proposal.linkedKbDocIds = docIds
      if (dto.linkedKbProductIds !== undefined)
        proposal.linkedKbProductIds = prodIds
    }

    if (dto.name !== undefined)
      proposal.name = dto.name.trim()
    if (dto.targetPages !== undefined) {
      proposal.targetPages = dto.targetPages
      if (dto.targetWords === undefined)
        proposal.targetWords = dto.targetPages * BID_WORDS_PER_PAGE
    }
    if (dto.targetWords !== undefined)
      proposal.targetWords = dto.targetWords
    if (dto.styleConfig !== undefined)
      proposal.styleConfig = mergeBidStyleConfig(proposal.styleConfig, dto.styleConfig)
    if (dto.outlineStrategy !== undefined)
      proposal.outlineStrategy = dto.outlineStrategy
    if (dto.stage !== undefined)
      proposal.stage = dto.stage

    const saved = await this.proposalRepo.save(proposal)
    return this.toVo(saved)
  }

  /** 软删投标方案 */
  async remove(id: string): Promise<void> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const proposal = await this.getAccessibleProposal(id, tenantId)
    await this.proposalRepo.softRemove(proposal)
  }

  private async assertOwnedKbAssets(
    docIds: string[],
    productIds: string[],
    tenantId: string,
  ): Promise<void> {
    if (docIds.length > 0) {
      const ownedDocs = await this.kbDocRepo.find({
        where: { id: In(docIds), tenantId },
      })
      if (ownedDocs.length !== docIds.length) {
        throw businessError(BidErrorCode.PROPOSAL_KB_ASSET_FORBIDDEN.message, {
          code: BidErrorCode.PROPOSAL_KB_ASSET_FORBIDDEN,
        })
      }
    }
    if (productIds.length > 0) {
      const ownedProducts = await this.kbProductRepo.find({
        where: { id: In(productIds), tenantId },
      })
      if (ownedProducts.length !== productIds.length) {
        throw businessError(BidErrorCode.PROPOSAL_KB_ASSET_FORBIDDEN.message, {
          code: BidErrorCode.PROPOSAL_KB_ASSET_FORBIDDEN,
        })
      }
    }
  }

  private async getAccessibleProject(projectId: string, tenantId: string): Promise<BidProjectEntity> {
    const project = await this.projectRepo.findOne({ where: { id: projectId, tenantId } })
    if (!project) {
      throw businessError(BidErrorCode.PROJECT_NOT_EXISTS.message, {
        code: BidErrorCode.PROJECT_NOT_EXISTS,
      })
    }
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

  private async getAccessibleProposal(id: string, tenantId: string): Promise<BidProposalEntity> {
    const proposal = await this.proposalRepo.findOne({ where: { id, tenantId } })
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

  private toVo(entity: BidProposalEntity): BidProposalVo {
    return {
      id: entity.id,
      tenantId: entity.tenantId,
      deptId: entity.deptId ?? null,
      projectId: entity.projectId,
      name: entity.name,
      isPrimary: entity.isPrimary,
      targetPages: entity.targetPages,
      targetWords: entity.targetWords,
      styleConfig: mergeBidStyleConfig(entity.styleConfig),
      outlineStrategy: entity.outlineStrategy ?? 'merged',
      linkedKbDocIds: entity.linkedKbDocIds ?? [],
      linkedKbProductIds: entity.linkedKbProductIds ?? [],
      stage: entity.stage ?? 'step1_setup',
      progressPercent: entity.progressPercent ?? 0,
      totalWords: entity.totalWords ?? 0,
      contentHash: entity.contentHash ?? null,
      exportedAt: entity.exportedAt ?? null,
      createTime: entity.createTime,
      updateTime: entity.updateTime,
    }
  }

  private toProjectVo(project: BidProjectEntity): BidProjectVo {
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
      createTime: project.createTime,
      updateTime: project.updateTime,
    }
  }
}
