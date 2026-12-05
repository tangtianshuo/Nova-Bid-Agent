// 全链路用例：浏览器页面 → Vite 代理 → 后端 API →（数据库）。
// 依赖后端与 PostgreSQL 就绪；探测失败时整组自动跳过而非报错，避免无数据库环境下 CI 红
import { expect, test } from '@playwright/test'

import { loginViaApi } from './support/auth'

test.beforeEach(async ({ page, request }) => {
  const health = await request.get('http://localhost:3000/api/health').catch(() => null)
  test.skip(!health?.ok(), '后端服务未启动或数据库未就绪（需先配置 server/.env 并启动 pnpm dev:server）')
  await loginViaApi(page, request)
})

test.describe('后端连通性', () => {
  test('首页经 Vite 代理拉通业务看板概览接口并渲染核心 KPI', async ({ page }) => {
    const overviewRespPromise = page.waitForResponse(
      resp => resp.url().includes('/api/bid/dashboard/overview') && resp.request().method() === 'GET',
    )
    await page.goto('/')
    const overviewResp = await overviewRespPromise
    expect(overviewResp.status()).toBe(200)
    await expect(page.getByRole('heading', { name: 'nova-bid-agent' })).toBeVisible()
    await expect(page.getByText('进行中方案')).toBeVisible()
  })
})
