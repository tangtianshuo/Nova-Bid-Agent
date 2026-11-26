/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 基础设施路由模块（对象存储资产管理 + 异步任务中心，全部 PascalCase name 对齐 keep-alive 契约）
 */
import type { RouteRecordRaw } from 'vue-router'

export const infraRoutes: RouteRecordRaw[] = [
  {
    path: 'infra',
    name: 'Infra',
    redirect: '/infra/storage',
    meta: { title: '基础设施中心', icon: 'infra' },
    children: [
      {
        path: 'storage',
        name: 'InfraStorage',
        component: () => import('@/views/infra/storage/index.vue'),
        meta: { title: '文件与存储空间', icon: 'storage', permission: 'infra:storage:query', keepAlive: true },
      },
      {
        path: 'task',
        name: 'InfraTask',
        component: () => import('@/views/infra/task/index.vue'),
        meta: { title: '异步任务中心', icon: 'task', permission: 'infra:task:query', keepAlive: true },
      },
    ],
  },
]
