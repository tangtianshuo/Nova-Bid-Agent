/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: M9 经营效能看板与平台级租户 AI 网关配置（New-API）端到端回归测试
 */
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
import { BidChapterEntity } from '../src/modules/bid/entities/bid-chapter.entity'
import { BidProjectEntity } from '../src/modules/bid/entities/bid-project.entity'
import { BidProposalEntity } from '../src/modules/bid/entities/bid-proposal.entity'
import { BID_PERMISSION_CODES } from '../src/modules/bid/permissions'
import { DeptEntity } from '../src/modules/system/entities/dept.entity'
import { LoginLogEntity } from '../src/modules/system/entities/login-log.entity'
import { OperateLogEntity } from '../src/modules/system/entities/operate-log.entity'
import { RolePermissionEntity } from '../src/modules/system/entities/role-permission.entity'
import { RoleEntity } from '../src/modules/system/entities/role.entity'
import { UserRoleEntity } from '../src/modules/system/entities/user-role.entity'
import { UserEntity } from '../src/modules/system/entities/user.entity'
import { TenantConfigEntity } from '../src/modules/tenant/entities/tenant-config.entity'
import { TenantEntity } from '../src/modules/tenant/entities/tenant.entity'
import { TENANT_PERMISSION_CODES } from '../src/modules/tenant/permissions'

process.env.SIGNATURE_ENABLED = 'false'
process.env.JWT_SECRET = 'e2e-m9-dashboard-ai-gateway-secret-32b'

const PASSWORD_HASH = '$2a$10$8yeFDSyUDUfl4SwuLGEah.XGaPS4uQLJb53EwXiCqXjUyxFKFAkLC'
const ADMIN_USER_ID = '00000000-0000-4000-8000-0000000009a1'
const ADMIN_ROLE_ID = '00000000-0000-4000-8000-0000000009a2'
const DEPT_ID = '00000000-0000-4000-8000-0000000009a3'
const PROJ_ID = '00000000-0000-4000-8000-0000000009a4'
const PROP_ID = '00000000-0000-4000-8000-0000000009a5'

const now = new Date()

const tenants: Partial<TenantEntity>[] = [
  { id: PLATFORM_TENANT_ID, code: 'platform', name: '平台租户', tenantType: 'enterprise', status: true, isPlatform: true },
]
const depts: Partial<DeptEntity>[] = [
  { id: DEPT_ID, tenantId: PLATFORM_TENANT_ID, name: '工程研发部', status: true },
]
const users: Partial<UserEntity>[] = [
  { id: ADMIN_USER_ID, tenantId: PLATFORM_TENANT_ID, deptId: DEPT_ID, username: 'm9_admin', nickname: '平台总管', password: PASSWORD_HASH, status: true },
]
const roles: Partial<RoleEntity>[] = [
  { id: ADMIN_ROLE_ID, tenantId: PLATFORM_TENANT_ID, code: 'super_admin', name: '超级管理员', status: true },
]
const userRoles: Partial<UserRoleEntity>[] = [{ userId: ADMIN_USER_ID, roleId: ADMIN_ROLE_ID }]
const rolePermissions: Partial<RolePermissionEntity>[] = [
  ...Object.values(BID_PERMISSION_CODES),
  ...Object.values(TENANT_PERMISSION_CODES),
].map(permission => ({ roleId: ADMIN_ROLE_ID, permission }))

const tenantConfigs: TenantConfigEntity[] = []
const projects: Partial<BidProjectEntity>[] = [
  { id: PROJ_ID, tenantId: PLATFORM_TENANT_ID, deptId: DEPT_ID, projectCode: 'M9-1', title: '智慧高速标段', customerName: '交通局', budget: 3000, status: 'draft', projectType: 'engineering', aiRunCount: 1 },
]
const proposals: Partial<BidProposalEntity>[] = [
  {
    id: PROP_ID,
    tenantId: PLATFORM_TENANT_ID,
    deptId: DEPT_ID,
    projectId: PROJ_ID,
    name: '技术标主案',
    isPrimary: true,
    targetPages: 40,
    targetWords: 20000,
    styleConfig: DEFAULT_BID_STYLE_CONFIG,
    outlineStrategy: 'merged',
    linkedKbDocIds: [],
    linkedKbProductIds: [],
    stage: 'step4_writing',
    progressPercent: 50,
    totalWords: 6400,
    creator: ADMIN_USER_ID,
    createTime: new Date(now.getTime() - 2 * 86_400_000),
    updateTime: now,
    exportedAt: null,
  },
]
const chapters: Partial<BidChapterEntity>[] = [
  { id: 'ch-m9-1', tenantId: PLATFORM_TENANT_ID, proposalId: PROP_ID, status: 'generated', actualWords: 6400 },
  { id: 'ch-m9-2', tenantId: PLATFORM_TENANT_ID, proposalId: PROP_ID, status: 'pending', actualWords: 0 },
]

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

function makeRepo<T extends { id?: string }>(store: Partial<T>[]) {
  return {
    find: jest.fn((opts?: { where?: Record<string, unknown> }) => Promise.resolve(store.filter(r => matches(r, opts?.where)))),
    findOne: jest.fn((opts?: { where?: Record<string, unknown> }) => Promise.resolve(store.find(r => matches(r, opts?.where)) ?? null)),
    create: jest.fn((data: Partial<T>) => ({ ...data })),
    save: jest.fn((entity: Partial<T>) => {
      entity.id ??= `cfg-${store.length + 1}`
      const idx = store.findIndex(r => r.id === entity.id)
      if (idx >= 0)
        store[idx] = { ...store[idx], ...entity }
      else
        store.push(entity)
      return Promise.resolve(entity)
    }),
    createQueryBuilder: jest.fn(() => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn(() => Promise.resolve(store)),
    })),
  }
}

describe('M9 经营效能看板与平台租户 AI 网关配置 (e2e)', () => {
  let app: INestApplication
  let server: Server
  let adminToken: string

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDataSourceToken())
      .useValue(dataSourceStub)
      .overrideProvider(getRepositoryToken(TenantEntity))
      .useValue(makeRepo(tenants))
      .overrideProvider(getRepositoryToken(DeptEntity))
      .useValue(makeRepo(depts))
      .overrideProvider(getRepositoryToken(UserEntity))
      .useValue(makeRepo(users))
      .overrideProvider(getRepositoryToken(RoleEntity))
      .useValue(makeRepo(roles))
      .overrideProvider(getRepositoryToken(UserRoleEntity))
      .useValue(makeRepo(userRoles))
      .overrideProvider(getRepositoryToken(RolePermissionEntity))
      .useValue(makeRepo(rolePermissions))
      .overrideProvider(getRepositoryToken(TenantConfigEntity))
      .useValue(makeRepo(tenantConfigs))
      .overrideProvider(getRepositoryToken(BidProjectEntity))
      .useValue(makeRepo(projects))
      .overrideProvider(getRepositoryToken(BidProposalEntity))
      .useValue(makeRepo(proposals))
      .overrideProvider(getRepositoryToken(BidChapterEntity))
      .useValue(makeRepo(chapters))
      .overrideProvider(getRepositoryToken(LoginLogEntity))
      .useValue({ create: jest.fn(x => x), save: jest.fn(() => Promise.resolve({})) })
      .overrideProvider(getRepositoryToken(OperateLogEntity))
      .useValue({ create: jest.fn(x => x), save: jest.fn(() => Promise.resolve({})) })
      .compile()

    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }))
    await app.init()
    server = app.getHttpServer() as Server

    const loginRes = await request(server)
      .post('/api/system/auth/login')
      .send({ username: 'm9_admin', password: 'admin123' })
      .expect(200)
    adminToken = (loginRes.body as ApiResponse<{ token: string }>).data!.token
  })

  afterAll(async () => {
    await app?.close()
  })

  it('平台管理员可在租户管理接口加密保存并脱敏查询 New-API 网关密钥', async () => {
    const saveRes = await request(server)
      .put(`/api/tenant/tenant/${PLATFORM_TENANT_ID}/ai-config`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        baseUrl: 'https://newapi.example.com/v1',
        apiKey: 'sk-newapi-1234567890abcd',
        model: 'deepseek-chat',
        reasoningModel: 'deepseek-reasoner',
        imageModel: 'gpt-image-1',
        embeddingModel: 'text-embedding-3-small',
      })
      .expect(200)

    const saved = (saveRes.body as ApiResponse<{
      baseUrl: string
      model: string
      reasoningModel: string
      imageModel: string
      embeddingModel: string
      hasApiKey: boolean
      maskedApiKey: string
    }>).data!
    expect(saved.baseUrl).toBe('https://newapi.example.com/v1')
    expect(saved.model).toBe('deepseek-chat')
    expect(saved.reasoningModel).toBe('deepseek-reasoner')
    expect(saved.imageModel).toBe('gpt-image-1')
    expect(saved.embeddingModel).toBe('text-embedding-3-small')
    expect(saved.hasApiKey).toBe(true)
    expect(saved.maskedApiKey).toBe('sk-n****abcd')

    const testRes = await request(server)
      .post(`/api/tenant/tenant/${PLATFORM_TENANT_ID}/ai-config/test`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ clearApiKey: true })
      .expect(200)
    const tested = (testRes.body as ApiResponse<{ ok: boolean, mode: string }>).data!
    expect(tested.ok).toBe(true)
    expect(tested.mode).toBe('mock')

    const getRes = await request(server)
      .get(`/api/tenant/tenant/${PLATFORM_TENANT_ID}/ai-config`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    const fetched = (getRes.body as ApiResponse<{ hasApiKey: boolean, maskedApiKey: string }>).data!
    expect(fetched.hasApiKey).toBe(true)
    expect(fetched.maskedApiKey).toBe('sk-n****abcd')
  })

  it('经营效能看板 4 大聚合接口应返回正确 KPI、阶段分布、部门/人员效能与追踪明细', async () => {
    const overviewRes = await request(server).get('/api/bid/dashboard/overview').set('Authorization', `Bearer ${adminToken}`).expect(200)
    const stageRes = await request(server).get('/api/bid/dashboard/stage-distribution?range=30d').set('Authorization', `Bearer ${adminToken}`).expect(200)
    const effDeptRes = await request(server).get('/api/bid/dashboard/efficiency?range=30d&dimension=dept').set('Authorization', `Bearer ${adminToken}`).expect(200)
    const effUserRes = await request(server).get('/api/bid/dashboard/efficiency?range=30d&dimension=user').set('Authorization', `Bearer ${adminToken}`).expect(200)
    const trackingRes = await request(server).get('/api/bid/dashboard/tracking?pageNo=1&pageSize=10').set('Authorization', `Bearer ${adminToken}`).expect(200)

    const overview = (overviewRes.body as ApiResponse<{ activeProposals: number, monthWords: number }>).data!
    expect(overview.activeProposals).toBe(1)
    expect(overview.monthWords).toBe(6400)

    const stages = (stageRes.body as ApiResponse<{ stage: string, count: number }[]>).data!
    expect(stages.find(s => s.stage === 'writing')?.count).toBe(1)

    const deptEff = (effDeptRes.body as ApiResponse<{ name: string, totalWords: number }[]>).data!
    expect(deptEff[0].name).toBe('工程研发部')
    expect(deptEff[0].totalWords).toBe(6400)

    const userEff = (effUserRes.body as ApiResponse<{ name: string }[]>).data!
    expect(userEff[0].name).toBe('平台总管')

    const tracking = (trackingRes.body as ApiResponse<{ list: { projectTitle: string, progressPercent: number }[], total: number }>).data!
    expect(tracking.total).toBe(1)
    expect(tracking.list[0].projectTitle).toBe('智慧高速标段')
    expect(tracking.list[0].progressPercent).toBe(50)
  })
})
