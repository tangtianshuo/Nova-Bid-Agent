import { describe, expect, it, jest } from '@jest/globals'
import type { Repository } from 'typeorm'

import { FileAssetEntity } from '../../infra/entities/file-asset.entity'
import type { TenantTaskService } from '../../infra/task/tenant-task.service'
import type { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import type { KbCategoryService } from '../category/kb-category.service'
import { KbProductEntity } from '../entities/kb-product.entity'
import { KbErrorCode } from '../error-codes'
import { KB_TASK_TYPES } from '../kb.constants'
import { KbProductService } from './kb-product.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'
const FILE_XLSX = '00000000-0000-4000-8000-0000000000d1'

describe('KbProductService（结构化产品库服务）', () => {
  it('create 保存产品并将结构化参数拼装文本写入 product 向量索引', async () => {
    const productRepo = {
      create: jest.fn((d: Partial<KbProductEntity>) => Object.assign(new KbProductEntity(), { id: 'prod-1', techParams: {}, ...d })),
      save: jest.fn((e: KbProductEntity) => Promise.resolve(e)),
    } as unknown as Repository<KbProductEntity>
    const upsertMock = jest.fn(() => Promise.resolve(1))
    const vectorService = {
      upsertDocumentChunks: upsertMock,
      deleteByDocument: jest.fn(() => Promise.resolve()),
    } as unknown as TenantVectorService

    const service = new KbProductService(
      productRepo,
      {} as Repository<FileAssetEntity>,
      { assertCategoryExists: jest.fn(() => Promise.resolve()) } as unknown as KbCategoryService,
      {} as TenantTaskService,
      vectorService,
    )

    const vo = await service.create({
      name: '智能变频水泵',
      brand: 'NovaTech',
      modelSpec: 'NB-55KW',
      unit: '台',
      techParams: { 额定功率: '55kW', 扬程: '48m' },
      description: '适用于市政给排水项目',
    }, TENANT_A)

    expect(vo.name).toBe('智能变频水泵')
    expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: TENANT_A,
      documentId: 'prod-1',
      kbType: 'product',
      chunks: [expect.objectContaining({
        content: expect.stringContaining('额定功率: 55kW'),
      })],
    }))
  })

  it('remove 软删产品并联动清理 product 向量索引', async () => {
    const prod = Object.assign(new KbProductEntity(), { id: 'prod-1', tenantId: TENANT_A, name: '水泵' })
    const softRemoveMock = jest.fn(() => Promise.resolve(prod))
    const productRepo = {
      findOne: jest.fn(() => Promise.resolve(prod)),
      softRemove: softRemoveMock,
    } as unknown as Repository<KbProductEntity>
    const deleteByDocMock = jest.fn(() => Promise.resolve())
    const vectorService = { deleteByDocument: deleteByDocMock } as unknown as TenantVectorService

    const service = new KbProductService(
      productRepo,
      {} as Repository<FileAssetEntity>,
      {} as KbCategoryService,
      {} as TenantTaskService,
      vectorService,
    )

    await service.remove('prod-1', TENANT_A)
    expect(softRemoveMock).toHaveBeenCalledWith(prod)
    expect(deleteByDocMock).toHaveBeenCalledWith(TENANT_A, 'prod-1')
  })

  it('aiImport 校验 fileAssetId 归属租户并提交 kb.product.ai_extract 异步任务', async () => {
    const fileRepo = {
      findOne: jest.fn((opts?: { where?: { id?: string, tenantId?: string } }) => {
        if (opts?.where?.id === FILE_XLSX && opts?.where?.tenantId === TENANT_A) {
          return Promise.resolve(Object.assign(new FileAssetEntity(), { id: FILE_XLSX, tenantId: TENANT_A, originalName: '设备清单.xlsx', status: 'ready' }))
        }
        return Promise.resolve(null)
      }),
    } as unknown as Repository<FileAssetEntity>
    const submitMock = jest.fn(() => Promise.resolve({ id: 'task-prod-1' }))
    const taskService = { submit: submitMock } as unknown as TenantTaskService

    const service = new KbProductService(
      {} as Repository<KbProductEntity>,
      fileRepo,
      { assertCategoryExists: jest.fn(() => Promise.resolve()) } as unknown as KbCategoryService,
      taskService,
      {} as TenantVectorService,
    )

    const res = await service.aiImport({ fileAssetId: FILE_XLSX }, TENANT_A)
    expect(res.taskId).toBe('task-prod-1')
    expect(submitMock).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: TENANT_A,
      taskType: KB_TASK_TYPES.PRODUCT_AI_EXTRACT,
      estimatedCredits: 2,
      payload: { fileAssetId: FILE_XLSX, categoryId: null },
    }))

    await expect(service.aiImport({ fileAssetId: FILE_XLSX }, '00000000-0000-4000-8000-0000000000b2'))
      .rejects.toMatchObject({ code: KbErrorCode.PRODUCT_FILE_INVALID.code })
  })
})
