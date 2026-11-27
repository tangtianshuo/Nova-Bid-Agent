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
import type { PageResult } from '../src/common/interfaces/page-result.interface'
import { BidProjectEntity } from '../src/modules/bid/entities/bid-project.entity'
import { BidProposalEntity } from '../src/modules/bid/entities/bid-proposal.entity'
import { BidStylePresetEntity } from '../src/modules/bid/entities/bid-style-preset.entity'
import { BidErrorCode } from '../src/modules/bid/error-codes'
import { BID_PERMISSION_CODES } from '../src/modules/bid/permissions'
import type {
  BidProjectVo,
  BidTenderParseEnqueueVo,
  BidTenderPreviewVo,
} from '../src/modules/bid/project/dto/bid-project.dto'
import type { BidProposalVo } from '../src/modules/bid/proposal/dto/bid-proposal.dto'
import type { BidStylePresetVo } from '../src/modules/bid/style-preset/dto/bid-style-preset.dto'
import { FileAssetEntity } from '../src/modules/infra/entities/file-asset.entity'
import { TenantStorageService } from '../src/modules/infra/storage/tenant-storage.service'
import { TenantTaskService } from '../src/modules/infra/task/tenant-task.service'
import { KbDocumentEntity } from '../src/modules/kb/entities/kb-document.entity'
import { KbProductEntity } from '../src/modules/kb/entities/kb-product.entity'
import { LoginLogEntity } from '../src/modules/system/entities/login-log.entity'
import { OperateLogEntity } from '../src/modules/system/entities/operate-log.entity'
import { RolePermissionEntity } from '../src/modules/system/entities/role-permission.entity'
import { RoleEntity } from '../src/modules/system/entities/role.entity'
import { UserRoleEntity } from '../src/modules/system/entities/user-role.entity'
import { UserEntity } from '../src/modules/system/entities/user.entity'
import { SubscriptionEntity } from '../src/modules/tenant/entities/subscription.entity'
import { TenantEntity } from '../src/modules/tenant/entities/tenant.entity'

process.env.SIGNATURE_ENABLED = 'false'
process.env.JWT_SECRET = 'e2e-bid-workbench-secret-key-32b'

const PASSWORD_HASH = '$2a$10$8yeFDSyUDUfl4SwuLGEah.XGaPS4uQLJb53EwXiCqXjUyxFKFAkLC'

const TENANT_A = '00000000-0000-4000-8000-000000000aa1'
const TENANT_B = '00000000-0000-4000-8000-000000000bb1'
const USER_A = '00000000-0000-4000-8000-000000000aa2'
const USER_B = '00000000-0000-4000-8000-000000000bb2'
const USER_READONLY = '00000000-0000-4000-8000-000000000aa9'
const ROLE_A = '00000000-0000-4000-8000-000000000aa3'
const ROLE_B = '00000000-0000-4000-8000-000000000bb3'
const ROLE_READONLY = '00000000-0000-4000-8000-000000000aa8'
const FILE_A = '00000000-0000-4000-8000-000000000fa1'
const FILE_B = '00000000-0000-4000-8000-000000000fb1'
const KB_DOC_A = '00000000-0000-4000-8000-000000000da1'
const KB_DOC_B = '00000000-0000-4000-8000-000000000db1'

const tenants: Partial<TenantEntity>[] = [
  { id: PLATFORM_TENANT_ID, code: 'platform', name: '平台租户', tenantType: 'enterprise', status: true, isPlatform: true },
  { id: TENANT_A, code: 'wb_a', name: '甲工程集团', tenantType: 'enterprise', status: true, isPlatform: false },
  { id: TENANT_B, code: 'wb_b', name: '乙建设公司', tenantType: 'enterprise', status: true, isPlatform: false },
]

const subscriptions: SubscriptionEntity[] = [TENANT_A, TENANT_B].map((tenantId, idx) =>
  Object.assign(new SubscriptionEntity(), {
    id: `sub-wb-${idx}`,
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
  { id: USER_A, tenantId: TENANT_A, username: 'wb_alice', nickname: '甲编标', password: PASSWORD_HASH, status: true },
  { id: USER_B, tenantId: TENANT_B, username: 'wb_bob', nickname: '乙编标', password: PASSWORD_HASH, status: true },
  { id: USER_READONLY, tenantId: TENANT_A, username: 'wb_viewer', nickname: '只读员', password: PASSWORD_HASH, status: true },
]

const roles: Partial<RoleEntity>[] = [
  { id: ROLE_A, tenantId: TENANT_A, code: 'wb_admin', name: '甲管', status: true },
  { id: ROLE_B, tenantId: TENANT_B, code: 'wb_admin', name: '乙管', status: true },
  { id: ROLE_READONLY, tenantId: TENANT_A, code: 'wb_viewer', name: '只读', status: true },
]

const userRoles: Partial<UserRoleEntity>[] = [
  { userId: USER_A, roleId: ROLE_A },
  { userId: USER_B, roleId: ROLE_B },
  { userId: USER_READONLY, roleId: ROLE_READONLY },
]

const fullBidPerms = Object.values(BID_PERMISSION_CODES)
const rolePermissions: Partial<RolePermissionEntity>[] = [
  ...fullBidPerms.map(permission => ({ roleId: ROLE_A, permission })),
  ...fullBidPerms.map(permission => ({ roleId: ROLE_B, permission })),
  { roleId: ROLE_READONLY, permission: BID_PERMISSION_CODES.PROJECT_QUERY },
]

const projects: BidProjectEntity[] = []
const proposals: BidProposalEntity[] = []
const stylePresets: BidStylePresetEntity[] = []
const fileAssets: Partial<FileAssetEntity>[] = [
  { id: FILE_A, tenantId: TENANT_A, originalName: '高标准农田招标文件.pdf', mimeType: 'application/pdf', sizeBytes: '2048', status: 'ready' },
  { id: FILE_B, tenantId: TENANT_B, originalName: '乙公司保密标书.pdf', mimeType: 'application/pdf', sizeBytes: '4096', status: 'ready' },
]
const kbDocs: Partial<KbDocumentEntity>[] = [
  { id: KB_DOC_A, tenantId: TENANT_A, title: '甲企业施工工法' },
  { id: KB_DOC_B, tenantId: TENANT_B, title: '乙企业机密工法' },
]
const kbProducts: Partial<KbProductEntity>[] = []

let idSeq = 10

function nextUuid(prefix: string): string {
  idSeq += 1
  return `00000000-0000-4000-8${prefix}-${String(idSeq).padStart(12, '0')}`
}

function matches(row: unknown, where: Record<string, unknown> | undefined): boolean {
  if (!where)
    return true
  const rec = row as Record<string, unknown>
  return Object.entries(where).every(([key, value]) => {
    if (value !== null && typeof value === 'object' && 'type' in (value as Record<string, unknown>)) {
      const op = value as { type: string, value: unknown }
      if (op.type === 'in' && Array.isArray(op.value))
        return op.value.includes(rec[key])
      if (op.type === 'not')
        return rec[key] !== op.value
      if (op.type === 'like' && typeof op.value === 'string') {
        const needle = op.value.replace(/^%|%$/g, '')
        return typeof rec[key] === 'string' && (rec[key]).includes(needle)
      }
    }
    return rec[key] === value
  })
}

function makeMemoryRepo<T extends { id?: string }>(store: T[], uuidPrefix: string) {
  return {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(store.find(r => matches(r, where)) ?? null),
    find: ({ where }: { where?: Record<string, unknown> } = {}) =>
      Promise.resolve(store.filter(r => matches(r, where))),
    findAndCount: ({ where }: { where?: Record<string, unknown> } = {}) => {
      const list = store.filter(r => matches(r, where))
      return Promise.resolve([list, list.length] as [T[], number])
    },
    count: ({ where }: { where?: Record<string, unknown> } = {}) =>
      Promise.resolve(store.filter(r => matches(r, where)).length),
    create: (data: Partial<T>) => ({ ...data }),
    save: (entity: T) => {
      const now = new Date()
      const rec = entity as Record<string, unknown>
      rec.id ??= nextUuid(uuidPrefix)
      rec.createTime ??= now
      rec.updateTime = now
      const idx = store.findIndex(r => r.id === entity.id)
      if (idx >= 0)
        store[idx] = entity
      else
        store.push(entity)
      return Promise.resolve(entity)
    },
    update: (where: Record<string, unknown>, patch: Partial<T>) => {
      for (const row of store) {
        if (matches(row, where))
          Object.assign(row, patch)
      }
      return Promise.resolve({ affected: 1 })
    },
    softRemove: (entity: T) => {
      const idx = store.findIndex(r => r.id === entity.id)
      if (idx >= 0)
        store.splice(idx, 1)
      return Promise.resolve(entity)
    },
  }
}

describe('M6 AI 编标工作台 Step 1 & Step 2（e2e）', () => {
  let app: INestApplication
  let httpServer: Server
  let tokenA = ''
  let tokenB = ''
  let tokenReadonly = ''

  beforeAll(async () => {
    const taskServiceStub = {
      registerHandler: jest.fn(),
      submit: jest.fn(() => Promise.resolve({ id: nextUuid('900'), status: 'pending' })),
    }
    const storageServiceStub = {
      presignDownload: jest.fn((fileId: string, tenantId: string) => {
        const asset = fileAssets.find(f => f.id === fileId && f.tenantId === tenantId)
        if (!asset)
          return Promise.reject(new Error('not found'))
        return Promise.resolve({
          fileId: asset.id!,
          originalName: asset.originalName!,
          mimeType: asset.mimeType!,
          sizeBytes: Number(asset.sizeBytes ?? 0),
          downloadUrl: `https://oss.local/${tenantId}/${asset.id}`,
          expiresIn: 900,
        })
      }),
    }

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDataSourceToken()).useValue(dataSourceStub)
      .overrideProvider(getRepositoryToken(TenantEntity)).useValue(makeMemoryRepo(tenants as TenantEntity[], '100'))
      .overrideProvider(getRepositoryToken(SubscriptionEntity)).useValue(makeMemoryRepo(subscriptions, '101'))
      .overrideProvider(getRepositoryToken(UserEntity)).useValue(makeMemoryRepo(users as UserEntity[], '102'))
      .overrideProvider(getRepositoryToken(RoleEntity)).useValue(makeMemoryRepo(roles as RoleEntity[], '103'))
      .overrideProvider(getRepositoryToken(UserRoleEntity)).useValue(makeMemoryRepo(userRoles as UserRoleEntity[], '104'))
      .overrideProvider(getRepositoryToken(RolePermissionEntity)).useValue(makeMemoryRepo(rolePermissions as RolePermissionEntity[], '105'))
      .overrideProvider(getRepositoryToken(LoginLogEntity)).useValue({ create: (x: unknown) => x, save: () => Promise.resolve({}) })
      .overrideProvider(getRepositoryToken(OperateLogEntity)).useValue({ create: (x: unknown) => x, save: () => Promise.resolve({}) })
      .overrideProvider(getRepositoryToken(BidProjectEntity)).useValue(makeMemoryRepo(projects, '201'))
      .overrideProvider(getRepositoryToken(BidProposalEntity)).useValue(makeMemoryRepo(proposals, '202'))
      .overrideProvider(getRepositoryToken(BidStylePresetEntity)).useValue(makeMemoryRepo(stylePresets, '203'))
      .overrideProvider(getRepositoryToken(FileAssetEntity)).useValue(makeMemoryRepo(fileAssets as FileAssetEntity[], '204'))
      .overrideProvider(getRepositoryToken(KbDocumentEntity)).useValue(makeMemoryRepo(kbDocs as KbDocumentEntity[], '205'))
      .overrideProvider(getRepositoryToken(KbProductEntity)).useValue(makeMemoryRepo(kbProducts as KbProductEntity[], '206'))
      .overrideProvider(TenantTaskService).useValue(taskServiceStub)
      .overrideProvider(TenantStorageService).useValue(storageServiceStub)
      .compile()

    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
    await app.init()
    httpServer = app.getHttpServer() as Server

    const login = async (username: string): Promise<string> => {
      const res = await request(httpServer).post('/api/system/auth/login').send({ username, password: 'admin123' }).expect(200)
      const data = (res.body as ApiResponse<{ token?: string, accessToken?: string }>).data
      return data?.token ?? data?.accessToken ?? ''
    }
    tokenA = await login('wb_alice')
    tokenB = await login('wb_bob')
    tokenReadonly = await login('wb_viewer')
  })

  afterAll(async () => {
    await app.close()
  })

  it('租户级暗标样式方案 CRUD、默认唯一性与跨租户隔离', async () => {
    const r1 = await request(httpServer)
      .post('/api/bid/style-preset')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '暗标国标1', isDefault: true, styleConfig: { darkBidMode: true } })
      .expect(200)
    const p1 = (r1.body as ApiResponse<BidStylePresetVo>).data!
    expect(p1.isDefault).toBe(true)

    await request(httpServer)
      .post('/api/bid/style-preset')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '暗标国标2', isDefault: true })
      .expect(200)

    const listRes = await request(httpServer)
      .get('/api/bid/style-preset')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    const list = (listRes.body as ApiResponse<BidStylePresetVo[]>).data!
    expect(list.filter(x => x.isDefault)).toHaveLength(1)

    // 跨租户 B 不可篡改租户 A 预设
    const crossRes = await request(httpServer)
      .put('/api/bid/style-preset')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ id: p1.id, name: '非法修改' })
      .expect(400)
    expect((crossRes.body as ApiResponse).code).toBe(BidErrorCode.STYLE_PRESET_NOT_EXISTS.code)
  })

  it('项目多方案聚合、+ 再写一份克隆、跨租户文件与知识库资产注入拦截', async () => {
    const projRes = await request(httpServer)
      .post('/api/bid/project/create')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        projectCode: 'WB-2026-001',
        title: '槐林镇高标准农田建设',
        customerName: '巢湖市农业农村局',
        budget: 1200,
        projectType: 'engineering',
      })
      .expect(200)
    const projectId = (projRes.body as ApiResponse<string>).data!

    // 跨租户知识库文档引用拦截
    const badKb = await request(httpServer)
      .post('/api/bid/proposal/create')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ projectId, name: '越权方案', linkedKbDocIds: [KB_DOC_B] })
      .expect(400)
    expect((badKb.body as ApiResponse).code).toBe(BidErrorCode.PROPOSAL_KB_ASSET_FORBIDDEN.code)

    // 正常创建首份方案与克隆方案
    const prop1Res = await request(httpServer)
      .post('/api/bid/proposal/create')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ projectId, name: '技术标首案', targetPages: 200, linkedKbDocIds: [KB_DOC_A] })
      .expect(200)
    const prop1 = (prop1Res.body as ApiResponse<BidProposalVo>).data!
    expect(prop1.isPrimary).toBe(true)

    const cloneRes = await request(httpServer)
      .post(`/api/bid/proposal/${prop1.id}/clone`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '再写一份精简版' })
      .expect(200)
    const prop2 = (cloneRes.body as ApiResponse<BidProposalVo>).data!
    expect(prop2.isPrimary).toBe(false)

    // 项目分页聚合返回 2 份方案
    const pageRes = await request(httpServer)
      .get('/api/bid/project/page')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ pageNo: 1, pageSize: 10 })
      .expect(200)
    const page = (pageRes.body as ApiResponse<PageResult<BidProjectVo>>).data!
    expect(page.list[0].proposals).toHaveLength(2)

    // 跨租户文件绑定拦截
    const badFile = await request(httpServer)
      .put('/api/bid/project/update')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        id: projectId,
        projectCode: 'WB-2026-001',
        title: '槐林镇高标准农田建设',
        customerName: '巢湖市农业农村局',
        budget: 1200,
        tenderFileIds: [FILE_B],
      })
      .expect(400)
    expect((badFile.body as ApiResponse).code).toBe(BidErrorCode.PROPOSAL_FILE_ASSET_FORBIDDEN.code)
  })

  it('招标解析空文件拦截、正常入队防重、人工校对与原文预览及权限守卫', async () => {
    const projId = projects[0].id

    // 未上传文件时触发解析拦截
    const emptyRes = await request(httpServer)
      .post(`/api/bid/project/${projId}/parse-tender`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(400)
    expect((emptyRes.body as ApiResponse).code).toBe(BidErrorCode.TENDER_FILES_REQUIRED.code)

    // 绑定有效文件后正常触发解析
    await request(httpServer)
      .put('/api/bid/project/update')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        id: projId,
        projectCode: 'WB-2026-001',
        title: '槐林镇高标准农田建设',
        customerName: '巢湖市农业农村局',
        budget: 1200,
        tenderFileIds: [FILE_A],
      })
      .expect(200)

    const parseRes = await request(httpServer)
      .post(`/api/bid/project/${projId}/parse-tender`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ extractDarkBidStyle: true })
      .expect(200)
    const enqueued = (parseRes.body as ApiResponse<BidTenderParseEnqueueVo>).data!
    expect(enqueued.parseStatus).toBe('parsing')
    expect(enqueued.taskId).toBeTruthy()

    // 解析中重复触发拦截
    const dupParse = await request(httpServer)
      .post(`/api/bid/project/${projId}/parse-tender`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(400)
    expect((dupParse.body as ApiResponse).code).toBe(BidErrorCode.TENDER_PARSE_IN_PROGRESS.code)

    // 人工校对保存与原文预览
    const reqRes = await request(httpServer)
      .put(`/api/bid/project/${projId}/requirements`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        tenderRequirements: '暗标评审，无页眉',
        scoringCriteria: [{ id: 'sc-1', category: '施工方案', item: '总体部署', maxScore: 25, detail: '详细可行' }],
      })
      .expect(200)
    const updatedProj = (reqRes.body as ApiResponse<BidProjectVo>).data!
    expect(updatedProj.scoringCriteria).toHaveLength(1)
    expect(updatedProj.scoringCriteria[0].maxScore).toBe(25)

    const previewRes = await request(httpServer)
      .get(`/api/bid/project/${projId}/tender-preview-url`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    const preview = (previewRes.body as ApiResponse<BidTenderPreviewVo>).data!
    expect(preview.files).toHaveLength(1)
    expect(preview.files[0].downloadUrl).toContain(FILE_A)

    // 缺少写权限的只读用户被拒 403
    await request(httpServer)
      .post('/api/bid/style-preset')
      .set('Authorization', `Bearer ${tokenReadonly}`)
      .send({ name: '无权创建' })
      .expect(403)
  })
})
