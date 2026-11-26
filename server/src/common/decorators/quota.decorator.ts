/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: @Quota 装饰器：标记写接口消耗的租户配额维度（users / depts），由全局 QuotaGuard 拦截校验
 */
import { SetMetadata } from '@nestjs/common'

import type { QuotaResource } from '../constants/tenant.constants'

/** @Quota 装饰器的 metadata key */
export const QUOTA_RESOURCE_KEY = 'tenant:quota-resource'

/** 标注接口需校验的租户配额维度（放 common 避免 system 反向依赖 tenant 模块） */
export const Quota = (resource: QuotaResource): MethodDecorator =>
  SetMetadata(QUOTA_RESOURCE_KEY, resource)
