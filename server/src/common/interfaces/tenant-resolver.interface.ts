/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户解析端口接口：供 system 层 Guard 与 AuthService 经依赖倒置校验租户，杜绝 system 反向 import tenant 模块
 */
import type { TenantType } from '../constants/tenant.constants'

/** 已解析的租户基础信息（挂载到认证上下文与权限信息出参） */
export interface ResolvedTenant {
  id: string
  code: string
  name: string
  tenantType: TenantType
  status: boolean
  isPlatform: boolean
}

/** 租户解析端口（由 TenantModule 实现并导出） */
export interface ITenantResolver {
  findById(id: string): Promise<ResolvedTenant | null>
}

/** 租户解析端口 DI 令牌 */
export const TENANT_RESOLVER = Symbol('TENANT_RESOLVER')
