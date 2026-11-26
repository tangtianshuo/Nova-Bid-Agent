/*
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 请求级异步上下文（AsyncLocalStorage）——为审计填充等横切设施提供「当前操作人」通路
 */
import { AsyncLocalStorage } from 'node:async_hooks'

import { PLATFORM_TENANT_ID, type TenantType } from '../constants/tenant.constants'

interface RequestContextStore {
  /** 当前操作人（用户 id）；由 JwtAuthGuard 回填 */
  userId?: string
  /** 当前请求生效租户 id（普通用户 = 本人所属租户；平台管理员携带 X-Tenant-Id 时 = 目标代管租户） */
  tenantId?: string
  /** 当前操作人自身所属租户 id（平台跨租户代管时保持为 PLATFORM_TENANT_ID） */
  userTenantId?: string
  /** 当前操作人是否为平台租户用户 */
  isPlatformAdmin?: boolean
  /** 当前生效租户类型 */
  tenantType?: TenantType
}

const storage = new AsyncLocalStorage<RequestContextStore>()

export const requestContext = {
  /** 请求中间件调用：开启请求级异步上下文域，域内所有异步链路共享 store */
  run<T>(store: RequestContextStore, callback: () => T): T {
    return storage.run(store, callback)
  },

  /** 当前操作人 id；域外调用或未设置时为 undefined */
  get userId(): string | undefined {
    return storage.getStore()?.userId
  },

  /** 当前请求生效租户 id；域外调用或未设置时为 undefined */
  get tenantId(): string | undefined {
    return storage.getStore()?.tenantId
  },

  /** 取当前生效租户 id；未设置时回落平台租户哨兵（兜底兼容单元测试） */
  getTenantIdOrPlatform(): string {
    return storage.getStore()?.tenantId ?? PLATFORM_TENANT_ID
  },

  /** 当前操作人自身所属租户 id */
  get userTenantId(): string | undefined {
    return storage.getStore()?.userTenantId
  },

  /** 当前操作人是否属于平台租户 */
  get isPlatformAdmin(): boolean {
    return storage.getStore()?.isPlatformAdmin ?? false
  },

  /** 当前生效租户类型 */
  get tenantType(): TenantType | undefined {
    return storage.getStore()?.tenantType
  },

  /** 回填操作人（store 为可变对象，Guard 解出 token 后写入即可） */
  setUserId(userId: string): void {
    const store = storage.getStore()
    if (store) {
      store.userId = userId
    }
  },

  /** 回填多租户上下文（JwtAuthGuard 校验完用户与租户后写入） */
  setTenantContext(params: {
    tenantId: string
    userTenantId: string
    isPlatformAdmin: boolean
    tenantType?: TenantType
  }): void {
    const store = storage.getStore()
    if (store) {
      store.tenantId = params.tenantId
      store.userTenantId = params.userTenantId
      store.isPlatformAdmin = params.isPlatformAdmin
      store.tenantType = params.tenantType
    }
  },
}
