/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: bid 模块权限点代码注册表（5 项，全部为租户可见权限，接入启动期多模块聚合）
 */
import type { PermissionPoint } from '../system/permissions'

export const BID_PERMISSION_CODES = {
  PROJECT_QUERY: 'bid:project:query',
  PROJECT_CREATE: 'bid:project:create',
  PROJECT_UPDATE: 'bid:project:update',
  PROJECT_DELETE: 'bid:project:delete',
  PROJECT_GENERATE: 'bid:project:generate',
} as const

/** bid 模块注册名（须与权限串首段严格一致） */
export const BID_MODULE_NAME = 'bid'

/** 权限点清单：均可供租户管理员分配给租户内角色 */
export const BID_PERMISSIONS: readonly PermissionPoint[] = [
  { code: BID_PERMISSION_CODES.PROJECT_QUERY, label: '标书项目查询' },
  { code: BID_PERMISSION_CODES.PROJECT_CREATE, label: '标书项目新增' },
  { code: BID_PERMISSION_CODES.PROJECT_UPDATE, label: '标书项目修改' },
  { code: BID_PERMISSION_CODES.PROJECT_DELETE, label: '标书项目删除' },
  { code: BID_PERMISSION_CODES.PROJECT_GENERATE, label: 'AI 生成标书大纲' },
]
