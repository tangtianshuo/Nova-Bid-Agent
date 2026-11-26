import { afterAll, beforeAll, describe, expect, it } from '@jest/globals'
import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm'
import type { Server } from 'node:http'
import request from 'supertest'

import { AppModule } from '../src/app.module'
import { dataSourceStub } from './support/data-source-stub'
import { PLATFORM_TENANT_ID } from '../src/common/constants/tenant.constants'
import type { ApiResponse } from '../src/common/interfaces/api-response.interface'
import { AsyncTaskEntity } from '../src/modules/infra/entities/async-task.entity'
import { FileAssetEntity } from '../src/modules/infra/entities/file-asset.entity'
import { StorageUsageEntity } from '../src/modules/infra/entities/storage-usage.entity'
import { InfraErrorCode } from '../src/modules/infra/error-codes'
import { INFRA_PERMISSION_CODES } from '../src/modules/infra/permissions'
import type { StoragePresignUploadVo, StorageUsageVo } from '../src/modules/infra/storage/dto/storage.dto'
import { S3_STORAGE_ADAPTER, type IS3StorageAdapter } from '../src/modules/infra/storage/s3-storage.adapter'
import { LoginLogEntity } from '../src/modules/system/entities/login-log.entity'
import { OperateLogEntity } from '../src/modules/system/entities/operate-log.entity'
import { RolePermissionEntity } from '../src/modules/system/entities/role-permission.entity'
import { RoleEntity } from '../src/modules/system/entities/role.entity'
import { UserRoleEntity } from '../src/modules/system/entities/user-role.entity'
import { UserEntity } from '../src/modules/system/entities/user.entity'
import type { TenantConfigVo } from '../src/modules/tenant/config/dto/tenant-config.dto'
import { SubscriptionEntity } from '../src/modules/tenant/entities/subscription.entity'
import { TenantConfigEntity } from '../src/modules/tenant/entities/tenant-config.entity'
import { TenantEntity } from '../src/modules/tenant/entities/tenant.entity'
import { TENANT_PERMISSION_CODES } from '../src/modules/tenant/permissions'

process.env.SIGNATURE_ENABLED = 'false'
process.env.JWT_SECRET = 'e2e-infra-secret-key-at-least-32bytes'

const PASSWORD_HASH = '$2a$10$8yeFDSyUDUfl4SwuLGEah.XGaPS4uQLJb53EwXiCqXjUyxFKFAkLC'
const TENANT_A = '00000000-0000-4000-8000-0000000000c1'
const TENANT_B = '00000000-0000-4000-8000-0000000000c2'
const USER_A = '00000000-0000-4000-8000-0000000000c3'
const USER_B = '00000000-0000-4000-8000-0000000000c4'
const ROLE_A = '00000000-0000-4000-8000-0000000000c5'
const ROLE_B = '00000000-0000-4000-8000-0000000000c6'

const tenants: Partial<TenantEntity>[] = [
  { id: PLATFORM_TENANT_ID, code: 'platform', name: '平台租户', tenantType: 'enterprise', status: true, isPlatform: true },
  { id: TENANT_A, code: 'infra_a', name: '甲租户', tenantType: 'enterprise', status: true, isPlatform: false },
  { id: TENANT_B, code: 'infra_b', name: '乙租户', tenantType: 'enterprise', status: true, isPlatform: false },
]

const subscriptions: SubscriptionEntity[] = [
  Object.assign(new SubscriptionEntity(), {
    id: 'sub-a',
    tenantId: TENANT_A,
    planId: 'p1',
    planName: '基础版',
    tierCode: 'basic',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 10, maxDepts: 10, maxStorageMb: 5, creditsPerPeriod: 100, featureApi: true, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: new Date('2099-01-01T00:00:00.000Z'),
  }),
  Object.assign(new SubscriptionEntity(), {
    id: 'sub-b',
    tenantId: TENANT_B,
    planId: 'p1',
    planName: '基础版',
    tierCode: 'basic',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 10, maxDepts: 10, maxStorageMb: 5, creditsPerPeriod: 100, featureApi: true, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: new Date('2099-01-01T00:00:00.000Z'),
  }),
]

const users: Partial<UserEntity>[] = [
  { id: USER_A, tenantId: TENANT_A, username: 'infra_user_a', nickname: '甲成员', password: PASSWORD_HASH, status: true },
  { id: USER_B, tenantId: TENANT_B, username: 'infra_user_b', nickname: '乙成员', password: PASSWORD_HASH, status: true },
]

const roles: Partial<RoleEntity>[] = [
  { id: ROLE_A, tenantId: TENANT_A, code: 'tenant_admin', name: '甲管', status: true },
  { id: ROLE_B, tenantId: TENANT_B, code: 'tenant_admin', name: '乙管', status: true },
]

const userRoles = [
  { userId: USER_A, roleId: ROLE_A },
  { userId: USER_B, roleId: ROLE_B },
]

const rolePermissions = [ROLE_A, ROLE_B].flatMap(roleId => [
  { roleId, permission: INFRA_PERMISSION_CODES.STORAGE_QUERY },
  { roleId, permission: INFRA_PERMISSION_CODES.STORAGE_UPLOAD },
  { roleId, permission: INFRA_PERMISSION_CODES.STORAGE_DELETE },
  { roleId, permission: INFRA_PERMISSION_CODES.TASK_QUERY },
  { roleId, permission: INFRA_PERMISSION_CODES.TASK_CANCEL },
  { roleId, permission: TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF },
])

describe('Infra & TenantConfig HTTP 隔离闭环 (e2e)', () => {
  let app: INestApplication
  let server: Server
  let tokenA: string
  let tokenB: string

  const files = new Map<string, FileAssetEntity>()
  const usages = new Map<string, StorageUsageEntity>()
  const configs = new Map<string, TenantConfigEntity>()
  const s3Objects = new Map<string, number>()
  let seq = 0

  beforeAll(async () => {
    const fileManager = {
      query: () => Promise.resolve([]),
      create: (Cls: unknown, partial: Record<string, unknown>) =>
        Cls === StorageUsageEntity ? Object.assign(new StorageUsageEntity(), partial) : Object.assign(new FileAssetEntity(), partial),
      findOne: (Cls: unknown, opts: { where: Record<string, unknown> }) => {
        if (Cls === StorageUsageEntity)
          return Promise.resolve(usages.get(opts.where.tenantId as string) ?? null)
        const item = files.get(opts.where.id as string)
        if (!item || item.deletedAt || item.tenantId !== opts.where.tenantId)
          return Promise.resolve(null)
        return Promise.resolve(item)
      },
      save: (Cls: unknown, entity: unknown) => {
        if (Cls === StorageUsageEntity) {
          const u = entity as StorageUsageEntity
          usages.set(u.tenantId, u)
          return Promise.resolve(u)
        }
        const f = entity as FileAssetEntity
        if (!f.id) {
          seq += 1
          f.id = `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`
          f.createTime = new Date()
        }
        files.set(f.id, f)
        return Promise.resolve(f)
      },
      softRemove: (_Cls: unknown, entity: FileAssetEntity) => {
        entity.deletedAt = new Date()
        return Promise.resolve(entity)
      },
      transaction: <T>(cb: (m: unknown) => Promise<T>) => cb(fileManager),
    }

    const s3Stub: IS3StorageAdapter = {
      getBucket: () => 'e2e-bucket',
      getPresignExpiresSec: () => 900,
      presignPutObject: ({ key }) => Promise.resolve(`https://s3.e2e/put/${key}`),
      presignGetObject: ({ key }) => Promise.resolve(`https://s3.e2e/get/${key}`),
      headObject: key => Promise.resolve(
        s3Objects.has(key) ? { exists: true, contentLength: s3Objects.get(key)! } : { exists: false, contentLength: 0 },
      ),
      deleteObject: (key) => {
        s3Objects.delete(key)
        return Promise.resolve()
      },
      putObjectBuffer: ({ key, body }) => {
        s3Objects.set(key, body.byteLength)
        return Promise.resolve()
      },
      getObjectBuffer: () => Promise.resolve(Buffer.alloc(0)),
    }

    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getDataSourceToken())
      .useValue(dataSourceStub)
      .overrideProvider(S3_STORAGE_ADAPTER)
      .useValue(s3Stub)
      .overrideProvider(getRepositoryToken(TenantEntity))
      .useValue({ findOne: ({ where }: { where: { id?: string } }) => Promise.resolve(tenants.find(t => t.id === where.id) ?? null) })
      .overrideProvider(getRepositoryToken(SubscriptionEntity))
      .useValue({ findOne: ({ where }: { where: { tenantId?: string } }) => Promise.resolve(subscriptions.find(s => s.tenantId === where.tenantId) ?? null) })
      .overrideProvider(getRepositoryToken(UserEntity))
      .useValue({
        findOne: ({ where }: { where: { id?: string, username?: string } }) => Promise.resolve(
          users.find(u => Boolean(where.id && u.id === where.id) || Boolean(where.username && u.username === where.username)) ?? null,
        ),
      })
      .overrideProvider(getRepositoryToken(RoleEntity))
      .useValue({ find: ({ where }: { where: { tenantId?: string } }) => Promise.resolve(roles.filter(r => !where.tenantId || r.tenantId === where.tenantId)) })
      .overrideProvider(getRepositoryToken(UserRoleEntity))
      .useValue({ find: ({ where }: { where: { userId?: string } }) => Promise.resolve(userRoles.filter(ur => ur.userId === where.userId)) })
      .overrideProvider(getRepositoryToken(RolePermissionEntity))
      .useValue({
        find: ({ where }: { where: { roleId?: { _value?: string[] } } }) => {
          const ids = where.roleId?._value ?? []
          return Promise.resolve(rolePermissions.filter(rp => ids.includes(rp.roleId)))
        },
      })
      .overrideProvider(getRepositoryToken(FileAssetEntity))
      .useValue({
        manager: fileManager,
        findOne: (opts: { where: Record<string, unknown> }) => fileManager.findOne(FileAssetEntity, opts),
        findAndCount: ({ where }: { where: { tenantId: string } }) => {
          const list = [...files.values()].filter(f => !f.deletedAt && f.tenantId === where.tenantId && f.status === 'ready')
          return Promise.resolve([list, list.length])
        },
      })
      .overrideProvider(getRepositoryToken(StorageUsageEntity))
      .useValue({
        findOne: ({ where }: { where: { tenantId: string } }) => Promise.resolve(usages.get(where.tenantId) ?? null),
      })
      .overrideProvider(getRepositoryToken(AsyncTaskEntity))
      .useValue({
        findAndCount: () => Promise.resolve([[], 0]),
      })
      .overrideProvider(getRepositoryToken(TenantConfigEntity))
      .useValue({
        create: (p: Partial<TenantConfigEntity>) => Object.assign(new TenantConfigEntity(), p),
        save: (e: TenantConfigEntity) => {
          if (!e.id) {
            seq += 1
            e.id = `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`
          }
          e.updateTime = new Date()
          configs.set(`${e.tenantId}:${e.configKey}`, e)
          return Promise.resolve(e)
        },
        findOne: ({ where }: { where: { tenantId: string, configKey: string } }) => {
          const item = configs.get(`${where.tenantId}:${where.configKey}`)
          return Promise.resolve(item && !item.deletedAt ? item : null)
        },
        find: ({ where }: { where: { tenantId: string } }) => Promise.resolve(
          [...configs.values()].filter(c => !c.deletedAt && c.tenantId === where.tenantId),
        ),
        softRemove: (e: TenantConfigEntity) => {
          e.deletedAt = new Date()
          return Promise.resolve(e)
        },
      })
      .overrideProvider(getRepositoryToken(LoginLogEntity))
      .useValue({ save: () => Promise.resolve() })
      .overrideProvider(getRepositoryToken(OperateLogEntity))
      .useValue({ save: () => Promise.resolve() })
      .compile()

    app = moduleFixture.createNestApplication({ rawBody: true })
    app.setGlobalPrefix('api')
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
    await app.init()
    server = app.getHttpServer() as Server

    const loginA = await request(server).post('/api/system/auth/login').send({ username: 'infra_user_a', password: 'admin123' })
    const loginB = await request(server).post('/api/system/auth/login').send({ username: 'infra_user_b', password: 'admin123' })
    tokenA = (loginA.body as ApiResponse<{ token: string }>).data!.token
    tokenB = (loginB.body as ApiResponse<{ token: string }>).data!.token
  })

  afterAll(async () => {
    await app.close()
  })

  it('S3 预签名上传/确认/下载与容量配额拦截应严格按租户隔离', async () => {
    // 1. 甲租户申请上传 3MB 文件（配额 5MB）
    const res1 = await request(server)
      .post('/api/infra/storage/presign-upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ category: 'tender', originalName: '招标.pdf', mimeType: 'application/pdf', sizeBytes: 3 * 1024 * 1024 })
      .expect(200)
    const uploadA = (res1.body as ApiResponse<StoragePresignUploadVo>).data!
    expect(uploadA.objectKey.startsWith(`${TENANT_A}/tender/`)).toBe(true)

    // 2. 再申请 3MB 超过 5MB 上限应返回 STORAGE_QUOTA_EXCEEDED
    const overRes = await request(server)
      .post('/api/infra/storage/presign-upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ category: 'tender', originalName: '超大.pdf', mimeType: 'application/pdf', sizeBytes: 3 * 1024 * 1024 })
    expect((overRes.body as ApiResponse).code).toBe(InfraErrorCode.STORAGE_QUOTA_EXCEEDED.code)

    // 3. 模拟上传完成后确认
    s3Objects.set(uploadA.objectKey, 3 * 1024 * 1024)
    await request(server)
      .post(`/api/infra/storage/${uploadA.fileId}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)

    // 4. 乙租户尝试下载甲的文件应被拒（FILE_NOT_EXISTS）
    const crossRes = await request(server)
      .get(`/api/infra/storage/${uploadA.fileId}/presign-download`)
      .set('Authorization', `Bearer ${tokenB}`)
    expect((crossRes.body as ApiResponse).code).toBe(InfraErrorCode.FILE_NOT_EXISTS.code)

    // 5. 甲删除文件后配额清零
    await request(server)
      .delete(`/api/infra/storage/${uploadA.fileId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)

    const usageRes = await request(server)
      .get('/api/infra/storage/usage')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    expect((usageRes.body as ApiResponse<StorageUsageVo>).data?.usedBytes).toBe(0)
  })

  it('租户加密配置接口应脱敏返回且跨租户不可见', async () => {
    const putRes = await request(server)
      .put('/api/tenant/config/upsert')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ configKey: 'ai.byok.key', configValue: { apiKey: 'sk-secret-a' }, isSecret: true, remark: '甲密钥' })
      .expect(200)
    expect((putRes.body as ApiResponse<TenantConfigVo>).data?.configValue).toEqual({ masked: '******' })

    const listB = await request(server)
      .get('/api/tenant/config/list')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200)
    expect((listB.body as ApiResponse<TenantConfigVo[]>).data).toEqual([])
  })
})
