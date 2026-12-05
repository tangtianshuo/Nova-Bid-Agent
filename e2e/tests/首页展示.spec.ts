// 纯前端链路用例：不依赖后端服务，验证 nova-bid-agent 业务首页品牌展示、定位语与四步编标导览（认证态经路由 mock 建立）
import { expect, test } from '@playwright/test'

import { mockAuthState } from './support/auth'

test.beforeEach(async ({ page }) => {
  await mockAuthState(page)
})

test.describe('首页展示', () => {
  test('品牌标题、定位语与 AI 四步编标流水线可见', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'nova-bid-agent' })).toBeVisible()
    await expect(page.getByText('AI 驱动的智能招投标编标工作台')).toBeVisible()
    await expect(page.getByText('AI 四步编标流水线')).toBeVisible()
  })

  test('无看板权限时平滑展示能力亮点而不报错', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('招标文件 AI 深度解析')).toBeVisible()
    await expect(page.getByText('多方案并行与流式编标')).toBeVisible()
    await expect(page.getByText('暗标合规体检与一键导出')).toBeVisible()
  })
})
