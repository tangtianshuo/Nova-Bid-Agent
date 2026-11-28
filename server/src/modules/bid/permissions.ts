/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: bid 模块权限点代码注册表（8 项，全部为租户可见权限，接入启动期多模块聚合）
 */
import type { PermissionPoint } from '../system/permissions'

export const BID_PERMISSION_CODES = {
  PROJECT_QUERY: 'bid:project:query',
  PROJECT_CREATE: 'bid:project:create',
  PROJECT_UPDATE: 'bid:project:update',
  PROJECT_DELETE: 'bid:project:delete',
  PROJECT_GENERATE: 'bid:project:generate',
  PROPOSAL_MANAGE: 'bid:proposal:manage',
  TENDER_PARSE: 'bid:tender:parse',
  STYLE_MANAGE: 'bid:style:manage',
  CHAPTER_MANAGE: 'bid:chapter:manage',
  CHAPTER_GENERATE: 'bid:chapter:generate',
  APPENDIX_MANAGE: 'bid:appendix:manage',
  EXPORT_APPLY: 'bid:export:apply',
  EXPORT_APPROVE: 'bid:export:approve',
  EXPORT_HISTORY: 'bid:export:history',
  DASHBOARD_VIEW: 'bid:dashboard:view',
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
  { code: BID_PERMISSION_CODES.PROPOSAL_MANAGE, label: '投标方案管理' },
  { code: BID_PERMISSION_CODES.TENDER_PARSE, label: '招标文件 AI 解析' },
  { code: BID_PERMISSION_CODES.STYLE_MANAGE, label: '暗标样式方案管理' },
  { code: BID_PERMISSION_CODES.CHAPTER_MANAGE, label: '标书目录与正文编辑' },
  { code: BID_PERMISSION_CODES.CHAPTER_GENERATE, label: 'AI 生成目录与正文' },
  { code: BID_PERMISSION_CODES.APPENDIX_MANAGE, label: '工程专项附表管理' },
  { code: BID_PERMISSION_CODES.EXPORT_APPLY, label: '发起标书导出申请' },
  { code: BID_PERMISSION_CODES.EXPORT_APPROVE, label: '技术标导出审批' },
  { code: BID_PERMISSION_CODES.EXPORT_HISTORY, label: '导出审批历史查询' },
  { code: BID_PERMISSION_CODES.DASHBOARD_VIEW, label: '经营效能看板查看' },
]
