/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业图库服务：图片上传入库、图注向量索引同步、从文档抽图与租户隔离预览
 */

import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import * as path from 'node:path'
import { ILike, type FindOptionsWhere, type Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { FileAssetEntity } from '../../infra/entities/file-asset.entity'
import { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import { KbCategoryService } from '../category/kb-category.service'
import { KbDocumentEntity } from '../entities/kb-document.entity'
import { KbImageEntity } from '../entities/kb-image.entity'
import { KbErrorCode } from '../error-codes'
import { KB_TASK_TYPES } from '../kb.constants'
import type {
  KbImageCreateDto,
  KbImageExtractFromDocDto,
  KbImagePageDto,
  KbImageUpdateDto,
  KbImageVo,
} from './dto/kb-image.dto'

@Injectable()
export class KbImageService {
  constructor(
    @InjectRepository(KbImageEntity)
    private readonly imageRepo: Repository<KbImageEntity>,
    @InjectRepository(KbDocumentEntity)
    private readonly docRepo: Repository<KbDocumentEntity>,
    @InjectRepository(FileAssetEntity)
    private readonly fileRepo: Repository<FileAssetEntity>,
    private readonly categoryService: KbCategoryService,
    private readonly storageService: TenantStorageService,
    private readonly taskService: TenantTaskService,
    private readonly vectorService: TenantVectorService,
  ) {}

  /** 分页查询企业图库（附带短时 S3 预签名预览链接） */
  async getPage(
    dto: KbImagePageDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<PageResult<KbImageVo>> {
    const baseWhere: FindOptionsWhere<KbImageEntity> = { tenantId }
    if (dto.categoryId)
      baseWhere.categoryId = dto.categoryId
    if (dto.sourceDocId)
      baseWhere.sourceDocId = dto.sourceDocId

    const kw = dto.keyword?.trim()
    const where: FindOptionsWhere<KbImageEntity> | FindOptionsWhere<KbImageEntity>[] = kw
      ? [
          { ...baseWhere, title: ILike(`%${kw}%`) },
          { ...baseWhere, caption: ILike(`%${kw}%`) },
        ]
      : baseWhere

    const [list, total] = await this.imageRepo.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })

    const vos = await Promise.all(list.map(item => this.toVoWithPreview(item, tenantId)))
    return { list: vos, total }
  }

  /** 直接上传图片入库并同步图注至向量库 */
  async create(
    dto: KbImageCreateDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbImageVo> {
    if (dto.categoryId) {
      await this.categoryService.assertCategoryExists(dto.categoryId, 'image', tenantId)
    }

    const file = await this.fileRepo.findOne({
      where: { id: dto.fileAssetId, tenantId, status: 'ready' },
    })
    if (!file) {
      throw businessError(KbErrorCode.IMAGE_FILE_INVALID.message, {
        code: KbErrorCode.IMAGE_FILE_INVALID,
      })
    }

    const rawBase = path.basename(file.originalName, path.extname(file.originalName))
    const defaultTitle = rawBase.length > 0 ? rawBase : file.originalName
    const customTitle = dto.title?.trim()
    const saved = await this.imageRepo.save(
      this.imageRepo.create({
        tenantId,
        categoryId: dto.categoryId ?? null,
        fileAssetId: file.id,
        sourceDocId: null,
        title: (customTitle && customTitle.length > 0 ? customTitle : defaultTitle).slice(0, 200),
        caption: dto.caption?.trim() ?? null,
        tags: dto.tags ?? [],
        width: dto.width ?? null,
        height: dto.height ?? null,
        parseStatus: 'ready',
      }),
    )

    await this.syncImageCaptionVector(saved, tenantId)
    return this.toVoWithPreview(saved, tenantId)
  }

  /** 从已有企业文档触发异步抽图 */
  async extractFromDoc(
    dto: KbImageExtractFromDocDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<{ taskId: string }> {
    const doc = await this.docRepo.findOne({
      where: { id: dto.documentId, tenantId },
    })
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
      bizType: 'kb_image_extract',
      bizId: doc.id,
      payload: {
        documentId: doc.id,
        extractImages: true,
      },
      payloadSummary: { documentId: doc.id, title: doc.title },
    })

    doc.parseStatus = 'pending'
    doc.parseTaskId = task.id
    doc.errorMessage = null
    await this.docRepo.save(doc)
    return { taskId: task.id }
  }

  /** 更新图片元数据与图注，并刷新向量索引 */
  async update(
    id: string,
    dto: KbImageUpdateDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbImageVo> {
    const image = await this.imageRepo.findOne({ where: { id, tenantId } })
    if (!image) {
      throw businessError(KbErrorCode.IMAGE_NOT_EXISTS.message, {
        code: KbErrorCode.IMAGE_NOT_EXISTS,
      })
    }

    if (dto.categoryId !== undefined && dto.categoryId !== null) {
      await this.categoryService.assertCategoryExists(dto.categoryId, 'image', tenantId)
    }

    if (dto.categoryId !== undefined)
      image.categoryId = dto.categoryId
    if (dto.title !== undefined)
      image.title = dto.title.trim().slice(0, 200)
    if (dto.caption !== undefined)
      image.caption = dto.caption?.trim() ?? null
    if (dto.tags !== undefined)
      image.tags = dto.tags

    const saved = await this.imageRepo.save(image)
    await this.syncImageCaptionVector(saved, tenantId)
    return this.toVoWithPreview(saved, tenantId)
  }

  /** 软删图片并联动清理图注向量 */
  async remove(
    id: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<void> {
    const image = await this.imageRepo.findOne({ where: { id, tenantId } })
    if (!image) {
      throw businessError(KbErrorCode.IMAGE_NOT_EXISTS.message, {
        code: KbErrorCode.IMAGE_NOT_EXISTS,
      })
    }
    await this.imageRepo.softRemove(image)
    await this.vectorService.deleteByDocument(tenantId, image.id)
  }

  private async syncImageCaptionVector(image: KbImageEntity, tenantId: string): Promise<void> {
    const parts = [image.title, image.caption ?? '', ...(image.tags ?? [])].filter(Boolean)
    const content = parts.join(' ').trim()
    if (!content)
      return
    await this.vectorService.upsertDocumentChunks({
      tenantId,
      documentId: image.id,
      kbType: 'image_caption',
      chunks: [
        {
          chunkIndex: 0,
          headingPath: image.title,
          content,
          metadata: {
            fileAssetId: image.fileAssetId,
            sourceDocId: image.sourceDocId,
            tags: image.tags ?? [],
          },
        },
      ],
    })
  }

  private async toVoWithPreview(entity: KbImageEntity, tenantId: string): Promise<KbImageVo> {
    let previewUrl: string | null = null
    try {
      const signed = await this.storageService.presignDownload(entity.fileAssetId, tenantId)
      previewUrl = signed.downloadUrl
    }
    catch {
      previewUrl = null
    }
    return {
      id: entity.id,
      categoryId: entity.categoryId,
      fileAssetId: entity.fileAssetId,
      sourceDocId: entity.sourceDocId,
      title: entity.title,
      caption: entity.caption,
      tags: entity.tags ?? [],
      width: entity.width,
      height: entity.height,
      parseStatus: entity.parseStatus,
      previewUrl,
      createTime: entity.createTime,
      updateTime: entity.updateTime,
    }
  }
}
