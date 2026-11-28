/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书业务路由模块（PascalCase name 对齐 keep-alive 契约）
 */
import type { RouteRecordRaw } from 'vue-router'

export const bidRoutes: RouteRecordRaw[] = [
  {
    path: 'bid',
    name: 'Bid',
    redirect: '/bid/project',
    meta: { title: 'AI 编标业务', icon: 'bid' },
    children: [
      {
        path: 'dashboard',
        name: 'BidDashboard',
        component: () => import('@/views/bid/dashboard/index.vue'),
        meta: { title: '项目看板', icon: 'dashboard', permission: 'bid:dashboard:view', keepAlive: true },
      },
      {
        path: 'project',
        name: 'BidProjectList',
        component: () => import('@/views/bid/project/index.vue'),
        meta: { title: '标书项目', icon: 'project', permission: 'bid:project:query', keepAlive: true },
      },
      {
        path: 'export-approval',
        name: 'BidExportApproval',
        component: () => import('@/views/bid/export-approval/index.vue'),
        meta: { title: '导出审批', icon: 'approval', permission: 'bid:export:history', keepAlive: true },
      },
      {
        path: 'workbench/:proposalId',
        name: 'BidWorkbench',
        component: () => import('@/views/bid/workbench/index.vue'),
        meta: { title: 'AI 编标工作台', hidden: true, permission: 'bid:project:query', keepAlive: false },
      },
    ],
  },
]
