import { describe, expect, it, jest } from '@jest/globals'
import type { Repository } from 'typeorm'

import { FileAssetEntity } from '../../infra/entities/file-asset.entity'
import { KbChunkEmbeddingEntity } from '../../infra/entities/kb-chunk-embedding.entity'
import type { TenantTaskService } from '../../infra/task/tenant-task.service'
import type { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import type { KbCategoryService } from '../category/kb-category.service'
import { KbDocumentEntity } from '../entities/kb-document.entity'
import { KbErrorCode } from '../error-codes'
import { KB_TASK_TYPES } from '../kb.constants'
import { KbDocumentService } from './kb-document.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'
const FILE_A = '00000000-0000-4000-8000-0000000000f1'

describe('KbDocumentService（企业文档素材服务）', () => {
  it('create 校验 fileAssetId 归属当前租户且就绪，落库后提交 kb.document.parse 任务', async () => {
    const docs: KbDocumentEntity[] = []
    const docRepo = {
      create: jest.fn((data: Partial<KbDocumentEntity>) => Object.assign(new KbDocumentEntity(), { id: 'doc-1', chunkCount: 0, extractedImageCount: 0, tags: [], ...data })),
      save: jest.fn((entity: KbDocumentEntity) => {
        const idx = docs.findIndex(d => d.id === entity.id)
        if (idx >= 0)
          docs[idx] = entity
        else
          docs.push(entity)
        return Promise.resolve(entity)
      }),
    } as unknown as Repository<KbDocumentEntity>

    const fileRepo = {
      findOne: jest.fn((opts?: { where?: { id?: string, tenantId?: string } }) => {
        if (opts?.where?.id === FILE_A && opts?.where?.tenantId === TENANT_A) {
          return Promise.resolve(Object.assign(new FileAssetEntity(), {
            id: FILE_A,
            tenantId: TENANT_A,
            originalName: '施工组织设计.docx',
            status: 'ready',
          }))
        }
        return Promise.resolve(null)
      }),
    } as unknown as Repository<FileAssetEntity>

    const chunkRepo = {} as unknown as Repository<KbChunkEmbeddingEntity>
    const categoryService = { assertCategoryExists: jest.fn(() => Promise.resolve()) } as unknown as KbCategoryService
    const submitMock = jest.fn(() => Promise.resolve({ id: 'task-100' }))
    const taskService = { submit: submitMock } as unknown as TenantTaskService
    const vectorService = { deleteByDocument: jest.fn(() => Promise.resolve()) } as unknown as TenantVectorService

    const service = new KbDocumentService(docRepo, fileRepo, chunkRepo, categoryService, taskService, vectorService)

    const vo = await service.create({ fileAssetId: FILE_A, extractImages: true }, TENANT_A)
    expect(vo.title).toBe('施工组织设计')
    expect(vo.parseTaskId).toBe('task-100')
    expect(submitMock).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: TENANT_A,
      taskType: KB_TASK_TYPES.DOCUMENT_PARSE,
      payload: { documentId: 'doc-1', extractImages: true },
    }))

    await expect(service.create({ fileAssetId: FILE_A }, '00000000-0000-4000-8000-0000000000b2'))
      .rejects.toMatchObject({ code: KbErrorCode.DOCUMENT_FILE_INVALID.code })
  })

  it('remove 软删文档并联动清理 TenantVectorService 切片', async () => {
    const doc = Object.assign(new KbDocumentEntity(), { id: 'doc-1', tenantId: TENANT_A, title: '方案' })
    const softRemoveMock = jest.fn(() => Promise.resolve(doc))
    const docRepo = {
      findOne: jest.fn(() => Promise.resolve(doc)),
      softRemove: softRemoveMock,
    } as unknown as Repository<KbDocumentEntity>
    const deleteByDocMock = jest.fn(() => Promise.resolve())
    const vectorService = { deleteByDocument: deleteByDocMock } as unknown as TenantVectorService

    const service = new KbDocumentService(
      docRepo,
      {} as Repository<FileAssetEntity>,
      {} as Repository<KbChunkEmbeddingEntity>,
      {} as KbCategoryService,
      {} as TenantTaskService,
      vectorService,
    )

    await service.remove('doc-1', TENANT_A)
    expect(softRemoveMock).toHaveBeenCalledWith(doc)
    expect(deleteByDocMock).toHaveBeenCalledWith(TENANT_A, 'doc-1')
  })

  it('getChunks 仅查询当前租户该文档切片并按 chunkIndex 升序返回', async () => {
    const doc = Object.assign(new KbDocumentEntity(), { id: 'doc-1', tenantId: TENANT_A, title: '方案' })
    const docRepo = { findOne: jest.fn(() => Promise.resolve(doc)) } as unknown as Repository<KbDocumentEntity>
    const findChunksMock = jest.fn(() => Promise.resolve([
      Object.assign(new KbChunkEmbeddingEntity(), { id: 'ch-1', chunkIndex: 0, headingPath: '第一章', content: '内容A', tokenCount: 10 }),
    ]))
    const chunkRepo = { find: findChunksMock } as unknown as Repository<KbChunkEmbeddingEntity>

    const service = new KbDocumentService(
      docRepo,
      {} as Repository<FileAssetEntity>,
      chunkRepo,
      {} as KbCategoryService,
      {} as TenantTaskService,
      {} as TenantVectorService,
    )

    const chunks = await service.getChunks('doc-1', TENANT_A)
    expect(chunks).toHaveLength(1)
    expect(chunks[0].headingPath).toBe('第一章')
    expect(findChunksMock).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: TENANT_A, documentId: 'doc-1' },
      order: { chunkIndex: 'ASC' },
    }))
  })

  it('reparse 在文档处于 pending 或 parsing 状态时拒绝重复提交', async () => {
    const pendingDoc = Object.assign(new KbDocumentEntity(), {
      id: 'doc-pending',
      tenantId: TENANT_A,
      parseStatus: 'pending',
    })
    const docRepo = { findOne: jest.fn(() => Promise.resolve(pendingDoc)) } as unknown as Repository<KbDocumentEntity>
    const service = new KbDocumentService(
      docRepo,
      {} as Repository<FileAssetEntity>,
      {} as Repository<KbChunkEmbeddingEntity>,
      {} as KbCategoryService,
      {} as TenantTaskService,
      {} as TenantVectorService,
    )

    await expect(service.reparse('doc-pending', { extractImages: true }, TENANT_A))
      .rejects.toMatchObject({ code: KbErrorCode.DOCUMENT_PARSING_IN_PROGRESS.code })
  })
})
