/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识资产管理路由模块（PascalCase name 对齐 keep-alive 契约）
 */

import type { RouteRecordRaw } from 'vue-router'

export const kbRoutes: RouteRecordRaw[] = [
  {
    path: 'kb',
    name: 'Kb',
    redirect: '/kb/doc',
    meta: { title: '知识资产管理', icon: 'kb' },
    children: [
      {
        path: 'doc',
        name: 'KbDocList',
        component: () => import('@/views/kb/doc/index.vue'),
        meta: { title: '文档素材', icon: 'kb-doc', permission: 'kb:doc:query', keepAlive: true },
      },
      {
        path: 'image',
        name: 'KbImageList',
        component: () => import('@/views/kb/image/index.vue'),
        meta: { title: '图片素材', icon: 'kb-image', permission: 'kb:image:query', keepAlive: true },
      },
      {
        path: 'product',
        name: 'KbProductList',
        component: () => import('@/views/kb/product/index.vue'),
        meta: { title: '产品素材', icon: 'kb-product', permission: 'kb:product:query', keepAlive: true },
      },
    ],
  },
]
