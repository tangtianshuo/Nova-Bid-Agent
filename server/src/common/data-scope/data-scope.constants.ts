/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户内数据范围权限枚举（DataScope）：解决同一企业内不同分公司/部门标书互不可见的隔离诉求
 */

export enum DataScopeType {
  /** 本租户全部数据（租户管理员默认） */
  ALL = 1,
  /** 本部门及以下所有子部门数据 */
  DEPT_AND_CHILD = 2,
  /** 仅本部门数据 */
  DEPT_ONLY = 3,
  /** 仅本人创建（或显式加入协作者白名单）的数据 */
  SELF = 4,
}

export interface ResolvedDataScope {
  scope: DataScopeType
  userId: string
  tenantId: string
  userDeptId: string | null
  allowedDeptIds: string[]
}
