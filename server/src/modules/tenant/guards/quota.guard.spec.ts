import { describe, expect, it, jest } from '@jest/globals'
import type { ExecutionContext } from '@nestjs/common'

import { PLATFORM_TENANT_ID, type QuotaResource } from '../../../common/constants/tenant.constants'
import { TenantErrorCode } from '../error-codes'
import { QuotaGuard } from './quota.guard'

function makeContext(user?: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => 'handler',
    getClass: () => 'controller',
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext
}

function makeGuard(options: {
  resource?: QuotaResource
  tenantType?: 'personal' | 'enterprise'
  maxUsers?: number
  maxDepts?: number
  userCount?: number
  deptCount?: number
}) {
  const reflector = { getAllAndOverride: jest.fn(() => options.resource) }
  const tenantRepo = {
    findOne: jest.fn(() => Promise.resolve({ id: 't-a', tenantType: options.tenantType ?? 'enterprise' })),
  }
  const subRepo = {
    findOne: jest.fn(() => Promise.resolve({
      quotasSnapshot: { maxUsers: options.maxUsers ?? 5, maxDepts: options.maxDepts ?? 3 },
    })),
  }
  const userRepo = { count: jest.fn(() => Promise.resolve(options.userCount ?? 0)) }
  const deptRepo = { count: jest.fn(() => Promise.resolve(options.deptCount ?? 0)) }
  return new QuotaGuard(reflector as never, tenantRepo as never, subRepo as never, userRepo as never, deptRepo as never)
}

describe('QuotaGuard 租户配额守卫', () => {
  it('个人租户已有 1 人时禁止再创建用户（300400001）', async () => {
    const guard = makeGuard({ resource: 'users', tenantType: 'personal', maxUsers: 5, userCount: 1 })
    await expect(
      guard.canActivate(makeContext({ id: 'u1', tenantId: 't-a', userTenantId: 't-a', isPlatformAdmin: false })),
    ).rejects.toMatchObject({ code: TenantErrorCode.QUOTA_EXCEEDED.code })
  })

  it('企业租户达到 maxUsers 上限应拒绝创建用户，且平台代管视角同样受目标租户配额校验', async () => {
    const guard = makeGuard({ resource: 'users', tenantType: 'enterprise', maxUsers: 3, userCount: 3 })
    await expect(
      guard.canActivate(makeContext({
        id: 'admin',
        tenantId: 't-a',
        userTenantId: PLATFORM_TENANT_ID,
        isPlatformAdmin: true,
      })),
    ).rejects.toMatchObject({ code: TenantErrorCode.QUOTA_EXCEEDED.code })
  })

  it('平台租户自身操作应豁免配额限制', async () => {
    const guard = makeGuard({ resource: 'users', maxUsers: 1, userCount: 99 })
    await expect(
      guard.canActivate(makeContext({
        id: 'admin',
        tenantId: PLATFORM_TENANT_ID,
        userTenantId: PLATFORM_TENANT_ID,
        isPlatformAdmin: true,
      })),
    ).resolves.toBe(true)
  })

  it('部门数达到 maxDepts 上限时应拒绝创建部门', async () => {
    const guard = makeGuard({ resource: 'depts', maxDepts: 2, deptCount: 2 })
    await expect(
      guard.canActivate(makeContext({ id: 'u1', tenantId: 't-a', userTenantId: 't-a', isPlatformAdmin: false })),
    ).rejects.toMatchObject({ code: TenantErrorCode.QUOTA_EXCEEDED.code })
  })
})
