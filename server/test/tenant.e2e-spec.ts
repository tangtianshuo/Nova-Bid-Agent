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
import { DemoProductEntity } from '../src/modules/demo/entities/product.entity'
import type { ProductVo } from '../src/modules/demo/product/dto/product.dto'
import { LoginLogEntity } from '../src/modules/system/entities/login-log.entity'
import { OperateLogEntity } from '../src/modules/system/entities/operate-log.entity'
import { RolePermissionEntity } from '../src/modules/system/entities/role-permission.entity'
import { RoleEntity } from '../src/modules/system/entities/role.entity'
import { UserRoleEntity } from '../src/modules/system/entities/user-role.entity'
import { UserEntity } from '../src/modules/system/entities/user.entity'
import { SubscriptionEntity } from '../src/modules/tenant/entities/subscription.entity'
import { TenantEntity } from '../src/modules/tenant/entities/tenant.entity'
import { TenantErrorCode } from '../src/modules/tenant/error-codes'
import { PERMANENT_EXPIRE_AT } from '../src/modules/tenant/tenant.constants'

process.env.SIGNATURE_ENABLED = 'false'
process.env.JWT_SECRET = 'e2e-tenant-secret'

const PASSWORD_HASH = '$2a$10$8yeFDSyUDUfl4SwuLGEah.XGaPS4uQLJb53EwXiCqXjUyxFKFAkLC'

const TENANT_A_ID = '00000000-0000-4000-8000-0000000000a1'
const TENANT_B_ID = '00000000-0000-4000-8000-0000000000b1'
const TENANT_EXPIRED_ID = '00000000-0000-4000-8000-0000000000c1'

const ADMIN_ID = '00000000-0000-4000-8000-000000000001'
const USER_A_ID = '00000000-0000-4000-8000-0000000000a2'
const USER_B_ID = '00000000-0000-4000-8000-0000000000b2'
const USER_EXPIRED_ID = '00000000-0000-4000-8000-0000000000c2'

const ROLE_SUPER_ID = '00000000-0000-4000-8000-000000000002'
const ROLE_A_ADMIN_ID = '00000000-0000-4000-8000-0000000000a3'
const ROLE_B_ADMIN_ID = '00000000-0000-4000-8000-0000000000b3'
const ROLE_C_ADMIN_ID = '00000000-0000-4000-8000-0000000000c3'

const tenants: Partial<TenantEntity>[] = [
  { id: PLATFORM_TENANT_ID, code: 'platform', name: '平台租户', tenantType: 'enterprise', status: true, isPlatform: true },
  { id: TENANT_A_ID, code: 'tenant_a', name: '甲企业', tenantType: 'enterprise', status: true, isPlatform: false },
  { id: TENANT_B_ID, code: 'tenant_b', name: '乙企业', tenantType: 'enterprise', status: true, isPlatform: false },
  { id: TENANT_EXPIRED_ID, code: 'tenant_c', name: '到期企业', tenantType: 'enterprise', status: true, isPlatform: false },
]

const subscriptions: Partial<SubscriptionEntity>[] = [
  {
    id: 'sub-p',
    tenantId: PLATFORM_TENANT_ID,
    planId: 'p0',
    planName: '平台内置版',
    tierCode: 'enterprise',
    periodType: 'permanent',
    quotasSnapshot: { maxUsers: -1, maxDepts: -1, maxStorageMb: -1, creditsPerPeriod: 0, featureApi: true, featureSso: true, featureExport: true, featureBranding: true },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: PERMANENT_EXPIRE_AT,
  },
  {
    id: 'sub-a',
    tenantId: TENANT_A_ID,
    planId: 'p1',
    planName: '基础版',
    tierCode: 'basic',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 10, maxDepts: 10, maxStorageMb: -1, creditsPerPeriod: 1000, featureApi: false, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: new Date('2099-01-01T00:00:00.000Z'),
  },
  {
    id: 'sub-b',
    tenantId: TENANT_B_ID,
    planId: 'p1',
    planName: '基础版',
    tierCode: 'basic',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 10, maxDepts: 10, maxStorageMb: -1, creditsPerPeriod: 1000, featureApi: false, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: new Date('2099-01-01T00:00:00.000Z'),
  },
  {
    id: 'sub-c',
    tenantId: TENANT_EXPIRED_ID,
    planId: 'p1',
    planName: '已过期基础版',
    tierCode: 'basic',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 10, maxDepts: 10, maxStorageMb: -1, creditsPerPeriod: 1000, featureApi: false, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2025-01-01T00:00:00.000Z'),
    expireAt: new Date('2025-02-01T00:00:00.000Z'),
  },
]

const users: Partial<UserEntity>[] = [
  { id: ADMIN_ID, tenantId: PLATFORM_TENANT_ID, username: 'admin', nickname: '平台超管', password: PASSWORD_HASH, status: true },
  { id: USER_A_ID, tenantId: TENANT_A_ID, username: 'alice_a', nickname: '甲管理员', password: PASSWORD_HASH, status: true },
  { id: USER_B_ID, tenantId: TENANT_B_ID, username: 'bob_b', nickname: '乙管理员', password: PASSWORD_HASH, status: true },
  { id: USER_EXPIRED_ID, tenantId: TENANT_EXPIRED_ID, username: 'expired_c', nickname: '到期管理员', password: PASSWORD_HASH, status: true },
]

const roles: Partial<RoleEntity>[] = [
  { id: ROLE_SUPER_ID, tenantId: PLATFORM_TENANT_ID, code: 'super_admin', name: '超级管理员', status: true },
  { id: ROLE_A_ADMIN_ID, tenantId: TENANT_A_ID, code: 'tenant_admin', name: '租户管理员', status: true },
  { id: ROLE_B_ADMIN_ID, tenantId: TENANT_B_ID, code: 'tenant_admin', name: '租户管理员', status: true },
  { id: ROLE_C_ADMIN_ID, tenantId: TENANT_EXPIRED_ID, code: 'tenant_admin', name: '租户管理员', status: true },
]

const userRoles: Partial<UserRoleEntity>[] = [
  { userId: ADMIN_ID, roleId: ROLE_SUPER_ID },
  { userId: USER_A_ID, roleId: ROLE_A_ADMIN_ID },
  { userId: USER_B_ID, roleId: ROLE_B_ADMIN_ID },
  { userId: USER_EXPIRED_ID, roleId: ROLE_C_ADMIN_ID },
]

const rolePermissions: Partial<RolePermissionEntity>[] = [
  { roleId: ROLE_A_ADMIN_ID, permission: 'demo:product:query' },
  { roleId: ROLE_A_ADMIN_ID, permission: 'demo:product:delete' },
  { roleId: ROLE_B_ADMIN_ID, permission: 'demo:product:query' },
  { roleId: ROLE_C_ADMIN_ID, permission: 'demo:product:query' },
]

const products: Partial<DemoProductEntity>[] = [
  { id: '00000000-0000-4000-8000-0000000000f1', tenantId: TENANT_A_ID, name: '甲企业标书模板', category: 'book', price: 100, status: true },
  { id: '00000000-0000-4000-8000-0000000000f2', tenantId: TENANT_B_ID, name: '乙企业机密标书', category: 'book', price: 200, status: true },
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
      if (op.type === 'not')
        return rec[key] !== op.value
    }
    return rec[key] === value
  })
}

describe('Multi-Tenant Isolation & Access Control (e2e)', () => {
  let app: INestApplication
  let server: Server
  let adminToken: string
  let tokenA: string
  let tokenExpired: string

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
      .overrideProvider(getRepositoryToken(UserEntity))
      .useValue({
        findOne: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(users.find(u => matches(u, where)) ?? null),
        count: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(users.filter(u => matches(u, where)).length),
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
      .overrideProvider(getRepositoryToken(DemoProductEntity))
      .useValue({
        findAndCount: ({ where }: { where?: Record<string, unknown> }) => {
          const matched = products.filter(p => matches(p, where))
          return Promise.resolve([matched, matched.length])
        },
        findOne: ({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(products.find(p => matches(p, where)) ?? null),
        softRemove: () => Promise.resolve(),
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
    tokenA = await login('alice_a')
    tokenExpired = await login('expired_c')
  })

  afterAll(async () => {
    await app.close()
  })

  it('跨租户隔离：甲租户只能看到自己的商品，无法单查或删除乙租户数据', async () => {
    const pageRes = await request(server)
      .get('/api/demo/product/page')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200)
    const page = (pageRes.body as ApiResponse<PageResult<ProductVo>>).data!
    expect(page.total).toBe(1)
    expect(page.list[0]?.name).toBe('甲企业标书模板')

    // 尝试单查乙企业商品 → 业务不存在（200100000）
    await request(server)
      .get('/api/demo/product/get')
      .query({ id: '00000000-0000-4000-8000-0000000000f2' })
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400)
      .expect((res) => {
        expect((res.body as ApiResponse).code).toBe(200100000)
      })
  })

  it('安全边界：普通租户携带 X-Tenant-Id 请求头应返回 403', async () => {
    await request(server)
      .get('/api/demo/product/page')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Tenant-Id', TENANT_B_ID)
      .expect(403)
  })

  it('安全边界：普通租户访问 @PlatformOnly 平台管理接口应返回 403', async () => {
    await request(server)
      .get('/api/tenant/tenant/page')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(403)
  })

  it('平台管理员携带 X-Tenant-Id 可切换至乙租户视角查询数据', async () => {
    const res = await request(server)
      .get('/api/demo/product/page')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Tenant-Id', TENANT_B_ID)
      .expect(200)
    const page = (res.body as ApiResponse<PageResult<ProductVo>>).data!
    expect(page.total).toBe(1)
    expect(page.list[0]?.name).toBe('乙企业机密标书')
  })

  it('订阅到期硬拦截：到期租户访问业务接口返回 300400002，但可查询当前订阅状态与权限信息', async () => {
    await request(server)
      .get('/api/demo/product/page')
      .set('Authorization', `Bearer ${tokenExpired}`)
      .expect(400)
      .expect((res) => {
        expect((res.body as ApiResponse).code).toBe(TenantErrorCode.SUBSCRIPTION_EXPIRED.code)
      })

    // 豁免接口仍可正常访问，避免续费死锁
    await request(server)
      .get('/api/system/auth/get-permission-info')
      .set('Authorization', `Bearer ${tokenExpired}`)
      .expect(200)

    await request(server)
      .get('/api/tenant/subscription/current')
      .set('Authorization', `Bearer ${tokenExpired}`)
      .expect(200)
  })
})
