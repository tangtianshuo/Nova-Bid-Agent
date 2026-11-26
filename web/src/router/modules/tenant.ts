/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 多租户与订阅路由模块（平台管理页 + 租户自助订阅与积分中心，全部 PascalCase name 对齐 keep-alive 契约）
 */
import type { RouteRecordRaw } from 'vue-router'

export const tenantRoutes: RouteRecordRaw[] = [
  {
    path: 'tenant',
    name: 'Tenant',
    redirect: '/tenant/workspace',
    meta: { title: '租户与订阅', icon: 'tenant' },
    children: [
      {
        path: 'workspace',
        name: 'TenantWorkspace',
        component: () => import('@/views/tenant/workspace/index.vue'),
        meta: { title: '订阅与积分', icon: 'credit', permission: 'tenant:credit:query', keepAlive: true },
      },
      {
        path: 'config',
        name: 'TenantConfig',
        component: () => import('@/views/tenant/config/index.vue'),
        meta: { title: '租户配置', icon: 'config', permission: 'tenant:subscription:self', keepAlive: true },
      },
      {
        path: 'list',
        name: 'TenantList',
        component: () => import('@/views/tenant/tenant/index.vue'),
        meta: { title: '租户管理', icon: 'tenant', permission: 'tenant:tenant:query', keepAlive: true },
      },
      {
        path: 'plan',
        name: 'TenantPlanList',
        component: () => import('@/views/tenant/plan/index.vue'),
        meta: { title: '套餐管理', icon: 'plan', permission: 'tenant:plan:query', keepAlive: true },
      },
      {
        path: 'subscription',
        name: 'TenantSubscriptionList',
        component: () => import('@/views/tenant/subscription/index.vue'),
        meta: { title: '订阅与订单', icon: 'subscription', permission: 'tenant:subscription:query', keepAlive: true },
      },
    ],
  },
]
