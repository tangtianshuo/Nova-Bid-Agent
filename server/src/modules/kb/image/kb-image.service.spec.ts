import { describe, expect, it, jest } from '@jest/globals'
import type { Repository } from 'typeorm'

import { FileAssetEntity } from '../../infra/entities/file-asset.entity'
import type { TenantStorageService } from '../../infra/storage/tenant-storage.service'
import type { TenantTaskService } from '../../infra/task/tenant-task.service'
import type { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import type { KbCategoryService } from '../category/kb-category.service'
import { KbDocumentEntity } from '../entities/kb-document.entity'
import { KbImageEntity } from '../entities/kb-image.entity'
import { KbErrorCode } from '../error-codes'
import { KB_TASK_TYPES } from '../kb.constants'
import { KbImageService } from './kb-image.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'
const FILE_IMG = '00000000-0000-4000-8000-0000000000e1'

describe('KbImageService（企业图库服务）', () => {
  it('create 校验 fileAssetId 归属租户并同步写入 image_caption 向量索引', async () => {
    const images: KbImageEntity[] = []
    const imageRepo = {
      create: jest.fn((d: Partial<KbImageEntity>) => Object.assign(new KbImageEntity(), { id: 'img-1', tags: [], ...d })),
      save: jest.fn((e: KbImageEntity) => {
        images.push(e)
        return Promise.resolve(e)
      }),
    } as unknown as Repository<KbImageEntity>
    const fileRepo = {
      findOne: jest.fn((opts?: { where?: { id?: string, tenantId?: string } }) => {
        if (opts?.where?.id === FILE_IMG && opts?.where?.tenantId === TENANT_A) {
          return Promise.resolve(Object.assign(new FileAssetEntity(), { id: FILE_IMG, tenantId: TENANT_A, originalName: '现场总平图.png', status: 'ready' }))
        }
        return Promise.resolve(null)
      }),
    } as unknown as Repository<FileAssetEntity>
    const upsertMock = jest.fn(() => Promise.resolve(1))
    const vectorService = { upsertDocumentChunks: upsertMock } as unknown as TenantVectorService
    const storageService = {
      presignDownload: jest.fn(() => Promise.resolve({ downloadUrl: 'https://s3.local/img-1' })),
    } as unknown as TenantStorageService

    const service = new KbImageService(
      imageRepo,
      {} as Repository<KbDocumentEntity>,
      fileRepo,
      { assertCategoryExists: jest.fn(() => Promise.resolve()) } as unknown as KbCategoryService,
      storageService,
      {} as TenantTaskService,
      vectorService,
    )

    const vo = await service.create({ fileAssetId: FILE_IMG, title: '施工总平面图', caption: '一期主体结构施工总平面布置' }, TENANT_A)
    expect(vo.title).toBe('施工总平面图')
    expect(vo.previewUrl).toBe('https://s3.local/img-1')
    expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: TENANT_A,
      documentId: 'img-1',
      kbType: 'image_caption',
    }))

    await expect(service.create({ fileAssetId: FILE_IMG }, '00000000-0000-4000-8000-0000000000b2'))
      .rejects.toMatchObject({ code: KbErrorCode.IMAGE_FILE_INVALID.code })
  })

  it('update 修改图注后重新刷新 image_caption 向量，remove 删除并清理向量', async () => {
    const img = Object.assign(new KbImageEntity(), {
      id: 'img-1',
      tenantId: TENANT_A,
      fileAssetId: FILE_IMG,
      title: '旧标题',
      caption: '旧图注',
      tags: [],
    })
    const softRemoveMock = jest.fn(() => Promise.resolve(img))
    const imageRepo = {
      findOne: jest.fn(() => Promise.resolve(img)),
      save: jest.fn((e: KbImageEntity) => Promise.resolve(e)),
      softRemove: softRemoveMock,
    } as unknown as Repository<KbImageEntity>
    const upsertMock = jest.fn(() => Promise.resolve(1))
    const deleteByDocMock = jest.fn(() => Promise.resolve())
    const vectorService = {
      upsertDocumentChunks: upsertMock,
      deleteByDocument: deleteByDocMock,
    } as unknown as TenantVectorService
    const storageService = {
      presignDownload: jest.fn(() => Promise.resolve({ downloadUrl: 'https://s3.local/img-1' })),
    } as unknown as TenantStorageService

    const service = new KbImageService(
      imageRepo,
      {} as Repository<KbDocumentEntity>,
      {} as Repository<FileAssetEntity>,
      { assertCategoryExists: jest.fn(() => Promise.resolve()) } as unknown as KbCategoryService,
      storageService,
      {} as TenantTaskService,
      vectorService,
    )

    await service.update('img-1', { caption: '新图注：塔吊基础施工大样' }, TENANT_A)
    expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      documentId: 'img-1',
      kbType: 'image_caption',
    }))

    await service.remove('img-1', TENANT_A)
    expect(softRemoveMock).toHaveBeenCalledWith(img)
    expect(deleteByDocMock).toHaveBeenCalledWith(TENANT_A, 'img-1')
  })

  it('extractFromDoc 校验文档租户归属、防并发重入并更新文档 parseStatus 与 parseTaskId', async () => {
    const readyDoc = Object.assign(new KbDocumentEntity(), { id: 'doc-1', tenantId: TENANT_A, title: '方案', parseStatus: 'ready' })
    const pendingDoc = Object.assign(new KbDocumentEntity(), { id: 'doc-2', tenantId: TENANT_A, title: '排队中', parseStatus: 'pending' })
    const saveDocMock = jest.fn((e: KbDocumentEntity) => Promise.resolve(e))
    const docRepo = {
      findOne: jest.fn((opts?: { where?: { id?: string, tenantId?: string } }) => {
        if (opts?.where?.tenantId !== TENANT_A)
          return Promise.resolve(null)
        if (opts?.where?.id === 'doc-1')
          return Promise.resolve(readyDoc)
        if (opts?.where?.id === 'doc-2')
          return Promise.resolve(pendingDoc)
        return Promise.resolve(null)
      }),
      save: saveDocMock,
    } as unknown as Repository<KbDocumentEntity>
    const submitMock = jest.fn(() => Promise.resolve({ id: 'task-img-1' }))
    const taskService = { submit: submitMock } as unknown as TenantTaskService

    const service = new KbImageService(
      {} as Repository<KbImageEntity>,
      docRepo,
      {} as Repository<FileAssetEntity>,
      {} as KbCategoryService,
      {} as TenantStorageService,
      taskService,
      {} as TenantVectorService,
    )

    const res = await service.extractFromDoc({ documentId: 'doc-1' }, TENANT_A)
    expect(res.taskId).toBe('task-img-1')
    expect(readyDoc.parseStatus).toBe('pending')
    expect(readyDoc.parseTaskId).toBe('task-img-1')
    expect(saveDocMock).toHaveBeenCalledWith(readyDoc)
    expect(submitMock).toHaveBeenCalledWith(expect.objectContaining({
      taskType: KB_TASK_TYPES.DOCUMENT_PARSE,
      payload: { documentId: 'doc-1', extractImages: true },
    }))

    await expect(service.extractFromDoc({ documentId: 'doc-2' }, TENANT_A))
      .rejects.toMatchObject({ code: KbErrorCode.DOCUMENT_PARSING_IN_PROGRESS.code })
    await expect(service.extractFromDoc({ documentId: 'doc-1' }, '00000000-0000-4000-8000-0000000000b2'))
      .rejects.toMatchObject({ code: KbErrorCode.DOCUMENT_NOT_EXISTS.code })
  })
})
