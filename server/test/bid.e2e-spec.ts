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
import type { PageResult } from '../src/common/interfaces/page-result.interface'
import { BidProjectEntity } from '../src/modules/bid/entities/bid-project.entity'
import { BidErrorCode } from '../src/modules/bid/error-codes'
import type { BidGenerateResultVo, BidProjectVo } from '../src/modules/bid/project/dto/bid-project.dto'
import { LoginLogEntity } from '../src/modules/system/entities/login-log.entity'
import { OperateLogEntity } from '../src/modules/system/entities/operate-log.entity'
import { RolePermissionEntity } from '../src/modules/system/entities/role-permission.entity'
import { RoleEntity } from '../src/modules/system/entities/role.entity'
import { UserRoleEntity } from '../src/modules/system/entities/user-role.entity'
import { UserEntity } from '../src/modules/system/entities/user.entity'
import { CreditAccountEntity } from '../src/modules/tenant/entities/credit-account.entity'
import { CreditTransactionEntity } from '../src/modules/tenant/entities/credit-transaction.entity'
import { SubscriptionEntity } from '../src/modules/tenant/entities/subscription.entity'
import { TenantEntity } from '../src/modules/tenant/entities/tenant.entity'
import { TenantErrorCode } from '../src/modules/tenant/error-codes'
import { PERMANENT_EXPIRE_AT } from '../src/modules/tenant/tenant.constants'

process.env.SIGNATURE_ENABLED = 'false'
process.env.JWT_SECRET = 'e2e-bid-tenant-secret'

const PASSWORD_HASH = '$2a$10$8yeFDSyUDUfl4SwuLGEah.XGaPS4uQLJb53EwXiCqXjUyxFKFAkLC'

const TENANT_A_ID = '00000000-0000-4000-8000-0000000000a1'
const TENANT_B_ID = '00000000-0000-4000-8000-0000000000b1'
const ADMIN_ID = '00000000-0000-4000-8000-000000000001'
const USER_A_ID = '00000000-0000-4000-8000-0000000000a2'
const USER_B_ID = '00000000-0000-4000-8000-0000000000b2'
const ROLE_SUPER_ID = '00000000-0000-4000-8000-000000000002'
const ROLE_A_ID = '00000000-0000-4000-8000-0000000000a3'
const ROLE_B_ID = '00000000-0000-4000-8000-0000000000b3'

const tenants: Partial<TenantEntity>[] = [
  { id: PLATFORM_TENANT_ID, code: 'platform', name: '平台租户', tenantType: 'enterprise', status: true, isPlatform: true },
  { id: TENANT_A_ID, code: 'tenant_a', name: '甲建筑集团', tenantType: 'enterprise', status: true, isPlatform: false },
  { id: TENANT_B_ID, code: 'tenant_b', name: '乙科技公司', tenantType: 'enterprise', status: true, isPlatform: false },
]

const subscriptions: SubscriptionEntity[] = [
  Object.assign(new SubscriptionEntity(), {
    id: 'sub-p',
    tenantId: PLATFORM_TENANT_ID,
    planId: 'p0',
    planName: '平台内置版',
    tierCode: 'enterprise',
    periodType: 'permanent',
    quotasSnapshot: { maxUsers: -1, maxDepts: -1, maxStorageMb: -1, creditsPerPeriod: 0, featureApi: true, featureSso: true, featureExport: true, featureBranding: true },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: PERMANENT_EXPIRE_AT,
  }),
  Object.assign(new SubscriptionEntity(), {
    id: 'sub-a',
    tenantId: TENANT_A_ID,
    planId: 'p1',
    planName: '基础版',
    tierCode: 'basic',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 10, maxDepts: 10, maxStorageMb: -1, creditsPerPeriod: 100, featureApi: false, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: new Date('2099-01-01T00:00:00.000Z'),
  }),
  Object.assign(new SubscriptionEntity(), {
    id: 'sub-b',
    tenantId: TENANT_B_ID,
    planId: 'p1',
    planName: '基础版',
    tierCode: 'basic',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 10, maxDepts: 10, maxStorageMb: -1, creditsPerPeriod: 100, featureApi: false, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: new Date('2099-01-01T00:00:00.000Z'),
  }),
]

// 甲租户仅有 25 共享积分（15 周期 + 10 永久），方便测双池优先扣减、失败退还与余额不足拦截；乙租户 50 积分不受甲消耗影响
const creditAccounts: CreditAccountEntity[] = [
  Object.assign(new CreditAccountEntity(), {
    id: 'acc-a',
    tenantId: TENANT_A_ID,
    periodBalance: 15,
    bonusBalance: 10,
    periodGranted: 15,
    periodStart: new Date('2026-01-01T00:00:00.000Z'),
    periodEnd: new Date('2099-01-01T00:00:00.000Z'),
    totalGranted: '25',
    totalConsumed: '0',
    version: 1,
  }),
  Object.assign(new CreditAccountEntity(), {
    id: 'acc-b',
    tenantId: TENANT_B_ID,
    periodBalance: 50,
    bonusBalance: 0,
    periodGranted: 50,
    periodStart: new Date('2026-01-01T00:00:00.000Z'),
    periodEnd: new Date('2099-01-01T00:00:00.000Z'),
    totalGranted: '50',
    totalConsumed: '0',
    version: 1,
  }),
]
const creditTransactions: CreditTransactionEntity[] = []

const users: Partial<UserEntity>[] = [
  { id: ADMIN_ID, tenantId: PLATFORM_TENANT_ID, username: 'admin', nickname: '平台超管', password: PASSWORD_HASH, status: true },
  { id: USER_A_ID, tenantId: TENANT_A_ID, username: 'alice_bid', nickname: '甲编标员', password: PASSWORD_HASH, status: true },
  { id: USER_B_ID, tenantId: TENANT_B_ID, username: 'bob_bid', nickname: '乙编标员', password: PASSWORD_HASH, status: true },
]
const roles: Partial<RoleEntity>[] = [
  { id: ROLE_SUPER_ID, tenantId: PLATFORM_TENANT_ID, code: 'super_admin', name: '超级管理员', status: true },
  { id: ROLE_A_ID, tenantId: TENANT_A_ID, code: 'tenant_admin', name: '租户管理员', status: true },
  { id: ROLE_B_ID, tenantId: TENANT_B_ID, code: 'tenant_admin', name: '租户管理员', status: true },
]
const userRoles: Partial<UserRoleEntity>[] = [
  { userId: ADMIN_ID, roleId: ROLE_SUPER_ID },
  { userId: USER_A_ID, roleId: ROLE_A_ID },
  { userId: USER_B_ID, roleId: ROLE_B_ID },
]
const bidPerms = ['bid:project:query', 'bid:project:create', 'bid:project:update', 'bid:project:delete', 'bid:project:generate']
const rolePermissions: Partial<RolePermissionEntity>[] = [
  ...bidPerms.map(permission => ({ roleId: ROLE_A_ID, permission })),
  ...bidPerms.map(permission => ({ roleId: ROLE_B_ID, permission })),
]

const projects: BidProjectEntity[] = []
let projSeq = 1
let txSeq = 1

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
    }
    return rec[key] === value
  })
}

const txManager = {
  createQueryBuilder: () => ({
    setLock: () => ({
      where: (_sql: string, params: { tenantId: string }) => ({
        getOne: () => Promise.resolve(creditAccounts.find(a => a.tenantId === params.tenantId) ?? null),
      }),
    }),
  }),
  findOne: (entity: unknown, { where }: { where: Record<string, unknown> }) => {
    if (entity === SubscriptionEntity)
      return Promise.resolve(subscriptions.find(s => matches(s, where)) ?? null)
    if (entity === CreditTransactionEntity)
      return Promise.resolve(creditTransactions.find(t => matches(t, where)) ?? null)
    if (entity === CreditAccountEntity)
      return Promise.resolve(creditAccounts.find(a => matches(a, where)) ?? null)
    return Promise.resolve(null)
  },
  create: (_entity: unknown, data: Partial<CreditTransactionEntity>) =>
    Object.assign(new CreditTransactionEntity(), { createTime: new Date() }, data),
  save: (_entity: unknown, obj: unknown) => {
    if (obj instanceof CreditTransactionEntity) {
      obj.id ??= `tx-${txSeq++}`
      obj.createTime ??= new Date()
      creditTransactions.push(obj)
    }
    return Promise.resolve(obj)
  },
  insert: (_entity: unknown, data: Partial<CreditTransactionEntity>) => {
    creditTransactions.push(Object.assign(new CreditTransactionEntity(), { id: `tx-${txSeq++}`, createTime: new Date() }, data))
    return Promise.resolve({})
  },
}

describe('BidModule 多租户业务隔离与积分扣退 (e2e)', () => {
  let app: INestApplication
  let server: Server
  let adminToken: string
  let tokenA: string
  let tokenB: string
  let projectAId: string
  let projectBId: string

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getDataSourceToken())
      .useValue(dataSourceStub)
      .overrideProvider(getRepositoryToken(TenantEntity))
      .useValue({
        findOne: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(tenants.find(t => matches(t, where)) ?? null),
        find: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(tenants.filter(t => matches(t, where))),
      })
      .overrideProvider(getRepositoryToken(SubscriptionEntity))
      .useValue({
        findOne: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(subscriptions.find(s => matches(s, where)) ?? null),
      })
      .overrideProvider(getRepositoryToken(CreditAccountEntity))
      .useValue({
        findOne: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(creditAccounts.find(a => matches(a, where)) ?? null),
        manager: { transaction: <T>(cb: (m: typeof txManager) => Promise<T>) => cb(txManager) },
      })
      .overrideProvider(getRepositoryToken(CreditTransactionEntity))
      .useValue({
        findAndCount: ({ where }: { where?: Record<string, unknown> }) => {
          const list = creditTransactions.filter(t => matches(t, where))
          return Promise.resolve([list, list.length])
        },
      })
      .overrideProvider(getRepositoryToken(UserEntity))
      .useValue({
        findOne: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(users.find(u => matches(u, where)) ?? null),
      })
      .overrideProvider(getRepositoryToken(RoleEntity))
      .useValue({
        find: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(roles.filter(r => matches(r, where))),
      })
      .overrideProvider(getRepositoryToken(UserRoleEntity))
      .useValue({
        find: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(userRoles.filter(ur => matches(ur, where))),
      })
      .overrideProvider(getRepositoryToken(RolePermissionEntity))
      .useValue({
        find: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(rolePermissions.filter(rp => matches(rp, where))),
      })
      .overrideProvider(getRepositoryToken(BidProjectEntity))
      .useValue({
        findAndCount: ({ where }: { where?: Record<string, unknown> }) => {
          const matched = projects.filter(p => matches(p, where))
          return Promise.resolve([matched, matched.length])
        },
        findOne: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(projects.find(p => matches(p, where)) ?? null),
        create: (data: Partial<BidProjectEntity>) => Object.assign(new BidProjectEntity(), data),
        save: (entity: BidProjectEntity) => {
          entity.id ??= `00000000-0000-4000-8000-00000000009${projSeq++}`
          entity.createTime ??= new Date()
          entity.updateTime = new Date()
          if (!projects.some(p => p.id === entity.id))
            projects.push(entity)
          return Promise.resolve(entity)
        },
        softRemove: (entity: BidProjectEntity) => {
          const idx = projects.findIndex(p => p.id === entity.id)
          if (idx >= 0)
            projects.splice(idx, 1)
          return Promise.resolve(entity)
        },
      })
      .overrideProvider(getRepositoryToken(OperateLogEntity))
      .useValue({ insert: () => Promise.resolve() })
      .overrideProvider(getRepositoryToken(LoginLogEntity))
      .useValue({ insert: () => Promise.resolve() })
      .compile()

    app = moduleFixture.createNestApplication({ rawBody: true })
    app.setGlobalPrefix('api')
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
    await app.init()
    server = app.getHttpServer() as Server

    const login = async (username: string) => {
      const res = await request(server).post('/api/system/auth/login').send({ username, password: 'admin123' }).expect(200)
      return (res.body as ApiResponse<{ token: string }>).data!.token
    }
    adminToken = await login('admin')
    tokenA = await login('alice_bid')
    tokenB = await login('bob_bid')
  })

  afterAll(async () => {
    await app.close()
  })

  it('甲乙两个租户可同时使用相同编号 BID-2026-001，同租户重复编号被拒（400100001）', async () => {
    const resA = await request(server)
      .post('/api/bid/project/create')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ projectCode: 'BID-2026-001', title: '甲企业智慧园区投标', customerName: '高新区管委会', budget: 1200 })
      .expect(200)
    projectAId = (resA.body as ApiResponse<string>).data!

    const resB = await request(server)
      .post('/api/bid/project/create')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ projectCode: 'BID-2026-001', title: '乙企业数据中心投标', customerName: '省能源集团', budget: 2500 })
      .expect(200)
    projectBId = (resB.body as ApiResponse<string>).data!

    // 甲租户重复建相同编号 → 拒绝
    await request(server)
      .post('/api/bid/project/create')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ projectCode: 'BID-2026-001', title: '重复编号测试', customerName: '测试单位', budget: 50 })
      .expect(400)
      .expect((res) => {
        expect((res.body as ApiResponse).code).toBe(BidErrorCode.PROJECT_CODE_DUPLICATE.code)
      })
  })

  it('严格隔离：甲租户列表仅见本项目，且无法单查、生成或删除乙租户项目', async () => {
    const listA = await request(server)
      .get('/api/bid/project/page')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    const pageA = (listA.body as ApiResponse<PageResult<BidProjectVo>>).data!
    expect(pageA.total).toBe(1)
    expect(pageA.list[0]?.id).toBe(projectAId)

    // 跨租户单查 / 生成 / 删除乙项目均抛 400100000
    await request(server)
      .get('/api/bid/project/get')
      .query({ id: projectBId })
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400)
      .expect(res => expect((res.body as ApiResponse).code).toBe(BidErrorCode.PROJECT_NOT_EXISTS.code))

    await request(server)
      .post(`/api/bid/project/${projectBId}/generate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(400)
      .expect(res => expect((res.body as ApiResponse).code).toBe(BidErrorCode.PROJECT_NOT_EXISTS.code))

    await request(server)
      .delete(`/api/bid/project/delete/${projectBId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400)
      .expect(res => expect((res.body as ApiResponse).code).toBe(BidErrorCode.PROJECT_NOT_EXISTS.code))
  })

  it('共享积分闭环：正常生成扣周期池、失败原路退还、余额不足拦截 300500001 且不影响乙租户余额', async () => {
    // 1. 首次生成：甲账户 15 周期 + 10 永久 → 扣 10 周期 → 剩 5 周期 + 10 永久 = 15
    const gen1 = await request(server)
      .post(`/api/bid/project/${projectAId}/generate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ simulateFail: false })
      .expect(200)
    const data1 = (gen1.body as ApiResponse<BidGenerateResultVo>).data!
    expect(data1.creditsCharged).toBe(10)
    expect(data1.remainingBalance).toBe(15)
    expect(data1.project.status).toBe('completed')

    // 2. 模拟失败：先扣 5 周期 + 5 永久 → 失败原路退还 → 恢复为 5 周期 + 10 永久 = 15
    await request(server)
      .post(`/api/bid/project/${projectAId}/generate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ simulateFail: true })
      .expect(400)
      .expect(res => expect((res.body as ApiResponse).code).toBe(BidErrorCode.AI_GENERATE_FAILED.code))
    expect(creditAccounts[0].periodBalance).toBe(5)
    expect(creditAccounts[0].bonusBalance).toBe(10)

    // 3. 再次成功生成：跨双池扣 5 周期 + 5 永久 → 剩 0 周期 + 5 永久 = 5
    await request(server)
      .post(`/api/bid/project/${projectAId}/generate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ simulateFail: false })
      .expect(200)
    expect(creditAccounts[0].periodBalance).toBe(0)
    expect(creditAccounts[0].bonusBalance).toBe(5)

    // 4. 再试一次（余额仅 5 < 10）→ 拦截 CREDIT_INSUFFICIENT（300500001）
    await request(server)
      .post(`/api/bid/project/${projectAId}/generate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ simulateFail: false })
      .expect(400)
      .expect(res => expect((res.body as ApiResponse).code).toBe(TenantErrorCode.CREDIT_INSUFFICIENT.code))

    // 乙租户共享积分完全不受甲影响
    expect(creditAccounts[1].periodBalance).toBe(50)
  })

  it('平台管理员经 X-Tenant-Id 切入乙租户视角可查看乙企业标书项目', async () => {
    const res = await request(server)
      .get('/api/bid/project/page')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Tenant-Id', TENANT_B_ID)
      .expect(200)
    const page = (res.body as ApiResponse<PageResult<BidProjectVo>>).data!
    expect(page.total).toBe(1)
    expect(page.list[0]?.title).toBe('乙企业数据中心投标')
  })
})
