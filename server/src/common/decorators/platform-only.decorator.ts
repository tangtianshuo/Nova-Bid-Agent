/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: @PlatformOnly 装饰器：标记仅平台租户用户可访问的控制器或接口（独立于 RBAC 的硬隔离门槛）
 */
import { SetMetadata } from '@nestjs/common'

/** @PlatformOnly 装饰器的 metadata key */
export const PLATFORM_ONLY_KEY = 'tenant:platform-only'

/** 标注接口/控制器仅限平台租户用户访问 */
export const PlatformOnly = (): MethodDecorator & ClassDecorator =>
  SetMetadata(PLATFORM_ONLY_KEY, true)
