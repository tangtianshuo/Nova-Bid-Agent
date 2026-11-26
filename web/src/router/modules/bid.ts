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
        path: 'project',
        name: 'BidProjectList',
        component: () => import('@/views/bid/project/index.vue'),
        meta: { title: '标书项目', icon: 'project', permission: 'bid:project:query', keepAlive: true },
      },
    ],
  },
]
