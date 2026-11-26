import { describe, expect, it, jest } from '@jest/globals'
import { ForbiddenException, type ExecutionContext } from '@nestjs/common'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { PLATFORM_ONLY_KEY } from '../../../common/decorators/platform-only.decorator'
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator'
import { SKIP_SUBSCRIPTION_CHECK_KEY } from '../../../common/decorators/skip-subscription.decorator'
import { TenantErrorCode } from '../error-codes'
import { TenantAccessGuard } from './tenant-access.guard'

function makeContext(user?: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => 'handler',
    getClass: () => 'controller',
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext
}

function makeGuard(options: {
  isPublic?: boolean
  isPlatformOnly?: boolean
  skipSub?: boolean
  subActive?: boolean
}) {
  const reflector = {
    getAllAndOverride: jest.fn((key: string) => {
      if (key === IS_PUBLIC_KEY)
        return options.isPublic ?? false
      if (key === PLATFORM_ONLY_KEY)
        return options.isPlatformOnly ?? false
      if (key === SKIP_SUBSCRIPTION_CHECK_KEY)
        return options.skipSub ?? false
      return false
    }),
  }
  const subscriptionService = {
    isTenantSubscriptionActive: jest.fn(() => Promise.resolve(options.subActive ?? true)),
  }
  return new TenantAccessGuard(reflector as never, subscriptionService as never)
}

describe('TenantAccessGuard 租户准入守卫', () => {
  it('普通租户用户访问 @PlatformOnly 接口应抛 403', async () => {
    const guard = makeGuard({ isPlatformOnly: true })
    await expect(
      guard.canActivate(makeContext({ id: 'u1', tenantId: 't-a', userTenantId: 't-a', isPlatformAdmin: false })),
    ).rejects.toThrow(ForbiddenException)
  })

  it('付费订阅到期访问普通业务接口应抛 SUBSCRIPTION_EXPIRED（300400002）', async () => {
    const guard = makeGuard({ subActive: false })
    await expect(
      guard.canActivate(makeContext({ id: 'u1', tenantId: 't-a', userTenantId: 't-a', isPlatformAdmin: false })),
    ).rejects.toMatchObject({ code: TenantErrorCode.SUBSCRIPTION_EXPIRED.code })
  })

  it('订阅到期访问 @SkipSubscriptionCheck 接口应放行（保障查询订阅与续费）', async () => {
    const guard = makeGuard({ skipSub: true, subActive: false })
    await expect(
      guard.canActivate(makeContext({ id: 'u1', tenantId: 't-a', userTenantId: 't-a', isPlatformAdmin: false })),
    ).resolves.toBe(true)
  })

  it('平台管理员跨租户排查到期租户应豁免到期拦截', async () => {
    const guard = makeGuard({ subActive: false })
    await expect(
      guard.canActivate(makeContext({
        id: 'admin',
        tenantId: 't-expired',
        userTenantId: PLATFORM_TENANT_ID,
        isPlatformAdmin: true,
      })),
    ).resolves.toBe(true)
  })
})
