/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: tenant 模块权限点代码注册表（13 项，其中 11 项为 platformOnly 平台专属权限，禁止下放给租户角色）
 */
import type { PermissionPoint } from '../system/permissions'

export const TENANT_PERMISSION_CODES = {
  TENANT_QUERY: 'tenant:tenant:query',
  TENANT_CREATE: 'tenant:tenant:create',
  TENANT_UPDATE: 'tenant:tenant:update',
  TENANT_DELETE: 'tenant:tenant:delete',
  PLAN_QUERY: 'tenant:plan:query',
  PLAN_CREATE: 'tenant:plan:create',
  PLAN_UPDATE: 'tenant:plan:update',
  PLAN_DELETE: 'tenant:plan:delete',
  SUBSCRIPTION_QUERY: 'tenant:subscription:query',
  SUBSCRIPTION_ASSIGN: 'tenant:subscription:assign',
  SUBSCRIPTION_SELF: 'tenant:subscription:self',
  CREDIT_QUERY: 'tenant:credit:query',
  CREDIT_ADJUST: 'tenant:credit:adjust',
} as const

/** tenant 模块注册名（与权限串首段严格一致，启动期 fail-fast 校验） */
export const TENANT_MODULE_NAME = 'tenant'

/** 权限点清单：platformOnly 权限仅平台租户角色可持有 */
export const TENANT_PERMISSIONS: readonly PermissionPoint[] = [
  { code: TENANT_PERMISSION_CODES.TENANT_QUERY, label: '租户查询', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.TENANT_CREATE, label: '租户新增', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.TENANT_UPDATE, label: '租户修改', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.TENANT_DELETE, label: '租户删除', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.PLAN_QUERY, label: '套餐查询', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.PLAN_CREATE, label: '套餐新增', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.PLAN_UPDATE, label: '套餐修改', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.PLAN_DELETE, label: '套餐删除', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.SUBSCRIPTION_QUERY, label: '订阅查询', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.SUBSCRIPTION_ASSIGN, label: '订阅开通与确认', platformOnly: true },
  { code: TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF, label: '租户自助订阅' },
  { code: TENANT_PERMISSION_CODES.CREDIT_QUERY, label: '积分查询' },
  { code: TENANT_PERMISSION_CODES.CREDIT_ADJUST, label: '积分手工调整', platformOnly: true },
]
