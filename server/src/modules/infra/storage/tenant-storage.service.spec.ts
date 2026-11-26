import { describe, expect, it, jest } from '@jest/globals'
import type { EntityManager, Repository } from 'typeorm'

import { BusinessError } from '../../../common/exceptions/business-error'
import type { EntitlementService } from '../../tenant/entitlement/entitlement.service'
import { FileAssetEntity } from '../entities/file-asset.entity'
import { StorageUsageEntity } from '../entities/storage-usage.entity'
import { InfraErrorCode } from '../error-codes'
import type { IS3StorageAdapter } from './s3-storage.adapter'
import { TenantStorageService } from './tenant-storage.service'

function createInMemoryHarness(maxStorageMb: number) {
  const files = new Map<string, FileAssetEntity>()
  const usages = new Map<string, StorageUsageEntity>()
  let idCounter = 0

  const manager = {
    query: jest.fn(() => Promise.resolve([])),
    create: jest.fn((EntityCls: unknown, partial: Record<string, unknown>) => {
      if (EntityCls === FileAssetEntity) {
        return Object.assign(new FileAssetEntity(), partial)
      }
      return Object.assign(new StorageUsageEntity(), partial)
    }),
    findOne: jest.fn((EntityCls: unknown, opts: { where: Record<string, unknown> }) => {
      if (EntityCls === StorageUsageEntity) {
        return Promise.resolve(usages.get(opts.where.tenantId as string) ?? null)
      }
      const id = opts.where.id as string
      const tenantId = opts.where.tenantId as string
      const item = files.get(id)
      if (!item || item.deletedAt || (tenantId && item.tenantId !== tenantId))
        return Promise.resolve(null)
      return Promise.resolve(item)
    }),
    save: jest.fn((EntityCls: unknown, entity: unknown) => {
      if (EntityCls === StorageUsageEntity) {
        const u = entity as StorageUsageEntity
        usages.set(u.tenantId, u)
        return Promise.resolve(u)
      }
      const f = entity as FileAssetEntity
      if (!f.id) {
        idCounter += 1
        f.id = `00000000-0000-4000-8000-${String(idCounter).padStart(12, '0')}`
        f.createTime = new Date()
      }
      files.set(f.id, f)
      return Promise.resolve(f)
    }),
    softRemove: jest.fn((_EntityCls: unknown, entity: FileAssetEntity) => {
      entity.deletedAt = new Date()
      files.set(entity.id, entity)
      return Promise.resolve(entity)
    }),
    transaction: <T>(cb: (m: EntityManager) => Promise<T>) => cb(manager as unknown as EntityManager),
  }

  const fileRepo = {
    manager,
    findOne: jest.fn((opts: { where: Record<string, unknown> }) => manager.findOne(FileAssetEntity, opts)),
    findAndCount: jest.fn(() => Promise.resolve([[...files.values()].filter(f => !f.deletedAt && f.status === 'ready'), files.size])),
    find: jest.fn(() => Promise.resolve([...files.values()].filter(f => !f.deletedAt && f.status === 'uploading'))),
  } as unknown as Repository<FileAssetEntity>

  const usageRepo = {
    findOne: jest.fn((opts: { where: { tenantId: string } }) => Promise.resolve(usages.get(opts.where.tenantId) ?? null)),
  } as unknown as Repository<StorageUsageEntity>

  const entitlementService = {
    getQuotas: jest.fn(() => Promise.resolve({
      maxUsers: 10,
      maxDepts: 5,
      maxStorageMb,
      creditsPerPeriod: 1000,
      featureApi: false,
      featureSso: false,
      featureExport: true,
      featureBranding: false,
    })),
  } as unknown as EntitlementService

  const uploadedObjects = new Map<string, number>()
  const s3Adapter: IS3StorageAdapter = {
    getBucket: () => 'nova-bid-test',
    getPresignExpiresSec: () => 900,
    presignPutObject: jest.fn(({ key }: { key: string }) => Promise.resolve(`https://s3.test/put/${key}`)),
    presignGetObject: jest.fn(({ key }: { key: string }) => Promise.resolve(`https://s3.test/get/${key}`)),
    headObject: jest.fn((key: string) => {
      const len = uploadedObjects.get(key)
      return Promise.resolve(len !== undefined ? { exists: true, contentLength: len } : { exists: false, contentLength: 0 })
    }),
    deleteObject: jest.fn((key: string) => {
      uploadedObjects.delete(key)
      return Promise.resolve()
    }),
    putObjectBuffer: jest.fn(({ key, body }: { key: string, body: Buffer }) => {
      uploadedObjects.set(key, body.byteLength)
      return Promise.resolve()
    }),
    getObjectBuffer: jest.fn(() => Promise.resolve(Buffer.from('mock'))),
  }

  const service = new TenantStorageService(fileRepo, usageRepo, entitlementService, s3Adapter)
  return { service, uploadedObjects, s3Adapter, usages }
}

describe('TenantStorageService', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111'
  const tenantB = '22222222-2222-4222-8222-222222222222'

  it('完成预签名上传 → 确认落库 → 安全下载 → 软删回收容量全链路，并强制租户前缀与跨租户隔离', async () => {
    const { service, uploadedObjects } = createInMemoryHarness(10)

    const presigned = await service.presignUpload({
      category: 'tender',
      originalName: '../../恶意路径/招标文件.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2 * 1024 * 1024,
    }, tenantA)

    expect(presigned.objectKey.startsWith(`${tenantA}/tender/`)).toBe(true)
    expect(presigned.objectKey.endsWith('.pdf')).toBe(true)

    let usage = await service.getUsage(tenantA)
    expect(usage.reservedBytes).toBe(2 * 1024 * 1024)
    expect(usage.usedBytes).toBe(0)

    uploadedObjects.set(presigned.objectKey, 2 * 1024 * 1024)
    const confirmed = await service.confirmUpload(presigned.fileId, tenantA)
    expect(confirmed.status).toBe('ready')
    expect(confirmed.originalName).toBe('招标文件.pdf')

    usage = await service.getUsage(tenantA)
    expect(usage.reservedBytes).toBe(0)
    expect(usage.usedBytes).toBe(2 * 1024 * 1024)
    expect(usage.fileCount).toBe(1)

    const dl = await service.presignDownload(presigned.fileId, tenantA)
    expect(dl.downloadUrl).toContain(presigned.objectKey)

    await expect(service.presignDownload(presigned.fileId, tenantB)).rejects.toMatchObject({
      code: InfraErrorCode.FILE_NOT_EXISTS.code,
    })

    await service.remove(presigned.fileId, tenantA)
    usage = await service.getUsage(tenantA)
    expect(usage.usedBytes).toBe(0)
    expect(usage.fileCount).toBe(0)
  })

  it('超过 Plan.max_storage_mb 配额时拒绝签发上传 URL', async () => {
    const { service } = createInMemoryHarness(5)

    await service.presignUpload({
      category: 'kb_doc',
      originalName: 'doc1.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: 4 * 1024 * 1024,
    }, tenantA)

    await expect(
      service.presignUpload({
        category: 'kb_doc',
        originalName: 'doc2.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: 2 * 1024 * 1024,
      }, tenantA),
    ).rejects.toBeInstanceOf(BusinessError)

    await expect(
      service.presignUpload({
        category: 'kb_doc',
        originalName: 'doc2.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: 2 * 1024 * 1024,
      }, tenantA),
    ).rejects.toMatchObject({
      code: InfraErrorCode.STORAGE_QUOTA_EXCEEDED.code,
    })
  })

  it('不支持的文件扩展名应直接拒绝', async () => {
    const { service } = createInMemoryHarness(100)
    await expect(
      service.presignUpload({
        category: 'temp',
        originalName: 'evil.sh',
        mimeType: 'application/x-sh',
        sizeBytes: 128,
      }, tenantA),
    ).rejects.toMatchObject({
      code: InfraErrorCode.FILE_TYPE_NOT_ALLOWED.code,
    })
  })
})
