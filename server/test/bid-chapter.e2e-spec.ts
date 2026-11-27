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
import { DEFAULT_BID_STYLE_CONFIG } from '../src/modules/bid/bid.constants'
import type {
  BidChapterDetailVo,
  BidChapterTreeResultVo,
  BidChapterVersionVo,
} from '../src/modules/bid/chapter/dto/bid-chapter.dto'
import { BidChapterVersionEntity } from '../src/modules/bid/entities/bid-chapter-version.entity'
import { BidChapterEntity } from '../src/modules/bid/entities/bid-chapter.entity'
import { BidProjectEntity } from '../src/modules/bid/entities/bid-project.entity'
import { BidProposalEntity } from '../src/modules/bid/entities/bid-proposal.entity'
import { BidErrorCode } from '../src/modules/bid/error-codes'
import { BID_PERMISSION_CODES } from '../src/modules/bid/permissions'
import { TenantTaskService } from '../src/modules/infra/task/tenant-task.service'
import { LoginLogEntity } from '../src/modules/system/entities/login-log.entity'
import { OperateLogEntity } from '../src/modules/system/entities/operate-log.entity'
import { RolePermissionEntity } from '../src/modules/system/entities/role-permission.entity'
import { RoleEntity } from '../src/modules/system/entities/role.entity'
import { UserRoleEntity } from '../src/modules/system/entities/user-role.entity'
import { UserEntity } from '../src/modules/system/entities/user.entity'
import { SubscriptionEntity } from '../src/modules/tenant/entities/subscription.entity'
import { TenantEntity } from '../src/modules/tenant/entities/tenant.entity'

process.env.SIGNATURE_ENABLED = 'false'
process.env.JWT_SECRET = 'e2e-bid-chapter-secret-key-32bytes'
process.env.AI_MOCK_ENABLED = 'true'

const PASSWORD_HASH = '$2a$10$8yeFDSyUDUfl4SwuLGEah.XGaPS4uQLJb53EwXiCqXjUyxFKFAkLC'

const TENANT_A = '00000000-0000-4000-8000-000000000ca1'
const TENANT_B = '00000000-0000-4000-8000-000000000cb1'
const USER_A = '00000000-0000-4000-8000-000000000ca2'
const USER_B = '00000000-0000-4000-8000-000000000cb2'
const USER_READONLY = '00000000-0000-4000-8000-000000000ca9'
const ROLE_A = '00000000-0000-4000-8000-000000000ca3'
const ROLE_B = '00000000-0000-4000-8000-000000000cb3'
const ROLE_READONLY = '00000000-0000-4000-8000-000000000ca8'
const PROJ_A = '00000000-0000-4000-8000-000000000c11'
const PROP_A = '00000000-0000-4000-8000-000000000c21'

const tenants: Partial<TenantEntity>[] = [
  { id: PLATFORM_TENANT_ID, code: 'platform', name: '平台租户', tenantType: 'enterprise', status: true, isPlatform: true },
  { id: TENANT_A, code: 'ch_a', name: '甲租户', tenantType: 'enterprise', status: true, isPlatform: false },
  { id: TENANT_B, code: 'ch_b', name: '乙租户', tenantType: 'enterprise', status: true, isPlatform: false },
]

const subscriptions: SubscriptionEntity[] = [TENANT_A, TENANT_B].map((tenantId, idx) =>
  Object.assign(new SubscriptionEntity(), {
    id: `sub-ch-${idx}`,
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
  { id: USER_A, tenantId: TENANT_A, username: 'ch_alice', nickname: '甲编标', password: PASSWORD_HASH, status: true },
  { id: USER_B, tenantId: TENANT_B, username: 'ch_bob', nickname: '乙编标', password: PASSWORD_HASH, status: true },
  { id: USER_READONLY, tenantId: TENANT_A, username: 'ch_viewer', nickname: '只读员', password: PASSWORD_HASH, status: true },
]

const roles: Partial<RoleEntity>[] = [
  { id: ROLE_A, tenantId: TENANT_A, code: 'ch_admin', name: '甲管', status: true },
  { id: ROLE_B, tenantId: TENANT_B, code: 'ch_admin', name: '乙管', status: true },
  { id: ROLE_READONLY, tenantId: TENANT_A, code: 'ch_viewer', name: '只读', status: true },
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

const projects: Partial<BidProjectEntity>[] = [
  { id: PROJ_A, tenantId: TENANT_A, projectCode: 'CH-2026-001', title: '市政道路工程', customerName: '市政中心', budget: 800, status: 'draft', projectType: 'engineering', aiRunCount: 0 },
]
const proposals: Partial<BidProposalEntity>[] = [
  { id: PROP_A, tenantId: TENANT_A, projectId: PROJ_A, name: '技术标首案', isPrimary: true, targetPages: 100, targetWords: 50000, styleConfig: DEFAULT_BID_STYLE_CONFIG, outlineStrategy: 'merged', linkedKbDocIds: [], linkedKbProductIds: [], stage: 'step3_outline', progressPercent: 0, totalWords: 0 },
]
const chapters: BidChapterEntity[] = []
const versions: BidChapterVersionEntity[] = []

let seq = 100
function nextUuid(prefix: string): string {
  seq += 1
  return `00000000-0000-4000-8${prefix}-${String(seq).padStart(12, '0')}`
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
    }
    return rec[key] === value
  })
}

function makeRepo<T extends { id?: string }>(store: T[], prefix: string) {
  return {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(store.find(r => matches(r, where)) ?? null),
    find: ({ where }: { where?: Record<string, unknown> } = {}) =>
      Promise.resolve(store.filter(r => matches(r, where))),
    create: (data: Partial<T>) => ({ ...data }),
    save: (input: T | T[]) => {
      const list = Array.isArray(input) ? input : [input]
      for (const entity of list) {
        const rec = entity as Record<string, unknown>
        rec.id ??= nextUuid(prefix)
        rec.createTime ??= new Date()
        rec.updateTime = new Date()
        const idx = store.findIndex(r => r.id === entity.id)
        if (idx >= 0)
          store[idx] = entity
        else
          store.push(entity)
      }
      return Promise.resolve(Array.isArray(input) ? list : list[0])
    },
    softRemove: (input: T | T[]) => {
      const list = Array.isArray(input) ? input : [input]
      for (const entity of list) {
        const idx = store.findIndex(r => r.id === entity.id)
        if (idx >= 0)
          store.splice(idx, 1)
      }
      return Promise.resolve(input)
    },
  }
}

describe('M7 标书目录树、正文写作、划词微调与版本回溯（e2e）', () => {
  let app: INestApplication
  let httpServer: Server
  let tokenA = ''
  let tokenB = ''
  let tokenReadonly = ''

  beforeAll(async () => {
    const taskServiceStub = {
      registerHandler: jest.fn(),
      submit: jest.fn(() => Promise.resolve({ id: nextUuid('910'), status: 'pending' })),
    }

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDataSourceToken()).useValue(dataSourceStub)
      .overrideProvider(getRepositoryToken(TenantEntity)).useValue(makeRepo(tenants as TenantEntity[], '100'))
      .overrideProvider(getRepositoryToken(SubscriptionEntity)).useValue(makeRepo(subscriptions, '101'))
      .overrideProvider(getRepositoryToken(UserEntity)).useValue(makeRepo(users as UserEntity[], '102'))
      .overrideProvider(getRepositoryToken(RoleEntity)).useValue(makeRepo(roles as RoleEntity[], '103'))
      .overrideProvider(getRepositoryToken(UserRoleEntity)).useValue(makeRepo(userRoles as UserRoleEntity[], '104'))
      .overrideProvider(getRepositoryToken(RolePermissionEntity)).useValue(makeRepo(rolePermissions as RolePermissionEntity[], '105'))
      .overrideProvider(getRepositoryToken(LoginLogEntity)).useValue({ create: (x: unknown) => x, save: () => Promise.resolve({}) })
      .overrideProvider(getRepositoryToken(OperateLogEntity)).useValue({ create: (x: unknown) => x, save: () => Promise.resolve({}) })
      .overrideProvider(getRepositoryToken(BidProjectEntity)).useValue(makeRepo(projects as BidProjectEntity[], '301'))
      .overrideProvider(getRepositoryToken(BidProposalEntity)).useValue(makeRepo(proposals as BidProposalEntity[], '302'))
      .overrideProvider(getRepositoryToken(BidChapterEntity)).useValue(makeRepo(chapters, '303'))
      .overrideProvider(getRepositoryToken(BidChapterVersionEntity)).useValue(makeRepo(versions, '304'))
      .overrideProvider(TenantTaskService).useValue(taskServiceStub)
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
    tokenA = await login('ch_alice')
    tokenB = await login('ch_bob')
    tokenReadonly = await login('ch_viewer')
  })

  afterAll(async () => {
    await app.close()
  })

  it('目录树批量保存、环路拦截、正文保存、版本回溯、划词微调、单章导出与跨租户/权限隔离', async () => {
    const c1 = nextUuid('401')
    const c2 = nextUuid('402')

    // 1. 环路检测拦截
    const cycleRes = await request(httpServer)
      .put(`/api/bid/proposal/${PROP_A}/chapters/batch`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        items: [
          { id: c1, parentId: c2, title: '章1', sortOrder: 1, targetPages: 10 },
          { id: c2, parentId: c1, title: '章2', sortOrder: 2, targetPages: 10 },
        ],
      })
      .expect(400)
    expect((cycleRes.body as ApiResponse).code).toBe(BidErrorCode.CHAPTER_CYCLE_DETECTED.code)

    // 2. 正常批量保存目录树
    const saveTreeRes = await request(httpServer)
      .put(`/api/bid/proposal/${PROP_A}/chapters/batch`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        items: [
          { id: c1, parentId: null, title: '施工总体部署', sortOrder: 1, targetPages: 20 },
          { id: c2, parentId: c1, title: '施工准备与测量放线', sortOrder: 1, targetPages: 20 },
        ],
      })
      .expect(200)
    const tree = (saveTreeRes.body as ApiResponse<BidChapterTreeResultVo>).data!
    expect(tree.chapters).toHaveLength(1)
    expect(tree.chapters[0].children[0].numbering).toBe('1.1')

    // 3. 手工保存版本 1 与版本 2，再回滚至版本 1
    await request(httpServer)
      .put(`/api/bid/chapter/${c2}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ contentHtml: '<p>第一版高质量测量放线方案</p>' })
      .expect(200)

    await request(httpServer)
      .put(`/api/bid/chapter/${c2}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ contentHtml: '<p>第二版修改内容</p>' })
      .expect(200)

    const verRes = await request(httpServer)
      .get(`/api/bid/chapter/${c2}/versions`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    const verList = (verRes.body as ApiResponse<BidChapterVersionVo[]>).data!
    expect(verList).toHaveLength(2)

    const v1 = verList.find(v => v.versionNo === 1)!
    const restoreRes = await request(httpServer)
      .post(`/api/bid/chapter/${c2}/versions/${v1.id}/restore`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    const restored = (restoreRes.body as ApiResponse<BidChapterDetailVo>).data!
    expect(restored.contentHtml).toBe('<p>第一版高质量测量放线方案</p>')
    expect(restored.currentVersion).toBe(3)

    // 4. 划词微调与单章 DOCX 导出
    const editRes = await request(httpServer)
      .post(`/api/bid/chapter/${c2}/inline-edit`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ action: 'to_table', selectedText: '材料进场需核验合格证并执行见证取样复试。' })
      .expect(200)
    expect((editRes.body as ApiResponse<{ resultText: string }>).data?.resultText).toContain('|')

    const docxRes = await request(httpServer)
      .post(`/api/bid/chapter/${c2}/export-docx`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    expect(docxRes.headers['content-type']).toContain('wordprocessingml.document')

    // 5. 跨租户 B 访问被拒 + 只读用户无生成权 403
    const crossRes = await request(httpServer)
      .get(`/api/bid/chapter/${c2}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(400)
    expect((crossRes.body as ApiResponse).code).toBe(BidErrorCode.CHAPTER_NOT_EXISTS.code)

    await request(httpServer)
      .post(`/api/bid/proposal/${PROP_A}/outline/generate`)
      .set('Authorization', `Bearer ${tokenReadonly}`)
      .send({})
      .expect(403)
  })
})
