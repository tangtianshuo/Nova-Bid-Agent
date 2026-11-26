/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业结构化产品库服务：CRUD、结构化文本拼装写入 pgvector(product) 与 AI 批量抽取入队
 */

import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { ILike, type FindOptionsWhere, type Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { FileAssetEntity } from '../../infra/entities/file-asset.entity'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import { KbCategoryService } from '../category/kb-category.service'
import { KbProductEntity } from '../entities/kb-product.entity'
import { KbErrorCode } from '../error-codes'
import { KB_TASK_TYPES } from '../kb.constants'
import type {
  KbProductAiImportDto,
  KbProductCreateDto,
  KbProductPageDto,
  KbProductUpdateDto,
  KbProductVo,
} from './dto/kb-product.dto'

/** 将产品结构化字段拼装为可检索文本（供 CRUD 与 Worker AI 抽取复用） */
export function buildProductIndexText(
  product: Pick<KbProductEntity, 'name' | 'productType' | 'brand' | 'modelSpec' | 'unit' | 'techParams' | 'description'>,
): string {
  const lines: string[] = [`产品名称: ${product.name}`]
  if (product.productType)
    lines.push(`产品类型: ${product.productType}`)
  if (product.brand)
    lines.push(`品牌: ${product.brand}`)
  if (product.modelSpec)
    lines.push(`规格型号: ${product.modelSpec}`)
  if (product.unit)
    lines.push(`单位: ${product.unit}`)
  const entries = Object.entries(product.techParams ?? {}).filter(([k, v]) => k.trim() && String(v).trim())
  if (entries.length > 0) {
    lines.push(`技术参数: ${entries.map(([k, v]) => `${k}: ${v}`).join('；')}`)
  }
  if (product.description)
    lines.push(`产品说明: ${product.description}`)
  return lines.join('\n')
}

@Injectable()
export class KbProductService {
  constructor(
    @InjectRepository(KbProductEntity)
    private readonly productRepo: Repository<KbProductEntity>,
    @InjectRepository(FileAssetEntity)
    private readonly fileRepo: Repository<FileAssetEntity>,
    private readonly categoryService: KbCategoryService,
    private readonly taskService: TenantTaskService,
    private readonly vectorService: TenantVectorService,
  ) {}

  /** 分页查询产品库 */
  async getPage(
    dto: KbProductPageDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<PageResult<KbProductVo>> {
    const baseWhere: FindOptionsWhere<KbProductEntity> = { tenantId }
    if (dto.categoryId)
      baseWhere.categoryId = dto.categoryId

    const kw = dto.keyword?.trim()
    const where: FindOptionsWhere<KbProductEntity> | FindOptionsWhere<KbProductEntity>[] = kw
      ? [
          { ...baseWhere, name: ILike(`%${kw}%`) },
          { ...baseWhere, brand: ILike(`%${kw}%`) },
          { ...baseWhere, modelSpec: ILike(`%${kw}%`) },
        ]
      : baseWhere

    const [list, total] = await this.productRepo.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(item => this.toVo(item)), total }
  }

  /** 新增单条产品并写入向量索引 */
  async create(
    dto: KbProductCreateDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbProductVo> {
    if (dto.categoryId) {
      await this.categoryService.assertCategoryExists(dto.categoryId, 'product', tenantId)
    }

    const saved = await this.productRepo.save(
      this.productRepo.create({
        tenantId,
        categoryId: dto.categoryId ?? null,
        name: dto.name.trim(),
        productType: dto.productType?.trim() ?? null,
        modelSpec: dto.modelSpec?.trim() ?? null,
        unit: dto.unit?.trim() ?? null,
        brand: dto.brand?.trim() ?? null,
        techParams: dto.techParams ?? {},
        description: dto.description?.trim() ?? null,
        sourceFileId: null,
      }),
    )

    await this.syncProductVector(saved, tenantId)
    return this.toVo(saved)
  }

  /** 更新产品并刷新向量索引 */
  async update(
    id: string,
    dto: KbProductUpdateDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbProductVo> {
    const product = await this.productRepo.findOne({ where: { id, tenantId } })
    if (!product) {
      throw businessError(KbErrorCode.PRODUCT_NOT_EXISTS.message, {
        code: KbErrorCode.PRODUCT_NOT_EXISTS,
      })
    }

    if (dto.categoryId !== undefined && dto.categoryId !== null) {
      await this.categoryService.assertCategoryExists(dto.categoryId, 'product', tenantId)
    }

    if (dto.categoryId !== undefined)
      product.categoryId = dto.categoryId
    if (dto.name !== undefined)
      product.name = dto.name.trim()
    if (dto.productType !== undefined)
      product.productType = dto.productType?.trim() ?? null
    if (dto.modelSpec !== undefined)
      product.modelSpec = dto.modelSpec?.trim() ?? null
    if (dto.unit !== undefined)
      product.unit = dto.unit?.trim() ?? null
    if (dto.brand !== undefined)
      product.brand = dto.brand?.trim() ?? null
    if (dto.techParams !== undefined)
      product.techParams = dto.techParams
    if (dto.description !== undefined)
      product.description = dto.description?.trim() ?? null

    const saved = await this.productRepo.save(product)
    await this.syncProductVector(saved, tenantId)
    return this.toVo(saved)
  }

  /** 软删产品并清理向量索引 */
  async remove(
    id: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<void> {
    const product = await this.productRepo.findOne({ where: { id, tenantId } })
    if (!product) {
      throw businessError(KbErrorCode.PRODUCT_NOT_EXISTS.message, {
        code: KbErrorCode.PRODUCT_NOT_EXISTS,
      })
    }
    await this.productRepo.softRemove(product)
    await this.vectorService.deleteByDocument(tenantId, product.id)
  }

  /** 提交 AI 分析录入任务（从产品手册/XLSX 批量抽取产品参数） */
  async aiImport(
    dto: KbProductAiImportDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<{ taskId: string }> {
    if (dto.categoryId) {
      await this.categoryService.assertCategoryExists(dto.categoryId, 'product', tenantId)
    }

    const file = await this.fileRepo.findOne({
      where: { id: dto.fileAssetId, tenantId, status: 'ready' },
    })
    if (!file) {
      throw businessError(KbErrorCode.PRODUCT_FILE_INVALID.message, {
        code: KbErrorCode.PRODUCT_FILE_INVALID,
      })
    }

    const task = await this.taskService.submit({
      tenantId,
      taskType: KB_TASK_TYPES.PRODUCT_AI_EXTRACT,
      bizType: 'kb_product_import',
      bizId: file.id,
      estimatedCredits: 2,
      payload: {
        fileAssetId: file.id,
        categoryId: dto.categoryId ?? null,
      },
      payloadSummary: { originalName: file.originalName },
    })
    return { taskId: task.id }
  }

  private async syncProductVector(product: KbProductEntity, tenantId: string): Promise<void> {
    const content = buildProductIndexText(product)
    await this.vectorService.upsertDocumentChunks({
      tenantId,
      documentId: product.id,
      kbType: 'product',
      chunks: [
        {
          chunkIndex: 0,
          headingPath: product.name,
          content,
          metadata: {
            brand: product.brand,
            modelSpec: product.modelSpec,
            productType: product.productType,
          },
        },
      ],
    })
  }

  private toVo(entity: KbProductEntity): KbProductVo {
    return {
      id: entity.id,
      categoryId: entity.categoryId,
      name: entity.name,
      productType: entity.productType,
      modelSpec: entity.modelSpec,
      unit: entity.unit,
      brand: entity.brand,
      techParams: entity.techParams ?? {},
      description: entity.description,
      sourceFileId: entity.sourceFileId,
      createTime: entity.createTime,
      updateTime: entity.updateTime,
    }
  }
}
