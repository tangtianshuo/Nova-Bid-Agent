/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业文档素材服务：绑定 S3 文件资产、触发异步解析切片与抽图、切片预览及向量联动清理
 */

import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import * as path from 'node:path'
import { ILike, type FindOptionsWhere, type Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { FileAssetEntity } from '../../infra/entities/file-asset.entity'
import { KbChunkEmbeddingEntity } from '../../infra/entities/kb-chunk-embedding.entity'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import { KbCategoryService } from '../category/kb-category.service'
import { KbDocumentEntity } from '../entities/kb-document.entity'
import { KbErrorCode } from '../error-codes'
import { KB_TASK_TYPES } from '../kb.constants'
import type {
  KbDocumentChunkVo,
  KbDocumentCreateDto,
  KbDocumentPageDto,
  KbDocumentReparseDto,
  KbDocumentVo,
} from './dto/kb-document.dto'

@Injectable()
export class KbDocumentService {
  constructor(
    @InjectRepository(KbDocumentEntity)
    private readonly docRepo: Repository<KbDocumentEntity>,
    @InjectRepository(FileAssetEntity)
    private readonly fileRepo: Repository<FileAssetEntity>,
    @InjectRepository(KbChunkEmbeddingEntity)
    private readonly chunkRepo: Repository<KbChunkEmbeddingEntity>,
    private readonly categoryService: KbCategoryService,
    private readonly taskService: TenantTaskService,
    private readonly vectorService: TenantVectorService,
  ) {}

  /** 分页查询当前租户文档素材 */
  async getPage(
    dto: KbDocumentPageDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<PageResult<KbDocumentVo>> {
    const where: FindOptionsWhere<KbDocumentEntity> = { tenantId }
    if (dto.categoryId)
      where.categoryId = dto.categoryId
    if (dto.parseStatus)
      where.parseStatus = dto.parseStatus
    if (dto.keyword?.trim())
      where.title = ILike(`%${dto.keyword.trim()}%`)

    const [list, total] = await this.docRepo.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(item => this.toVo(item)), total }
  }

  /** 创建文档素材并自动入队异步解析切片 */
  async create(
    dto: KbDocumentCreateDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbDocumentVo> {
    if (dto.categoryId) {
      await this.categoryService.assertCategoryExists(dto.categoryId, 'doc', tenantId)
    }

    const file = await this.fileRepo.findOne({
      where: { id: dto.fileAssetId, tenantId, status: 'ready' },
    })
    if (!file) {
      throw businessError(KbErrorCode.DOCUMENT_FILE_INVALID.message, {
        code: KbErrorCode.DOCUMENT_FILE_INVALID,
      })
    }

    const rawBase = path.basename(file.originalName, path.extname(file.originalName))
    const defaultTitle = rawBase.length > 0 ? rawBase : file.originalName
    const customTitle = dto.title?.trim()
    const doc = await this.docRepo.save(
      this.docRepo.create({
        tenantId,
        categoryId: dto.categoryId ?? null,
        fileAssetId: file.id,
        title: (customTitle && customTitle.length > 0 ? customTitle : defaultTitle).slice(0, 200),
        tags: dto.tags ?? [],
        parseStatus: 'pending',
        chunkCount: 0,
        extractedImageCount: 0,
        parseTaskId: null,
        errorMessage: null,
      }),
    )

    const task = await this.taskService.submit({
      tenantId,
      taskType: KB_TASK_TYPES.DOCUMENT_PARSE,
      bizType: 'kb_document',
      bizId: doc.id,
      payload: {
        documentId: doc.id,
        extractImages: dto.extractImages ?? true,
      },
      payloadSummary: { title: doc.title, fileAssetId: doc.fileAssetId },
    })

    doc.parseTaskId = task.id
    const updated = await this.docRepo.save(doc)
    return this.toVo(updated)
  }

  /** 重新触发文档解析（支持强制抽图） */
  async reparse(
    id: string,
    dto: KbDocumentReparseDto = {},
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbDocumentVo> {
    const doc = await this.docRepo.findOne({ where: { id, tenantId } })
    if (!doc) {
      throw businessError(KbErrorCode.DOCUMENT_NOT_EXISTS.message, {
        code: KbErrorCode.DOCUMENT_NOT_EXISTS,
      })
    }
    if (doc.parseStatus === 'pending' || doc.parseStatus === 'parsing') {
      throw businessError(KbErrorCode.DOCUMENT_PARSING_IN_PROGRESS.message, {
        code: KbErrorCode.DOCUMENT_PARSING_IN_PROGRESS,
      })
    }

    const task = await this.taskService.submit({
      tenantId,
      taskType: KB_TASK_TYPES.DOCUMENT_PARSE,
      bizType: 'kb_document',
      bizId: doc.id,
      payload: {
        documentId: doc.id,
        extractImages: dto.extractImages ?? true,
      },
      payloadSummary: { title: doc.title, reparse: true },
    })

    doc.parseStatus = 'pending'
    doc.parseTaskId = task.id
    doc.errorMessage = null
    const updated = await this.docRepo.save(doc)
    return this.toVo(updated)
  }

  /** 预览文档切片内容 */
  async getChunks(
    id: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbDocumentChunkVo[]> {
    const doc = await this.docRepo.findOne({ where: { id, tenantId } })
    if (!doc) {
      throw businessError(KbErrorCode.DOCUMENT_NOT_EXISTS.message, {
        code: KbErrorCode.DOCUMENT_NOT_EXISTS,
      })
    }

    const rows = await this.chunkRepo.find({
      where: { tenantId, documentId: doc.id },
      order: { chunkIndex: 'ASC' },
    })
    return rows.map(row => ({
      id: row.id,
      chunkIndex: row.chunkIndex,
      headingPath: row.headingPath,
      content: row.content,
      tokenCount: row.tokenCount,
    }))
  }

  /** 软删文档并联动清理向量切片 */
  async remove(
    id: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<void> {
    const doc = await this.docRepo.findOne({ where: { id, tenantId } })
    if (!doc) {
      throw businessError(KbErrorCode.DOCUMENT_NOT_EXISTS.message, {
        code: KbErrorCode.DOCUMENT_NOT_EXISTS,
      })
    }
    await this.docRepo.softRemove(doc)
    await this.vectorService.deleteByDocument(tenantId, doc.id)
  }

  private toVo(entity: KbDocumentEntity): KbDocumentVo {
    return {
      id: entity.id,
      categoryId: entity.categoryId,
      fileAssetId: entity.fileAssetId,
      title: entity.title,
      tags: entity.tags ?? [],
      parseStatus: entity.parseStatus,
      chunkCount: entity.chunkCount,
      extractedImageCount: entity.extractedImageCount,
      parseTaskId: entity.parseTaskId,
      errorMessage: entity.errorMessage,
      createTime: entity.createTime,
      updateTime: entity.updateTime,
    }
  }
}
