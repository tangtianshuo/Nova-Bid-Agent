import { describe, expect, it, jest } from '@jest/globals'
import type { Repository } from 'typeorm'

import type { LlmService } from '../../infra/ai/llm.service'
import type { DocumentParserService } from '../../infra/doc/document-parser.service'
import type { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import type { TaskExecutionHelpers, TenantJobContext } from '../../infra/task/task.types'
import type { TenantTaskService } from '../../infra/task/tenant-task.service'
import type { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import { KbDocumentEntity } from '../entities/kb-document.entity'
import { KbImageEntity } from '../entities/kb-image.entity'
import { KbProductEntity } from '../entities/kb-product.entity'
import { KB_TASK_TYPES } from '../kb.constants'
import { KbTaskHandler } from './kb-task.handler'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'

function createHelpers(): TaskExecutionHelpers {
  return {
    reportProgress: jest.fn(() => Promise.resolve()),
    settlePartialCredits: jest.fn(() => Promise.resolve()),
  }
}

describe('KbTaskHandler（知识库 Worker 异步任务处理器）', () => {
  it('kb.document.parse 正常切片入向量库、清理旧抽图并自动抽图入 kb_image', async () => {
    const doc = Object.assign(new KbDocumentEntity(), {
      id: 'doc-1',
      tenantId: TENANT_A,
      categoryId: 'cat-doc',
      fileAssetId: 'file-1',
      title: '桥梁施工方案',
      parseStatus: 'pending',
      chunkCount: 0,
      extractedImageCount: 0,
    })
    const oldImage = Object.assign(new KbImageEntity(), {
      id: 'old-img-1',
      tenantId: TENANT_A,
      sourceDocId: 'doc-1',
      fileAssetId: 'old-file-1',
    })
    const savedImages: KbImageEntity[] = []

    const docRepo = {
      findOne: jest.fn(() => Promise.resolve(doc)),
      save: jest.fn((e: KbDocumentEntity) => Promise.resolve(e)),
    } as unknown as Repository<KbDocumentEntity>
    const imageRepo = {
      find: jest.fn(() => Promise.resolve([oldImage])),
      softRemove: jest.fn(() => Promise.resolve([oldImage])),
      create: jest.fn((d: Partial<KbImageEntity>) => Object.assign(new KbImageEntity(), { id: `img-${savedImages.length + 1}`, ...d })),
      save: jest.fn((e: KbImageEntity) => {
        savedImages.push(e)
        return Promise.resolve(e)
      }),
    } as unknown as Repository<KbImageEntity>
    const productRepo = {} as unknown as Repository<KbProductEntity>

    const removeStorageMock = jest.fn(() => Promise.resolve())
    const storageService = {
      readBuffer: jest.fn(() => Promise.resolve({
        asset: { id: 'file-1', originalName: 'bridge.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
        buffer: Buffer.from('mock-docx'),
      })),
      saveBuffer: jest.fn(() => Promise.resolve({ id: 'img-file-1' })),
      remove: removeStorageMock,
    } as unknown as TenantStorageService

    const docParser = {
      parse: jest.fn(() => Promise.resolve({
        markdown: '# 第一章\n\n桥梁施工工艺说明',
        plainText: '第一章 桥梁施工工艺说明',
        tables: [],
        images: [{ filename: 'image1.png', mimeType: 'image/png', buffer: Buffer.from('png') }],
      })),
      chunkMarkdownText: jest.fn(() => [{ chunkIndex: 0, headingPath: '第一章', content: '桥梁施工工艺说明', tokenCount: 8 }]),
    } as unknown as DocumentParserService

    const upsertMock = jest.fn(() => Promise.resolve(1))
    const deleteByDocMock = jest.fn(() => Promise.resolve())
    const vectorService = {
      upsertDocumentChunks: upsertMock,
      deleteByDocument: deleteByDocMock,
    } as unknown as TenantVectorService

    const taskService = { registerHandler: jest.fn() } as unknown as TenantTaskService
    const llmService = {} as unknown as LlmService

    const handler = new KbTaskHandler(docRepo, imageRepo, productRepo, storageService, docParser, vectorService, taskService, llmService)
    const ctx: TenantJobContext<{ documentId: string, extractImages?: boolean }> = {
      taskId: 't-1',
      tenantId: TENANT_A,
      operatorId: 'u-1',
      planTier: 'pro',
      taskType: KB_TASK_TYPES.DOCUMENT_PARSE,
      payload: { documentId: 'doc-1', extractImages: true },
      traceId: 'trace-1',
    }

    const res = await handler.handleDocumentParse(ctx, createHelpers())
    expect(doc.parseStatus).toBe('ready')
    expect(doc.chunkCount).toBe(1)
    expect(doc.extractedImageCount).toBe(1)
    expect(deleteByDocMock).toHaveBeenCalledWith(TENANT_A, 'old-img-1')
    expect(removeStorageMock).toHaveBeenCalledWith('old-file-1', TENANT_A)
    expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: TENANT_A,
      documentId: 'doc-1',
      kbType: 'tech_doc',
    }))
    expect(savedImages).toHaveLength(1)
    expect(res.resultSummary).toEqual({ documentId: 'doc-1', chunkCount: 1, extractedImageCount: 1 })
  })

  it('kb.document.parse 解析失败时先将 parseStatus 置为 failed 并记录 errorMessage 后再抛错', async () => {
    const doc = Object.assign(new KbDocumentEntity(), {
      id: 'doc-fail',
      tenantId: TENANT_A,
      fileAssetId: 'file-bad',
      title: '损坏文档',
      parseStatus: 'pending',
    })
    const docRepo = {
      findOne: jest.fn(() => Promise.resolve(doc)),
      save: jest.fn((e: KbDocumentEntity) => Promise.resolve(e)),
    } as unknown as Repository<KbDocumentEntity>
    const storageService = {
      readBuffer: jest.fn(() => Promise.resolve({
        asset: { id: 'file-bad', originalName: 'bad.docx', mimeType: 'application/octet-stream' },
        buffer: Buffer.from('bad'),
      })),
    } as unknown as TenantStorageService
    const docParser = {
      parse: jest.fn(() => Promise.reject(new Error('无效的 DOCX 文档'))),
    } as unknown as DocumentParserService

    const handler = new KbTaskHandler(
      docRepo,
      {} as Repository<KbImageEntity>,
      {} as Repository<KbProductEntity>,
      storageService,
      docParser,
      {} as TenantVectorService,
      { registerHandler: jest.fn() } as unknown as TenantTaskService,
      {} as LlmService,
    )

    const ctx: TenantJobContext<{ documentId: string }> = {
      taskId: 't-fail',
      tenantId: TENANT_A,
      operatorId: 'u-1',
      planTier: 'basic',
      taskType: KB_TASK_TYPES.DOCUMENT_PARSE,
      payload: { documentId: 'doc-fail' },
      traceId: 'trace-fail',
    }

    await expect(handler.handleDocumentParse(ctx, createHelpers())).rejects.toThrow('无效的 DOCX 文档')
    expect(doc.parseStatus).toBe('failed')
    expect(doc.errorMessage).toContain('无效的 DOCX 文档')
  })

  it('kb.product.ai_extract 从文件抽取结构化产品列表批量入库并写入 product 向量索引', async () => {
    const savedProducts: KbProductEntity[] = []
    const productRepo = {
      create: jest.fn((d: Partial<KbProductEntity>) => Object.assign(new KbProductEntity(), { id: `prod-${savedProducts.length + 1}`, ...d })),
      save: jest.fn((e: KbProductEntity) => {
        savedProducts.push(e)
        return Promise.resolve(e)
      }),
    } as unknown as Repository<KbProductEntity>
    const storageService = {
      readBuffer: jest.fn(() => Promise.resolve({
        asset: { id: 'file-p1', originalName: 'products.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
        buffer: Buffer.from('mock-xlsx'),
      })),
    } as unknown as TenantStorageService
    const docParser = {
      parse: jest.fn(() => Promise.resolve({
        markdown: '## 设备表\n| 名称 | 型号 |\n| --- | --- |\n| 离心风机 | CF-200 |',
        plainText: '离心风机 CF-200',
        tables: [],
        images: [],
      })),
    } as unknown as DocumentParserService
    const llmService = {
      generateStructuredJson: jest.fn(() => Promise.resolve({
        data: {
          products: [
            {
              name: '离心风机',
              productType: '暖通设备',
              modelSpec: 'CF-200',
              unit: '台',
              brand: 'NovaAir',
              techParams: { 风量: '12000m3/h' },
              description: '低噪消防排烟离心风机',
            },
          ],
        },
        usage: { promptTokens: 50, completionTokens: 40, totalTokens: 90 },
        model: 'gpt-4o-mini',
      })),
    } as unknown as LlmService
    const upsertMock = jest.fn(() => Promise.resolve(1))
    const vectorService = {
      upsertDocumentChunks: upsertMock,
    } as unknown as TenantVectorService

    const handler = new KbTaskHandler(
      {} as Repository<KbDocumentEntity>,
      {} as Repository<KbImageEntity>,
      productRepo,
      storageService,
      docParser,
      vectorService,
      { registerHandler: jest.fn() } as unknown as TenantTaskService,
      llmService,
    )

    const ctx: TenantJobContext<{ fileAssetId: string, categoryId?: string | null }> = {
      taskId: 't-prod',
      tenantId: TENANT_A,
      operatorId: 'u-1',
      planTier: 'pro',
      taskType: KB_TASK_TYPES.PRODUCT_AI_EXTRACT,
      payload: { fileAssetId: 'file-p1', categoryId: 'cat-p1' },
      traceId: 'trace-prod',
    }

    const res = await handler.handleProductAiExtract(ctx, createHelpers())
    expect(savedProducts).toHaveLength(1)
    expect(savedProducts[0].name).toBe('离心风机')
    expect(savedProducts[0].sourceFileId).toBe('file-p1')
    expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: TENANT_A,
      documentId: 'prod-1',
      kbType: 'product',
    }))
    expect(res.resultSummary).toEqual({ importedCount: 1 })
    expect(res.actualCredits).toBe(2)
  })
})
