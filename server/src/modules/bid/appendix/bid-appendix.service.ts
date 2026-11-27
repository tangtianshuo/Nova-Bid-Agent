/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 工程专项附表服务：5 类预设表样、异步批量生成入队、人工编辑/删除及一键插入指定章节正文
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import {
  BID_APPENDIX_GENERATE_CREDITS,
  BID_APPENDIX_PRESETS,
  BID_TASK_TYPES,
} from '../bid.constants'
import { BidChapterService } from '../chapter/bid-chapter.service'
import { BidAppendixTableEntity } from '../entities/bid-appendix-table.entity'
import { BidChapterEntity } from '../entities/bid-chapter.entity'
import { BidProposalEntity } from '../entities/bid-proposal.entity'
import { BidErrorCode } from '../error-codes'
import type {
  BidAppendixGenerateBatchDto,
  BidAppendixTableVo,
  BidAppendixUpdateDto,
} from './dto/bid-appendix.dto'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

@Injectable()
export class BidAppendixService {
  constructor(
    @InjectRepository(BidAppendixTableEntity)
    private readonly appendixRepo: Repository<BidAppendixTableEntity>,
    @InjectRepository(BidProposalEntity)
    private readonly proposalRepo: Repository<BidProposalEntity>,
    @InjectRepository(BidChapterEntity)
    private readonly chapterRepo: Repository<BidChapterEntity>,
    private readonly taskService: TenantTaskService,
    private readonly chapterService: BidChapterService,
  ) {}

  /** 返回 5 类工程专项附表系统预设表样 */
  getPresets() {
    return Object.values(BID_APPENDIX_PRESETS)
  }

  /** 查询方案下全部已生成附表 */
  async listByProposal(proposalId: string): Promise<BidAppendixTableVo[]> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    await this.assertProposalOwned(proposalId, tenantId)
    const rows = await this.appendixRepo.find({
      where: { tenantId, proposalId },
      order: { createTime: 'DESC' },
    })
    return rows.map(row => this.toVo(row))
  }

  /** 触发 1~5 类工程附表批量异步生成 */
  async enqueueGenerate(
    proposalId: string,
    memberId: string,
    dto: BidAppendixGenerateBatchDto,
  ): Promise<{ taskId: string }> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    await this.assertProposalOwned(proposalId, tenantId)

    const estimatedCredits = tenantId === PLATFORM_TENANT_ID
      ? 0
      : Math.max(1, dto.items.length) * BID_APPENDIX_GENERATE_CREDITS

    const task = await this.taskService.submit({
      tenantId,
      operatorId: memberId,
      taskType: BID_TASK_TYPES.APPENDIX_GENERATE,
      bizType: 'bid_proposal',
      bizId: proposalId,
      estimatedCredits,
      payload: {
        proposalId,
        items: dto.items,
      },
      payloadSummary: {
        proposalId,
        types: dto.items.map(i => i.appendixType),
      },
    })

    return { taskId: task.id }
  }

  /** 编辑附表标题、列头或行数据 */
  async update(id: string, dto: BidAppendixUpdateDto): Promise<BidAppendixTableVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const entity = await this.getExistsAppendix(id, tenantId)

    if (dto.title !== undefined)
      entity.title = dto.title.trim()
    if (dto.columnsSchema !== undefined)
      entity.columnsSchema = dto.columnsSchema
    if (dto.rowsData !== undefined)
      entity.rowsData = dto.rowsData
    if (dto.chartConfig !== undefined)
      entity.chartConfig = dto.chartConfig

    const saved = await this.appendixRepo.save(entity)
    return this.toVo(saved)
  }

  /** 软删附表 */
  async remove(id: string): Promise<void> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const entity = await this.getExistsAppendix(id, tenantId)
    await this.appendixRepo.softRemove(entity)
  }

  /** 将附表编译为规范 HTML 表格追加至目标章节正文，并触发版本快照与方案 contentHash 刷新 */
  async insertToChapter(appendixId: string, chapterId: string): Promise<void> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const appendix = await this.getExistsAppendix(appendixId, tenantId)
    const chapter = await this.chapterRepo.findOne({
      where: { id: chapterId, proposalId: appendix.proposalId, tenantId },
    })
    if (!chapter) {
      throw businessError(BidErrorCode.CHAPTER_NOT_EXISTS.message, {
        code: BidErrorCode.CHAPTER_NOT_EXISTS,
      })
    }

    const cols = appendix.columnsSchema ?? []
    const thead = `<thead><tr>${cols.map(c => `<th><p>${escapeHtml(c.label)}</p></th>`).join('')}</tr></thead>`
    const tbody = `<tbody>${(appendix.rowsData ?? []).map(row =>
      `<tr>${cols.map(c => `<td><p>${escapeHtml(String(row[c.key] ?? ''))}</p></td>`).join('')}</tr>`,
    ).join('')}</tbody>`
    const tableHtml = `<h3>${escapeHtml(appendix.title)}</h3><table>${thead}${tbody}</table>`

    const nextHtml = `${chapter.contentHtml ?? ''}\n${tableHtml}`.trim()
    await this.chapterService.saveChapterContent(chapter.id, { contentHtml: nextHtml })

    appendix.chapterId = chapter.id
    await this.appendixRepo.save(appendix)
  }

  private async assertProposalOwned(proposalId: string, tenantId: string): Promise<void> {
    const exists = await this.proposalRepo.findOne({ where: { id: proposalId, tenantId } })
    if (!exists) {
      throw businessError(BidErrorCode.PROPOSAL_NOT_EXISTS.message, {
        code: BidErrorCode.PROPOSAL_NOT_EXISTS,
      })
    }
  }

  private async getExistsAppendix(id: string, tenantId: string): Promise<BidAppendixTableEntity> {
    const entity = await this.appendixRepo.findOne({ where: { id, tenantId } })
    if (!entity) {
      throw businessError(BidErrorCode.APPENDIX_NOT_EXISTS.message, {
        code: BidErrorCode.APPENDIX_NOT_EXISTS,
      })
    }
    return entity
  }

  private toVo(entity: BidAppendixTableEntity): BidAppendixTableVo {
    return {
      id: entity.id,
      proposalId: entity.proposalId,
      chapterId: entity.chapterId ?? null,
      appendixType: entity.appendixType,
      title: entity.title,
      templateSource: entity.templateSource,
      columnsSchema: entity.columnsSchema ?? [],
      rowsData: entity.rowsData ?? [],
      chartConfig: entity.chartConfig ?? null,
      createTime: entity.createTime,
      updateTime: entity.updateTime,
    }
  }
}
