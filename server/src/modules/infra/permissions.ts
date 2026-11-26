/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: infra 基础设施模块权限点代码注册表（租户可见权限，接入启动期多模块聚合）
 */

import type { PermissionPoint } from '../system/permissions'

export const INFRA_PERMISSION_CODES = {
  STORAGE_QUERY: 'infra:storage:query',
  STORAGE_UPLOAD: 'infra:storage:upload',
  STORAGE_DELETE: 'infra:storage:delete',
  TASK_QUERY: 'infra:task:query',
  TASK_CANCEL: 'infra:task:cancel',
} as const

/** infra 模块注册名（须与权限串首段严格一致） */
export const INFRA_MODULE_NAME = 'infra'

export const INFRA_PERMISSIONS: readonly PermissionPoint[] = [
  { code: INFRA_PERMISSION_CODES.STORAGE_QUERY, label: '文件资产查询与下载' },
  { code: INFRA_PERMISSION_CODES.STORAGE_UPLOAD, label: '文件资产上传' },
  { code: INFRA_PERMISSION_CODES.STORAGE_DELETE, label: '文件资产删除' },
  { code: INFRA_PERMISSION_CODES.TASK_QUERY, label: '异步任务查询与订阅' },
  { code: INFRA_PERMISSION_CODES.TASK_CANCEL, label: '异步任务取消' },
]
