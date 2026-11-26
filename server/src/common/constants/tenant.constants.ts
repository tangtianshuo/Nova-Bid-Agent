/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 多租户全局共享常量：平台租户哨兵 id、租户预设角色标识与跨租户请求头（system 与 tenant 共用，避免循环依赖）
 */

/** 平台租户哨兵固定 id（07x 段首位，合法 UUID v4；存量数据与平台管理员归属此租户） */
export const PLATFORM_TENANT_ID = '00000000-0000-4000-8000-000000000071'

/** 平台租户编码 */
export const PLATFORM_TENANT_CODE = 'platform'

/** 租户管理员预设角色标识（每个非平台租户保护最后一名启用态持有者防自锁） */
export const TENANT_ADMIN_ROLE_CODE = 'tenant_admin'

/** 租户普通成员预设角色标识 */
export const TENANT_MEMBER_ROLE_CODE = 'member'

/** 平台管理员跨租户代管请求头名（HTTP Header 小写键） */
export const TENANT_ID_HEADER = 'x-tenant-id'

/** 租户类型：个人单成员 / 企业多成员 */
export type TenantType = 'personal' | 'enterprise'

/** 租户配额维度：用户数 / 部门数 */
export type QuotaResource = 'users' | 'depts'
