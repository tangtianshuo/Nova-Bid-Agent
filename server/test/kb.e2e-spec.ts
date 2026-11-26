import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals'
import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm'
import type { Server } from 'node:http'
import request from 'supertest'

import { AppModule } from '../src/app.module'
import { dataSourceStub } from './support/data-source-stub'
import { PLATFORM_TENANT_ID } from '../src/common/constants/tenant.constants'
import type { ApiResponse } from '../src/common/interfaces/api-response.interface'
import { FileAssetEntity } from '../src/modules/infra/entities/file-asset.entity'
import { KbChunkEmbeddingEntity } from '../src/modules/infra/entities/kb-chunk-embedding.entity'
import { TenantTaskService } from '../src/modules/infra/task/tenant-task.service'
import { TenantVectorService } from '../src/modules/infra/vector/tenant-vector.service'
import type { KbCategoryTreeNodeVo } from '../src/modules/kb/category/dto/kb-category.dto'
import type { KbDocumentVo } from '../src/modules/kb/document/dto/kb-document.dto'
import { KbCategoryEntity } from '../src/modules/kb/entities/kb-category.entity'
import { KbDocumentEntity } from '../src/modules/kb/entities/kb-document.entity'
import { KbImageEntity } from '../src/modules/kb/entities/kb-image.entity'
import { KbProductEntity } from '../src/modules/kb/entities/kb-product.entity'
import { KbErrorCode } from '../src/modules/kb/error-codes'
import { KB_PERMISSION_CODES } from '../src/modules/kb/permissions'
import type { KbProductVo } from '../src/modules/kb/product/dto/kb-product.dto'
import { LoginLogEntity } from '../src/modules/system/entities/login-log.entity'
import { OperateLogEntity } from '../src/modules/system/entities/operate-log.entity'
import { RolePermissionEntity } from '../src/modules/system/entities/role-permission.entity'
import { RoleEntity } from '../src/modules/system/entities/role.entity'
import { UserRoleEntity } from '../src/modules/system/entities/user-role.entity'
import { UserEntity } from '../src/modules/system/entities/user.entity'
import { SubscriptionEntity } from '../src/modules/tenant/entities/subscription.entity'
import { TenantEntity } from '../src/modules/tenant/entities/tenant.entity'

process.env.SIGNATURE_ENABLED = 'false'
process.env.JWT_SECRET = 'e2e-kb-secret-key-at-least-32bytes'

const PASSWORD_HASH = '$2a$10$8yeFDSyUDUfl4SwuLGEah.XGaPS4uQLJb53EwXiCqXjUyxFKFAkLC'
const TENANT_A = '00000000-0000-4000-8000-0000000000d1'
const TENANT_B = '00000000-0000-4000-8000-0000000000d2'
const USER_A = '00000000-0000-4000-8000-0000000000d3'
const USER_B = '00000000-0000-4000-8000-0000000000d4'
const USER_READONLY = '00000000-0000-4000-8000-0000000000d5'
const ROLE_A = '00000000-0000-4000-8000-0000000000d6'
const ROLE_B = '00000000-0000-4000-8000-0000000000d7'
const ROLE_READONLY = '00000000-0000-4000-8000-0000000000d8'
const FILE_A = '00000000-0000-4000-8000-0000000000f1'

const tenants: Partial<TenantEntity>[] = [
  { id: PLATFORM_TENANT_ID, code: 'platform', name: '平台租户', tenantType: 'enterprise', status: true, isPlatform: true },
  { id: TENANT_A, code: 'kb_a', name: '甲知识库租户', tenantType: 'enterprise', status: true, isPlatform: false },
  { id: TENANT_B, code: 'kb_b', name: '乙知识库租户', tenantType: 'enterprise', status: true, isPlatform: false },
]

const subscriptions: SubscriptionEntity[] = [TENANT_A, TENANT_B].map((tenantId, idx) =>
  Object.assign(new SubscriptionEntity(), {
    id: `sub-kb-${idx}`,
    tenantId,
    planId: 'p1',
    planName: '专业版',
    tierCode: 'pro',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 20, maxDepts: 20, maxStorageMb: 1024, creditsPerPeriod: 500, featureApi: true, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: new Date('2099-01-01T00:00:00.000Z'),
  }),
)

const users: Partial<UserEntity>[] = [
  { id: USER_A, tenantId: TENANT_A, username: 'kb_user_a', nickname: '甲编标', password: PASSWORD_HASH, status: true },
  { id: USER_B, tenantId: TENANT_B, username: 'kb_user_b', nickname: '乙编标', password: PASSWORD_HASH, status: true },
  { id: USER_READONLY, tenantId: TENANT_A, username: 'kb_readonly', nickname: '只读员', password: PASSWORD_HASH, status: true },
]

const roles: Partial<RoleEntity>[] = [
  { id: ROLE_A, tenantId: TENANT_A, code: 'kb_admin', name: '甲管', status: true },
  { id: ROLE_B, tenantId: TENANT_B, code: 'kb_admin', name: '乙管', status: true },
  { id: ROLE_READONLY, tenantId: TENANT_A, code: 'kb_viewer', name: '只读', status: true },
]

const userRoles = [
  { userId: USER_A, roleId: ROLE_A },
  { userId: USER_B, roleId: ROLE_B },
  { userId: USER_READONLY, roleId: ROLE_READONLY },
]

const allKbCodes = Object.values(KB_PERMISSION_CODES)
const rolePermissions = [
  ...[ROLE_A, ROLE_B].flatMap(roleId => allKbCodes.map(permission => ({ roleId, permission }))),
  { roleId: ROLE_READONLY, permission: KB_PERMISSION_CODES.DOC_QUERY },
]

function matchWhere<T extends object>(item: T, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => {
    const val = (item as Record<string, unknown>)[k]
    if (v && typeof v === 'object' && '_type' in v) {
      const op = v as { _type: string, _value?: unknown }
      if (op._type === 'isNull')
        return val === null || val === undefined
      if (op._type === 'in' && Array.isArray(op._value))
        return op._value.includes(val)
      if (op._type === 'ilike' && typeof op._value === 'string') {
        const needle = op._value.replace(/^%|%$/g, '').toLowerCase()
        return typeof val === 'string' && val.toLowerCase().includes(needle)
      }
    }
    return val === v
  })
}

function createInMemoryRepo<T extends { id?: string, deletedAt?: Date | null, createTime?: Date, updateTime?: Date }>(
  store: Map<string, T>,
  Ctor: new () => T,
  prefix: string,
) {
  let seq = 0
  return {
    create: (partial: Partial<T>) => Object.assign(new Ctor(), partial),
    save: (entity: T) => {
      if (!entity.id) {
        seq += 1
        entity.id = `00000000-0000-4000-${prefix}-${String(seq).padStart(12, '0')}`
        entity.createTime = new Date()
      }
      entity.updateTime = new Date()
      store.set(entity.id, entity)
      return Promise.resolve(entity)
    },
    findOne: ({ where }: { where: Record<string, unknown> }) => {
      for (const item of store.values()) {
        if (!item.deletedAt && matchWhere(item, where))
          return Promise.resolve(item)
      }
      return Promise.resolve(null)
    },
    find: ({ where }: { where?: Record<string, unknown> } = {}) => {
      return Promise.resolve([...store.values()].filter(item => !item.deletedAt && (!where || matchWhere(item, where))))
    },
    findAndCount: ({ where, skip = 0, take = 10 }: { where?: Record<string, unknown> | Record<string, unknown>[], skip?: number, take?: number }) => {
      const all = [...store.values()].filter((item) => {
        if (item.deletedAt)
          return false
        if (!where)
          return true
        if (Array.isArray(where))
          return where.some(w => matchWhere(item, w))
        return matchWhere(item, where)
      })
      return Promise.resolve([all.slice(skip, skip + take), all.length] as [T[], number])
    },
    count: ({ where }: { where?: Record<string, unknown> } = {}) => {
      return Promise.resolve([...store.values()].filter(item => !item.deletedAt && (!where || matchWhere(item, where))).length)
    },
    softRemove: (entity: T) => {
      entity.deletedAt = new Date()
      return Promise.resolve(entity)
    },
  }
}

describe('KB 企业知识资产管理 HTTP 与跨租户隔离闭环 (e2e)', () => {
  let app: INestApplication
  let server: Server
  let tokenA: string
  let tokenB: string
  let tokenReadonly: string

  const categories = new Map<string, KbCategoryEntity>()
  const documents = new Map<string, KbDocumentEntity>()
  const images = new Map<string, KbImageEntity>()
  const products = new Map<string, KbProductEntity>()
  const files = new Map<string, FileAssetEntity>([
    [
      FILE_A,
      Object.assign(new FileAssetEntity(), {
        id: FILE_A,
        tenantId: TENANT_A,
        category: 'kb_doc',
        originalName: '装配式建筑技术方案.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: '10240',
        status: 'ready',
      }),
    ],
  ])

  const vectorStub = {
    upsertDocumentChunks: jest.fn(() => Promise.resolve(1)),
    deleteByDocument: jest.fn(() => Promise.resolve()),
    hybridSearch: jest.fn((tenantId: string) => Promise.resolve([
      {
        chunkId: 'chunk-a1',
        documentId: '00000000-0000-4000-8002-000000000001',
        kbType: 'tech_doc' as const,
        chunkIndex: 0,
        headingPath: '第一章',
        content: `租户 ${tenantId} 专属技术内容`,
        metadata: { title: '装配式建筑技术方案' },
        score: 0.92,
      },
    ])),
  }

  const taskStub = {
    registerHandler: jest.fn(),
    submit: jest.fn(() => Promise.resolve({ id: '00000000-0000-4000-8099-000000000001', status: 'pending' })),
  }

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getDataSourceToken())
      .useValue(dataSourceStub)
      .overrideProvider(TenantVectorService)
      .useValue(vectorStub)
      .overrideProvider(TenantTaskService)
      .useValue(taskStub)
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
      .useValue({
        find: ({ where }: { where: { id?: { _value?: string[] }, tenantId?: string } }) => {
          const ids = where.id?._value
          return Promise.resolve(roles.filter(r =>
            (!ids || (r.id && ids.includes(r.id)))
            && (!where.tenantId || r.tenantId === where.tenantId),
          ))
        },
      })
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
      .useValue(createInMemoryRepo(files, FileAssetEntity, '8000'))
      .overrideProvider(getRepositoryToken(KbCategoryEntity))
      .useValue(createInMemoryRepo(categories, KbCategoryEntity, '8001'))
      .overrideProvider(getRepositoryToken(KbDocumentEntity))
      .useValue(createInMemoryRepo(documents, KbDocumentEntity, '8002'))
      .overrideProvider(getRepositoryToken(KbImageEntity))
      .useValue(createInMemoryRepo(images, KbImageEntity, '8003'))
      .overrideProvider(getRepositoryToken(KbProductEntity))
      .useValue(createInMemoryRepo(products, KbProductEntity, '8004'))
      .overrideProvider(getRepositoryToken(KbChunkEmbeddingEntity))
      .useValue({ find: () => Promise.resolve([]) })
      .overrideProvider(getRepositoryToken(LoginLogEntity))
      .useValue({ create: (d: unknown) => d, save: (d: unknown) => Promise.resolve(d) })
      .overrideProvider(getRepositoryToken(OperateLogEntity))
      .useValue({ create: (d: unknown) => d, save: (d: unknown) => Promise.resolve(d) })
      .compile()

    app = moduleFixture.createNestApplication()
    app.setGlobalPrefix('api')
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
    await app.init()
    server = app.getHttpServer() as Server

    const login = async (username: string) => {
      const res = await request(server).post('/api/system/auth/login').send({ username, password: 'admin123' })
      return (res.body as ApiResponse<{ token: string }>).data!.token
    }
    tokenA = await login('kb_user_a')
    tokenB = await login('kb_user_b')
    tokenReadonly = await login('kb_readonly')
  })

  afterAll(async () => {
    await app.close()
  })

  it('无 kb:category:manage 权限禁止新建目录，甲乙租户目录树严格隔离', async () => {
    const forbiddenRes = await request(server)
      .post('/api/kb/categories')
      .set('Authorization', `Bearer ${tokenReadonly}`)
      .send({ kbType: 'doc', name: '越权目录' })
    expect((forbiddenRes.body as ApiResponse<null>).code).toBe(403)

    const rootRes = await request(server)
      .post('/api/kb/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ kbType: 'doc', name: '技术标模板', sort: 1 })
      .expect(200)
    const rootId = (rootRes.body as ApiResponse<KbCategoryTreeNodeVo>).data!.id

    await request(server)
      .post('/api/kb/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ kbType: 'doc', parentId: rootId, name: '房建工程', sort: 1 })
      .expect(200)

    const treeA = await request(server)
      .get('/api/kb/categories/tree?kbType=doc')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    const nodesA = (treeA.body as ApiResponse<KbCategoryTreeNodeVo[]>).data!
    expect(nodesA).toHaveLength(1)
    expect(nodesA[0].children).toHaveLength(1)

    // 乙租户不可见甲租户目录且无法删除
    const treeB = await request(server)
      .get('/api/kb/categories/tree?kbType=doc')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200)
    expect((treeB.body as ApiResponse<KbCategoryTreeNodeVo[]>).data!).toHaveLength(0)

    const delB = await request(server)
      .delete(`/api/kb/categories/${rootId}`)
      .set('Authorization', `Bearer ${tokenB}`)
    expect((delB.body as ApiResponse<null>).code).toBe(KbErrorCode.CATEGORY_NOT_EXISTS.code)
  })

  it('文档创建拒绝跨租户 fileAssetId；产品 CRUD 与混合检索强制绑定当前租户', async () => {
    // 乙租户盗用甲租户 fileAssetId 被拦截
    const crossDoc = await request(server)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ fileAssetId: FILE_A })
    expect((crossDoc.body as ApiResponse<null>).code).toBe(KbErrorCode.DOCUMENT_FILE_INVALID.code)

    // 甲租户正常创建文档并触发异步解析
    const docRes = await request(server)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fileAssetId: FILE_A, extractImages: true })
      .expect(200)
    const docVo = (docRes.body as ApiResponse<KbDocumentVo>).data!
    expect(docVo.title).toBe('装配式建筑技术方案')
    expect(docVo.parseTaskId).toBeTruthy()

    // 甲租户新增产品并删除，校验向量写入与清理均绑定 TENANT_A
    const prodRes = await request(server)
      .post('/api/kb/products')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '静音柴油发电机组', brand: 'NovaPower', modelSpec: 'NP-500KW', techParams: { 功率: '500kW' } })
      .expect(200)
    const prodId = (prodRes.body as ApiResponse<KbProductVo>).data!.id
    expect(vectorStub.upsertDocumentChunks).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: TENANT_A,
      documentId: prodId,
      kbType: 'product',
    }))

    await request(server)
      .delete(`/api/kb/products/${prodId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    expect(vectorStub.deleteByDocument).toHaveBeenCalledWith(TENANT_A, prodId)

    // 混合检索强绑定当前租户
    const searchRes = await request(server)
      .post('/api/kb/search')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ query: '装配式建筑', topK: 5 })
      .expect(200)
    expect((searchRes.body as ApiResponse<unknown[]>).code).toBe(0)
    expect(vectorStub.hybridSearch).toHaveBeenCalledWith(TENANT_A, expect.objectContaining({ query: '装配式建筑', topK: 5 }))

    // 非法 UUID 路由参数由 ParseUUIDPipe 拦截返回 400（而非 500）
    const badIdRes = await request(server)
      .delete('/api/kb/documents/not-a-valid-uuid')
      .set('Authorization', `Bearer ${tokenA}`)
    expect((badIdRes.body as ApiResponse<null>).code).toBe(400)
  })
})
