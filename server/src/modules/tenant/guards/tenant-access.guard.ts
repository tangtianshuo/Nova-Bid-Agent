/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 全局租户准入守卫：校验 @PlatformOnly 平台硬门槛与租户订阅有效期（付费到期硬拦截 300400002）
 */
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { REQUEST_USER_KEY, type AuthUser } from '../../../common/decorators/current-user.decorator'
import { PLATFORM_ONLY_KEY } from '../../../common/decorators/platform-only.decorator'
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator'
import { SKIP_SUBSCRIPTION_CHECK_KEY } from '../../../common/decorators/skip-subscription.decorator'
import { businessError } from '../../../common/exceptions/business-error'
import { TenantErrorCode } from '../error-codes'
import { SubscriptionService } from '../subscription/subscription.service'

@Injectable()
export class TenantAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()]
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)
    if (isPublic)
      return true

    const request = context.switchToHttp().getRequest<Request & Record<string, unknown>>()
    const user = request[REQUEST_USER_KEY] as AuthUser | undefined
    if (!user)
      return true

    // 1. 平台专属接口硬门槛（不单靠 RBAC，普通租户用户一律 403）
    const isPlatformOnly = this.reflector.getAllAndOverride<boolean>(PLATFORM_ONLY_KEY, targets)
    if (isPlatformOnly && !user.isPlatformAdmin)
      throw new ForbiddenException('仅平台管理员可执行该操作')

    // 2. 豁免订阅检查的接口（登录/登出/改密/查权限/查订阅与套餐/自助下单/查积分）
    const skipSub = this.reflector.getAllAndOverride<boolean>(SKIP_SUBSCRIPTION_CHECK_KEY, targets)
    if (skipSub)
      return true

    // 3. 平台管理员操作（含跨租户代管排查）豁免到期拦截
    if (user.isPlatformAdmin || user.tenantId === PLATFORM_TENANT_ID)
      return true

    // 4. 租户用户：校验订阅实时有效期（expire_at > now），付费到期硬拦截 300400002
    const active = await this.subscriptionService.isTenantSubscriptionActive(user.tenantId)
    if (!active)
      throw businessError(TenantErrorCode.SUBSCRIPTION_EXPIRED.message, {
        code: TenantErrorCode.SUBSCRIPTION_EXPIRED,
      })

    return true
  }
}
