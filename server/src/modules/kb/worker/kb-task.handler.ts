/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库 Worker 异步任务处理器：承载 kb.document.parse（文档解析切片与抽图）及 kb.product.ai_extract（产品 AI 抽取）
 */

import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import * as path from 'node:path'
import type { Repository } from 'typeorm'

import { LlmService } from '../../infra/ai/llm.service'
import { DocumentParserService } from '../../infra/doc/document-parser.service'
import { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import type { TaskExecutionHelpers, TaskHandlerResult, TenantJobContext } from '../../infra/task/task.types'
import { TenantTaskService } from '../../infra/task/tenant-task.service'
import { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import { KbDocumentEntity } from '../entities/kb-document.entity'
import { KbImageEntity } from '../entities/kb-image.entity'
import { KbProductEntity } from '../entities/kb-product.entity'
import { KB_TASK_TYPES } from '../kb.constants'
import { buildProductIndexText } from '../product/kb-product.service'

export interface KbDocumentParsePayload extends Record<string, unknown> {
  documentId: string
  extractImages?: boolean
}

export interface KbProductAiExtractPayload extends Record<string, unknown> {
  fileAssetId: string
  categoryId?: string | null
}

interface ExtractedProductItem {
  name?: string
  productType?: string
  modelSpec?: string
  unit?: string
  brand?: string
  techParams?: Record<string, string>
  description?: string
}

@Injectable()
export class KbTaskHandler implements OnModuleInit {
  private readonly logger = new Logger(KbTaskHandler.name)

  constructor(
    @InjectRepository(KbDocumentEntity)
    private readonly docRepo: Repository<KbDocumentEntity>,
    @InjectRepository(KbImageEntity)
    private readonly imageRepo: Repository<KbImageEntity>,
    @InjectRepository(KbProductEntity)
    private readonly productRepo: Repository<KbProductEntity>,
    private readonly storageService: TenantStorageService,
    private readonly docParser: DocumentParserService,
    private readonly vectorService: TenantVectorService,
    private readonly taskService: TenantTaskService,
    private readonly llmService: LlmService,
  ) {}

  onModuleInit(): void {
    this.taskService.registerHandler<KbDocumentParsePayload>(
      KB_TASK_TYPES.DOCUMENT_PARSE,
      (ctx, helpers) => this.handleDocumentParse(ctx, helpers),
    )
    this.taskService.registerHandler<KbProductAiExtractPayload>(
      KB_TASK_TYPES.PRODUCT_AI_EXTRACT,
      (ctx, helpers) => this.handleProductAiExtract(ctx, helpers),
    )
  }

  /** 解析文档素材 → 标题感知切片入 pgvector → 可选自动抽图入 kb_image */
  async handleDocumentParse(
    ctx: TenantJobContext<KbDocumentParsePayload>,
    helpers: TaskExecutionHelpers,
  ): Promise<TaskHandlerResult> {
    const { documentId, extractImages = true } = ctx.payload
    const doc = await this.docRepo.findOne({ where: { id: documentId, tenantId: ctx.tenantId } })
    if (!doc) {
      this.logger.warn(`kb.document.parse 目标文档不存在或已删除（docId=${documentId}）`)
      return { resultSummary: { documentId, skipped: true } }
    }

    doc.parseStatus = 'parsing'
    doc.errorMessage = null
    await this.docRepo.save(doc)

    try {
      await helpers.reportProgress(15, '正在从对象存储读取文档')
      const { asset, buffer } = await this.storageService.readBuffer(doc.fileAssetId, ctx.tenantId)

      await helpers.reportProgress(40, '正在解析文档内容与结构')
      const parsed = await this.docParser.parse({
        filename: asset.originalName,
        buffer,
        mimeType: asset.mimeType,
      })

      await helpers.reportProgress(65, '正在生成标题感知切片并写入向量索引')
      const chunks = this.docParser.chunkMarkdownText(parsed.markdown)
      let chunkCount = 0
      if (chunks.length > 0) {
        chunkCount = await this.vectorService.upsertDocumentChunks({
          tenantId: ctx.tenantId,
          documentId: doc.id,
          kbType: 'tech_doc',
          chunks: chunks.map(c => ({
            ...c,
            metadata: {
              title: doc.title,
              tags: doc.tags ?? [],
              sourceFileName: asset.originalName,
            },
          })),
        })
      }
      else {
        await this.vectorService.deleteByDocument(ctx.tenantId, doc.id)
      }

      let extractedImageCount = doc.extractedImageCount
      if (extractImages) {
        await helpers.reportProgress(82, '正在从文档抽取图片至企业图库')
        const existingImages = await this.imageRepo.find({
          where: { tenantId: ctx.tenantId, sourceDocId: doc.id },
        })
        for (const oldImg of existingImages) {
          await this.vectorService.deleteByDocument(ctx.tenantId, oldImg.id)
          if (oldImg.fileAssetId) {
            await this.storageService.remove(oldImg.fileAssetId, ctx.tenantId).catch(() => undefined)
          }
        }
        if (existingImages.length > 0) {
          await this.imageRepo.softRemove(existingImages)
        }

        extractedImageCount = 0
        for (let i = 0; i < parsed.images.length; i++) {
          const img = parsed.images[i]
          const savedFile = await this.storageService.saveBuffer({
            tenantId: ctx.tenantId,
            category: 'kb_img',
            originalName: img.filename,
            mimeType: img.mimeType,
            buffer: img.buffer,
            bizType: 'kb_image',
            bizId: doc.id,
          })
          const imgTitle = `${doc.title}-图${i + 1}${path.extname(img.filename)}`
          const caption = `来源文档：${doc.title}（${img.filename}）`
          const savedImg = await this.imageRepo.save(
            this.imageRepo.create({
              tenantId: ctx.tenantId,
              categoryId: null,
              fileAssetId: savedFile.id,
              sourceDocId: doc.id,
              title: imgTitle.slice(0, 200),
              caption,
              tags: doc.tags ?? [],
              width: null,
              height: null,
              parseStatus: 'ready',
            }),
          )
          await this.vectorService.upsertDocumentChunks({
            tenantId: ctx.tenantId,
            documentId: savedImg.id,
            kbType: 'image_caption',
            chunks: [
              {
                chunkIndex: 0,
                headingPath: savedImg.title,
                content: `${savedImg.title} ${caption}`,
                metadata: { fileAssetId: savedImg.fileAssetId, sourceDocId: doc.id },
              },
            ],
          })
          extractedImageCount++
        }
      }

      doc.parseStatus = 'ready'
      doc.chunkCount = chunkCount
      doc.extractedImageCount = extractedImageCount
      doc.errorMessage = null
      await this.docRepo.save(doc)

      return {
        resultSummary: {
          documentId: doc.id,
          chunkCount,
          extractedImageCount,
        },
      }
    }
    catch (err) {
      const message = (err as Error)?.message ?? '文档解析失败'
      doc.parseStatus = 'failed'
      doc.errorMessage = message.slice(0, 1000)
      await this.docRepo.save(doc)
      throw err
    }
  }

  /** 解析产品手册/XLSX → LLM 结构化抽取多条产品 → 批量落库 kb_product 并写入向量索引 */
  async handleProductAiExtract(
    ctx: TenantJobContext<KbProductAiExtractPayload>,
    helpers: TaskExecutionHelpers,
  ): Promise<TaskHandlerResult> {
    const { fileAssetId, categoryId = null } = ctx.payload

    await helpers.reportProgress(15, '正在读取产品手册文件')
    const { asset, buffer } = await this.storageService.readBuffer(fileAssetId, ctx.tenantId)

    await helpers.reportProgress(35, '正在解析文件内容')
    const parsed = await this.docParser.parse({
      filename: asset.originalName,
      buffer,
      mimeType: asset.mimeType,
    })

    await helpers.reportProgress(60, '正在调用 AI 抽取结构化产品参数')
    const contextText = (parsed.markdown || parsed.plainText).slice(0, 16_000)
    const { data } = await this.llmService.generateStructuredJson<{ products?: ExtractedProductItem[] }>({
      tenantId: ctx.tenantId,
      messages: [
        {
          role: 'system',
          content: '你是招投标企业产品库结构化抽取专家。请严格输出 JSON：{"products":[{"name":"","productType":"","modelSpec":"","unit":"","brand":"","techParams":{"参数名":"参数值"},"description":""}]}。',
        },
        {
          role: 'user',
          content: `请从以下产品资料中抽取所有产品条目（最多 50 条）：\n\n${contextText}`,
        },
      ],
    })

    const rawItems = Array.isArray(data?.products) ? data.products.slice(0, 50) : []
    let importedCount = 0

    await helpers.reportProgress(80, `正在入库并索引 ${rawItems.length} 条产品`)
    for (const item of rawItems) {
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      if (!name)
        continue

      const techParams: Record<string, string> = {}
      if (item.techParams && typeof item.techParams === 'object') {
        for (const [k, v] of Object.entries(item.techParams)) {
          if (k.trim() && v !== undefined && v !== null)
            techParams[k.trim()] = String(v).trim()
        }
      }

      const saved = await this.productRepo.save(
        this.productRepo.create({
          tenantId: ctx.tenantId,
          categoryId,
          name: name.slice(0, 200),
          productType: typeof item.productType === 'string' ? item.productType.trim().slice(0, 100) : null,
          modelSpec: typeof item.modelSpec === 'string' ? item.modelSpec.trim().slice(0, 200) : null,
          unit: typeof item.unit === 'string' ? item.unit.trim().slice(0, 50) : null,
          brand: typeof item.brand === 'string' ? item.brand.trim().slice(0, 100) : null,
          techParams,
          description: typeof item.description === 'string' ? item.description.trim().slice(0, 2000) : null,
          sourceFileId: fileAssetId,
        }),
      )

      await this.vectorService.upsertDocumentChunks({
        tenantId: ctx.tenantId,
        documentId: saved.id,
        kbType: 'product',
        chunks: [
          {
            chunkIndex: 0,
            headingPath: saved.name,
            content: buildProductIndexText(saved),
            metadata: {
              brand: saved.brand,
              modelSpec: saved.modelSpec,
              productType: saved.productType,
              sourceFileId: fileAssetId,
            },
          },
        ],
      })
      importedCount++
    }

    return {
      resultSummary: { importedCount },
      actualCredits: 2,
    }
  }
}
