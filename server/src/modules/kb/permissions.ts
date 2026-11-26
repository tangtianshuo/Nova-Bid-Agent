/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: kb 模块权限点代码注册表（12 项，全部为租户可见权限，接入启动期多模块聚合）
 */

import type { PermissionPoint } from '../system/permissions'

export const KB_PERMISSION_CODES = {
  CATEGORY_MANAGE: 'kb:category:manage',
  DOC_QUERY: 'kb:doc:query',
  DOC_CREATE: 'kb:doc:create',
  DOC_DELETE: 'kb:doc:delete',
  IMAGE_QUERY: 'kb:image:query',
  IMAGE_CREATE: 'kb:image:create',
  IMAGE_DELETE: 'kb:image:delete',
  PRODUCT_QUERY: 'kb:product:query',
  PRODUCT_CREATE: 'kb:product:create',
  PRODUCT_UPDATE: 'kb:product:update',
  PRODUCT_DELETE: 'kb:product:delete',
  SEARCH_QUERY: 'kb:search:query',
} as const

/** kb 模块注册名（须与权限串首段严格一致） */
export const KB_MODULE_NAME = 'kb'

/** 权限点清单：均可供租户管理员分配给租户内角色 */
export const KB_PERMISSIONS: readonly PermissionPoint[] = [
  { code: KB_PERMISSION_CODES.CATEGORY_MANAGE, label: '知识库目录管理' },
  { code: KB_PERMISSION_CODES.DOC_QUERY, label: '文档素材查询' },
  { code: KB_PERMISSION_CODES.DOC_CREATE, label: '文档素材新增' },
  { code: KB_PERMISSION_CODES.DOC_DELETE, label: '文档素材删除' },
  { code: KB_PERMISSION_CODES.IMAGE_QUERY, label: '图片素材查询' },
  { code: KB_PERMISSION_CODES.IMAGE_CREATE, label: '图片素材新增' },
  { code: KB_PERMISSION_CODES.IMAGE_DELETE, label: '图片素材删除' },
  { code: KB_PERMISSION_CODES.PRODUCT_QUERY, label: '产品素材查询' },
  { code: KB_PERMISSION_CODES.PRODUCT_CREATE, label: '产品素材新增' },
  { code: KB_PERMISSION_CODES.PRODUCT_UPDATE, label: '产品素材修改' },
  { code: KB_PERMISSION_CODES.PRODUCT_DELETE, label: '产品素材删除' },
  { code: KB_PERMISSION_CODES.SEARCH_QUERY, label: '知识库混合检索' },
]
