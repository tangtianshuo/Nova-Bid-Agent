/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: @SkipSubscriptionCheck 装饰器：豁免 TenantAccessGuard 的订阅到期校验（保证到期租户仍可登录、查订阅、下单续费）
 */
import { SetMetadata } from '@nestjs/common'

/** @SkipSubscriptionCheck 装饰器的 metadata key */
export const SKIP_SUBSCRIPTION_CHECK_KEY = 'tenant:skip-subscription-check'

/** 标注接口豁免订阅有效期拦截 */
export const SkipSubscriptionCheck = (): MethodDecorator & ClassDecorator =>
  SetMetadata(SKIP_SUBSCRIPTION_CHECK_KEY, true)
