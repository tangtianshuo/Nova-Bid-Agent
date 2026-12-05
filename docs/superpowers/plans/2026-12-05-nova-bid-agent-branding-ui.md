# nova-bid-agent 前端品牌化与质感升级实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将前端品牌全面升级为 `nova-bid-agent`（含 AI 生成的专属 Logo 资产），实施「智标蓝 · 精密政企 SaaS」明暗双主题质感升级，并将脚手架首页重构为真正的 AI 编标业务指挥台。

**Architecture:** 严格遵守 `rules/branding.md`（仅在用户可见 UI 层做品牌化，不改 `--n1-*` 与 `N1Table` 框架前缀）。顶栏品牌经框架 `layout:logo` 槽位注册表接入；主题色阶收口在 `tokens.css` / `element-overrides.css` / `vxe-overrides.css`；`http.ts` 增加向后兼容的 `silentError` 选项支持首页静默降级与到期订阅引导；业务首页按权限门控复用现有 `bid/dashboard` 与 `tenant/credit` 接口。

**Tech Stack:** Vue 3.5 + TypeScript + Vite 8 + Pinia 4 + Element Plus 2 + vxe-table 4 + ECharts 6 + Vitest + Playwright

**Spec:** `docs/superpowers/specs/2026-12-05-nova-bid-agent-branding-ui-design.md`

## Global Constraints

- 品牌改造严格限定在用户可见 UI 层（产品名 `nova-bid-agent`、Logo、标题、文案）；保留 `--n1-*` CSS 变量、`N1Table` 组件、`N1_*` 存储键与原目录/文件名（见 `rules/branding.md`）。
- 不改动后端代码与数据库结构；不引入 Tailwind 或 Sass 等新样式构建依赖。
- 代码规范：无分号、单引号、2 空格缩进、import 分组排序、多行保留尾逗号；修改已有文件时保留原头部注释中的作者与创建时间。
- 提交信息格式（lefthook 强校验）：`【动作】模块 - 内容概述`（如 `【优化】web - 升级智标蓝双主题设计 token 与布局质感`）。
- 必须保留全部既有交互/选择器契约：登录页 placeholder（`请输入登录账号` / `请输入登录密码`）、按钮 `登 录`、顶栏 `.user-entry`、侧栏 `role=menubar` / `menuitem 首页` / `title="收起侧栏"`、主题按钮 `title="主题设置"`、页签 `.n1-tag[data-fullpath]`。
- 暗色模式覆写必须沿用 `:root, html.dark` 并列选择器，防止 Element Plus `dark/css-vars.css` 压制主色；浅色/深色正文及主按钮对比度 ≥ WCAG AA 4.5:1。
- 禁止使用 Emoji 充当 UI 图标；所有可交互元素具备 `:focus-visible` 焦点环；遵循 `prefers-reduced-motion: reduce`。

## Review Focus

- **无 `bid:dashboard:view` 或 `tenant:credit:query` 权限的用户（含纯前端 e2e `mockAuthState` 默认态）访问 `/home`**：首页不得发起无权请求，须平滑展示降级能力入口卡片，避免 401/403 误跳登录或弹错（由 Task 4 单测覆盖）。
- **已到期付费租户持有 `bid:dashboard:view` 访问 `/home` 返回 `300400002`**：`http.ts` 的 `silentError: true` 须拦截错误 toast 且保留 `ApiError(300400002)` 抛出，首页温和渲染续费提示条而非双报错弹窗（由 Task 3 与 Task 4 单测覆盖）。
- **`http.ts` 开启 `silentError: true` 时仍遇到 HTTP 401**：401 属于会话失效，仍须清空令牌并跳转 `/login?redirect=`，不可被 `silentError` 吞掉（由 Task 3 单测覆盖）。
- **项目看板在运行时切换明暗主题（`app.setTheme('dark')`）**：ECharts 饼图与柱状图的图例、坐标轴文字、分割线与 tooltip 须即时同步更新，不能残留暗底黑字（由 Task 6 单测覆盖）。
- **窄屏（≤ 768px）访问登录/注册分栏页与业务首页**：左侧品牌展示栏须平滑折行或收敛为顶部品牌头，KPI 网格与主双栏须自动降为单栏，禁止出现页面级横向滚动条（由 Task 4、Task 5 响应式 CSS 与验证检查覆盖）。

---

## File Structure

- **Create:**
  - `design-system/nova-bid-agent/MASTER.md` — `ui-ux-pro-max` 持久化设计基准
  - `web/public/logo.png` — 生成的 `nova-bid-agent` 品牌 Logo（兼 Favicon）
  - `web/src/assets/brand/nova-logo.png` — Vue 组件静态打包引用的品牌 Logo
  - `web/src/config/brand.ts` — 品牌名、标语、亮点、四步工作流元数据常量
  - `web/src/components/brand/NovaLogo.vue` + `NovaLogo.spec.ts` — 顶栏品牌槽位组件与单测
  - `web/src/components/brand/AuthBrandShowcase.vue` — 登录/注册页复用的品牌价值展示侧栏
  - `web/src/views/HomeView.spec.ts` — 新业务首页组件单测
  - `web/src/views/login/index.spec.ts` — 登录门面与契约单测
  - `web/src/views/bid/dashboard/index.spec.ts` — 项目看板暗色图表适配单测
- **Modify:**
  - `web/index.html`, `web/src/router/guard.ts`, `web/src/main.ts`, `web/src/layouts/default/defaults/DefaultLogo.vue`
  - `web/src/styles/tokens.css`, `web/src/styles/element-overrides.css`, `web/src/styles/vxe-overrides.css`, `web/src/styles/index.css`
  - `web/src/layouts/default/components/LayoutHeader.vue`, `LayoutSidebar.vue`, `TagsBar.vue`
  - `web/src/layouts/default/defaults/DefaultHeaderTool.vue`, `DefaultUserDropdown.vue`
  - `web/src/api/http.ts`, `web/src/api/http.spec.ts`, `web/src/api/bid/dashboard.ts`, `web/src/api/tenant/credit.ts`
  - `web/src/views/HomeView.vue`, `web/src/views/login/index.vue`, `web/src/views/register/index.vue`, `web/src/views/NotFoundView.vue`
  - `web/src/views/bid/dashboard/index.vue`, `web/src/views/bid/workbench/index.vue`
  - `e2e/tests/首页展示.spec.ts`, `e2e/tests/布局与多标签.spec.ts`, `e2e/tests/登录链路.spec.ts`, `e2e/tests/后端连通性.spec.ts`
  - `docs/前端/布局与风格设计.md`

---

### Task 1: 品牌资产、Logo 图片生成与顶栏品牌槽位接入

**Files:**
- Create: `design-system/nova-bid-agent/MASTER.md`
- Create: `web/public/logo.png`
- Create: `web/src/assets/brand/nova-logo.png`
- Create: `web/src/config/brand.ts`
- Create: `web/src/components/brand/NovaLogo.vue`
- Create: `web/src/components/brand/NovaLogo.spec.ts`
- Modify: `web/index.html`
- Modify: `web/src/router/guard.ts:64-67`
- Modify: `web/src/layouts/default/defaults/DefaultLogo.vue`
- Modify: `web/src/main.ts:19-38`

**Interfaces:**
- Produces (`web/src/config/brand.ts`):
  - `BRAND_NAME = 'nova-bid-agent'`
  - `BRAND_TAGLINE: string`
  - `BRAND_SUBTITLE: string`
  - `BRAND_HIGHLIGHTS: ReadonlyArray<{ title: string, desc: string, icon: string }>`
  - `BRAND_WORKFLOW_STEPS: ReadonlyArray<{ step: string, title: string, desc: string }>`
- Produces (`web/src/components/brand/NovaLogo.vue`): 无 props，通过 `SLOT_KEYS.layoutLogo` 注册覆盖顶栏品牌区。

- [ ] **Step 1: 持久化设计系统基准并生成 `nova-bid-agent` 专属 Logo 图片**

运行 `ui-ux-pro-max` 脚本落盘 `design-system/nova-bid-agent/MASTER.md`：
```bash
python3 "/Volumes/拓展/Projects/Nova-Bid-Agent/.agents/skills/ui-ux-pro-max/scripts/search.py" "AI enterprise B2B SaaS bidding workspace dashboard" --design-system --persist --variance 5 --motion 4 --density 6 -p "nova-bid-agent" --output-dir "/Volumes/拓展/Projects/Nova-Bid-Agent"
```
调用 `image-generator` 生成 `nova-bid-agent` 极简几何 Logo（方形圆角友好构图、星芒 Nova + 标书折页/笔锋 Bid 意象、智标蓝 `#2563EB` 至深海蓝 `#1E3A8A` 精密渐变质感、干净纯底便于裁切与小尺寸识别），检查视觉效果满意后分别复制到 `web/public/logo.png` 与 `web/src/assets/brand/nova-logo.png`。

- [ ] **Step 2: 创建 `web/src/config/brand.ts` 集中管理品牌元数据**

定义 `BRAND_NAME = 'nova-bid-agent'`、`BRAND_TAGLINE = 'AI 驱动的智能招投标编标工作台'`、`BRAND_SUBTITLE`、`BRAND_HIGHLIGHTS`（3 条核心能力）与 `BRAND_WORKFLOW_STEPS`（4 步 AI 编标流水线导览数据）。

- [ ] **Step 3: 编写 `NovaLogo.spec.ts` 失败测试**

```ts
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import NovaLogo from './NovaLogo.vue'

const pushMock = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push: pushMock }) }))

describe('NovaLogo', () => {
  it('应渲染 nova-bid-agent 品牌名、AI 标识与 Logo 图片，点击可跳回首页', async () => {
    const wrapper = mount(NovaLogo)
    expect(wrapper.text()).toContain('nova-bid-agent')
    expect(wrapper.find('img').attributes('alt')).toBe('nova-bid-agent')
    await wrapper.trigger('click')
    expect(pushMock).toHaveBeenCalledWith('/home')
  })
})
```

- [ ] **Step 4: 运行测试确认失败**

Run: `pnpm --filter web test -- NovaLogo`
Expected: FAIL（`NovaLogo.vue` 尚未存在）

- [ ] **Step 5: 实现 `NovaLogo.vue` 并接入品牌配置、HTML 标题、路由守卫与槽位注册**

- `web/src/components/brand/NovaLogo.vue`：使用 `<button type="button">` 包裹（天然支持键盘回车/空格导航与 `:focus-visible`），展示 `nova-logo.png`（28×28 圆角图标）+ `BRAND_NAME` + 精巧 `AI` 标签，点击 `router.push('/home')`。
- `web/index.html`：标题改为 `<title>nova-bid-agent</title>`，添加 `<link rel="icon" type="image/png" href="/logo.png" />` 与 `Plus Jakarta Sans` 字体引入（带 `display=swap` 不阻塞渲染）。
- `web/src/router/guard.ts`：`document.title = title ? \`${title} · ${BRAND_NAME}\` : BRAND_NAME`。
- `web/src/layouts/default/defaults/DefaultLogo.vue`：兜底文案改为 `nova-bid-agent`。
- `web/src/main.ts`：挂载前调用 `registerComponentOverride(SLOT_KEYS.layoutLogo, NovaLogo)`。

- [ ] **Step 6: 运行测试验证通过并提交**

Run: `pnpm --filter web test -- NovaLogo`
Expected: PASS

```bash
git add design-system/nova-bid-agent/MASTER.md web/public/logo.png web/src/assets/brand/nova-logo.png web/src/config/brand.ts web/src/components/brand/NovaLogo.vue web/src/components/brand/NovaLogo.spec.ts web/index.html web/src/router/guard.ts web/src/layouts/default/defaults/DefaultLogo.vue web/src/main.ts
git commit -m "【新增】web - 接入 nova-bid-agent 品牌资产与顶栏 Logo 槽位"
```

---

### Task 2: 全站「智标蓝」双主题 Token、Element Plus / vxe-table 覆写与布局质感升级

**Files:**
- Modify: `web/src/styles/tokens.css`
- Modify: `web/src/styles/element-overrides.css`
- Modify: `web/src/styles/vxe-overrides.css`
- Modify: `web/src/styles/index.css`
- Modify: `web/src/layouts/default/components/LayoutHeader.vue`
- Modify: `web/src/layouts/default/components/LayoutSidebar.vue`
- Modify: `web/src/layouts/default/components/TagsBar.vue`
- Modify: `web/src/layouts/default/defaults/DefaultHeaderTool.vue`
- Modify: `web/src/layouts/default/defaults/DefaultUserDropdown.vue`
- Modify: `docs/前端/布局与风格设计.md`

**Interfaces:**
- Produces: 更新后的 `--n1-*` token 值，以及新增 `--n1-color-accent`、`--n1-color-accent-bg-light`、`--n1-surface-subtle`、`--n1-focus-ring` 语义 token（明暗双套）。

- [ ] **Step 1: 升级 `web/src/styles/tokens.css` 智标蓝明暗双套色板与排版 token**

按 Spec §3.2 精确写入浅色（`:root`）与深色（`html.dark`）变量：主色 `#2563EB` / `#3B82F6`、悬停 `#1D4ED8` / `#60A5FA`、按下 `#1E40AF` / `#93C5FD`、主色浅底 `#EFF6FF` / `rgba(59, 130, 246, 0.16)`、强调色 `#EA580C` / `#FB923C`、画布 `#F4F6FA` / `#0E1117`、卡片 `#FFFFFF` / `#161B22`、次级表面 `#F8FAFC` / `#1C222D`、边框 `#E2E8F0` / `#273040`、文字 `#0F172A/#475569/#64748B` 与 `#F1F5F9/#94A3B8/#64748B`、`--n1-focus-ring`、`Plus Jakarta Sans` 字体栈。

- [ ] **Step 2: 升级 `element-overrides.css`、`vxe-overrides.css` 与 `index.css`**

- `element-overrides.css`：在 `:root, html.dark` 中更新 `#2563EB` 混白色阶（`light-3: #6692f1`、`light-5: #92b1f5`、`light-7: #bed0f9`、`light-8: #d3e0fb`、`light-9: #e9effd`、`dark-2: #1e4fbc`）；在 `html.dark` 中更新 `#3B82F6` 混黑色阶（`light-3: #295bac`、`light-5: #1e417b`、`light-7: #12274a`、`light-8: #0c1a31`、`light-9: #060d19`、`dark-2: #629bf8`），并设置暗色 `.el-button--primary` 底色 `#2563eb` / 悬停 `#3b82f6` 保障白字对比度 ≥ 5.3:1；强化菜单激活项左侧 3px 品牌指示条样式。
- `index.css`：添加全局 `.tabular-nums` 工具类、统一的 `:focus-visible` 焦点环规则，以及 `@media (prefers-reduced-motion: reduce)` 动画抑制规则。
- `vxe-overrides.css`：确认全部变量均引用 `--n1-*` 并微调表头与边框精细质感。

- [ ] **Step 3: 精修主布局壳层组件质感与键盘可访问性**

- `LayoutHeader.vue`：优化左右留白与层次对齐。
- `LayoutSidebar.vue`：为 `.n1-sidebar-collapse` 补齐 `role="button"`、`tabindex="0"`、回车/空格触发与 `:focus-visible` 焦点环，保留 `title="收起侧栏" / "展开侧栏"`。
- `TagsBar.vue`：优化激活页签浅蓝边框与圆角质感，补齐焦点环，保留 `.n1-tag[data-fullpath]` 与 `.n1-tag-close`。
- `DefaultHeaderTool.vue` 与 `DefaultUserDropdown.vue`：移除导致焦点消失的 `outline: none`，改用 `:focus-visible { box-shadow: var(--n1-focus-ring); }`，优化租户徽章与用户胶囊按钮层次（保留 `.user-entry` 与 `title="主题设置"`）。

- [ ] **Step 4: 同步更新 `docs/前端/布局与风格设计.md` 色板与变更记录**

在 §6.2 色板与底部变更记录同步更新「智标蓝」主题方案与新增 token 说明。

- [ ] **Step 5: 运行格式化、lint、类型检查与全量单测验证并提交**

Run: `pnpm --filter web run format && pnpm --filter web run lint && pnpm --filter web run type-check && pnpm --filter web test`
Expected: 全部通过，0 错误

```bash
git add web/src/styles web/src/layouts docs/前端/布局与风格设计.md
git commit -m "【优化】web - 升级智标蓝明暗双主题与主布局交互质感"
```

---

### Task 3: `http.ts` 静默错误选项与首页 API 客户端支持

**Files:**
- Modify: `web/src/api/http.ts`
- Modify: `web/src/api/http.spec.ts`
- Modify: `web/src/api/bid/dashboard.ts`
- Modify: `web/src/api/tenant/credit.ts`

**Interfaces:**
- Produces (`web/src/api/http.ts`): 通过 `declare module 'axios'` 为 `AxiosRequestConfig` 扩展可选属性 `silentError?: boolean`。
- Produces (`web/src/api/bid/dashboard.ts`):
  - `getBidDashboardOverview(options?: { silentError?: boolean }): Promise<DashboardOverviewVO>`
  - `getBidDashboardTracking(params: DashboardTrackingParam, options?: { silentError?: boolean }): Promise<PageResult<DashboardTrackingItemVO>>`
- Produces (`web/src/api/tenant/credit.ts`):
  - `getCreditAccount(options?: { silentError?: boolean }): Promise<CreditAccountVO>`

- [ ] **Step 1: 在 `web/src/api/http.spec.ts` 编写 `silentError` 失败测试**

新增 3 个用例：
1. `silentError: true` 且业务码非 0（如 `300400002`）时：仍 reject `ApiError(300400002)`，且**不调用** `ElMessage.error`。
2. 默认不传 `silentError` 且业务码非 0 时：**仍调用** `ElMessage.error`。
3. `silentError: true` 但 HTTP 401 时：**仍清 token、跳转登录页并 reject `ApiError(401)`**（安全兜底不被静默吞掉）。

- [ ] **Step 2: 运行 `http.spec.ts` 确认新用例失败**

Run: `pnpm --filter web test -- http.spec`
Expected: FAIL（`ElMessage.error` 被调用，因 `silentError` 尚未实现）

- [ ] **Step 3: 实现 `http.ts` 的 `silentError` 支持并透传到 `dashboard.ts` 与 `credit.ts`**

- `web/src/api/http.ts`：声明 `AxiosRequestConfig.silentError?: boolean`；在响应拦截器业务错误分支（`body.code !== 0`）和非 401 HTTP 错误分支检查 `!response.config.silentError` / `!error?.config?.silentError` 后再调用 `ElMessage.error`。
- `web/src/api/bid/dashboard.ts` 与 `web/src/api/tenant/credit.ts`：添加可选 `options?: { silentError?: boolean }` 参数并透传至 `http.get(..., { silentError: options?.silentError })`。

- [ ] **Step 4: 运行测试验证通过并提交**

Run: `pnpm --filter web test -- http.spec`
Expected: PASS

```bash
git add web/src/api/http.ts web/src/api/http.spec.ts web/src/api/bid/dashboard.ts web/src/api/tenant/credit.ts
git commit -m "【新增】web - http 客户端支持 silentError 静默降级选项"
```

---

### Task 4: 重构业务首页（`HomeView.vue` → `nova-bid-agent` 编标指挥台）

**Files:**
- Create: `web/src/views/HomeView.spec.ts`
- Modify: `web/src/views/HomeView.vue`

**Interfaces:**
- Consumes: `BRAND_NAME`, `BRAND_TAGLINE`, `BRAND_SUBTITLE`, `BRAND_WORKFLOW_STEPS` (`@/config/brand`), `getBidDashboardOverview`, `getBidDashboardTracking` (`@/api/bid/dashboard`), `getCreditAccount` (`@/api/tenant/credit`), `ApiError` (`@/api/http`), `useAuthStore` (`@/stores/auth`).
- Produces: `HomeView.vue`（保留 `defineOptions({ name: 'Home' })`，渲染 `<h1>nova-bid-agent</h1>` 供语义与 e2e 契约对齐）。

- [ ] **Step 1: 编写 `web/src/views/HomeView.spec.ts` 失败测试**

覆盖 4 类关键场景：
1. **有编标看板与积分权限（`['bid:dashboard:view', 'tenant:credit:query', 'bid:project:query']`）**：渲染 `<h1>nova-bid-agent</h1>`、问候语、租户名、可用积分（`totalBalance`）、4 张 KPI 数值与最近方案列表；传入 `{ silentError: true }` 调用对应 API；点击方案「进入工作台」调用 `router.push('/bid/workbench/p-1')`。
2. **无看板与积分权限（如 `['demo:product:query']`）**：**不调用** `getBidDashboardOverview`、`getBidDashboardTracking`、`getCreditAccount`；正常渲染品牌 Hero、四步 AI 编标导览与能力入口卡片。
3. **订阅已到期（`getBidDashboardOverview` reject `new ApiError('已到期', 300400002)`）**：渲染温和的订阅到期提示条与「前往续费」按钮，点击跳转 `/tenant/workspace`。
4. **有权限但无进行中方案（`list: []`）**：渲染引导空状态与「新建标书项目」入口。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter web test -- HomeView.spec`
Expected: FAIL（当前 `HomeView.vue` 仍为脚手架 `n-1` 计数器页面）

- [ ] **Step 3: 实现重构后的 `web/src/views/HomeView.vue`**

按 Spec §3.5 构建高质感「`nova-bid-agent` 编标指挥台」：
- **顶部品牌 Hero 工作区卡片**：左侧问候语 + `<h1>nova-bid-agent</h1>` + 副标题 + 租户空间标签；右侧按权限展示高频动作按钮（标书项目 / 项目看板 / 企业知识库）与共享积分胶囊（点击跳 `/tenant/workspace`）。
- **订阅到期内联横幅**：仅在捕获 `ApiError.code === 300400002` 时出现，引导续费。
- **4 卡编标 KPI 网格**：有 `bid:dashboard:view` 权限时渲染 4 张带 Element Plus 线性图标底托、`tabular-nums` 数值与语义环比徽章的指标卡；无权限时切换为「工作台快捷能力入口卡」。
- **主内容双栏区（`grid-template-columns: minmax(0, 7fr) minmax(0, 5fr)`，≤ 1024px 自动单栏）**：
  - 左栏：最近编标方案列表（项目名、方案名、阶段 Tag、进度条、字数、「进入工作台」按钮）或优雅空状态 / 引导卡。
  - 右栏：AI 四步编标流水线导览（`BRAND_WORKFLOW_STEPS`）+ 常用业务资产快捷入口（按权限过滤）。
- 全部色值仅消费 `--n1-*` token，明暗双主题与移动端（375px / 768px / 1024px / 1440px）均无溢出。

- [ ] **Step 4: 运行测试验证通过并提交**

Run: `pnpm --filter web test -- HomeView.spec`
Expected: PASS

```bash
git add web/src/views/HomeView.vue web/src/views/HomeView.spec.ts
git commit -m "【重构】web - 将脚手架首页升级为 nova-bid-agent 业务指挥台"
```

---

### Task 5: 登录页、注册页与 404 页品牌门面升级

**Files:**
- Create: `web/src/components/brand/AuthBrandShowcase.vue`
- Create: `web/src/views/login/index.spec.ts`
- Modify: `web/src/views/login/index.vue`
- Modify: `web/src/views/register/index.vue`
- Modify: `web/src/views/NotFoundView.vue`

**Interfaces:**
- Produces (`AuthBrandShowcase.vue`): `defineProps<{ badge?: string, headline?: string, subtitle?: string }>()`，供 `login/index.vue` 与 `register/index.vue` 复用深蓝智标品牌展示面板。

- [ ] **Step 1: 编写 `web/src/views/login/index.spec.ts` 失败测试**

验证：
1. 渲染 `nova-bid-agent` 品牌名、`BRAND_TAGLINE` 与生成的 Logo 图片（`alt="nova-bid-agent"`）。
2. 完整保留 e2e 表单契约：`placeholder="请输入登录账号"`、`placeholder="请输入登录密码"` 与按钮文本 `登 录`。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter web test -- views/login/index.spec`
Expected: FAIL（当前 `login/index.vue` 仍展示 `n-1` 与 `企业级全栈项目框架底座`）

- [ ] **Step 3: 创建 `AuthBrandShowcase.vue` 并升级 `login/index.vue`、`register/index.vue`、`NotFoundView.vue`**

- `AuthBrandShowcase.vue`：深蓝精密渐变背景 + 极细 SVG 网格底纹，呈现 `nova-logo.png`（48×48）、`nova-bid-agent` 标题、标语及 3 条 `BRAND_HIGHLIGHTS` 能力卡片；移动端自动折叠为紧凑顶部品牌头。
- `web/src/views/login/index.vue`：桌面端（≥ 960px）左右双栏容器（左 `AuthBrandShowcase`，右高质感登录表单卡片），支持顶角便捷主题切换或跟随系统，保留原有登录表单逻辑与全部 e2e 文案契约。
- `web/src/views/register/index.vue`：复用 `AuthBrandShowcase` 与生成 Logo（替换原 `NB` 字标），展示免费开通租户与共享积分亮点，保留原有验证码与注册表单逻辑。
- `web/src/views/NotFoundView.vue`：升级为带 `nova-bid-agent` 品牌标识的精致 404 卡片，保留 `404`、`页面不存在或已被移除`、`返回首页` 文案契约。

- [ ] **Step 4: 运行登录与 404 单测验证通过并提交**

Run: `pnpm --filter web test -- "views/login/index.spec|NotFoundView.spec"`
Expected: PASS

```bash
git add web/src/components/brand/AuthBrandShowcase.vue web/src/views/login/index.vue web/src/views/login/index.spec.ts web/src/views/register/index.vue web/src/views/NotFoundView.vue
git commit -m "【优化】web - 升级登录、注册与 404 页面的 nova-bid-agent 品牌门面"
```

---

### Task 6: 项目看板与 AI 编标工作台质感统一（含 ECharts 深色模式适配）

**Files:**
- Create: `web/src/views/bid/dashboard/index.spec.ts`
- Modify: `web/src/views/bid/dashboard/index.vue`
- Modify: `web/src/views/bid/workbench/index.vue`

**Interfaces:**
- Consumes: `useAppStore().isDark`（监听主题变化实时刷新 ECharts 主题配置）。

- [ ] **Step 1: 编写 `web/src/views/bid/dashboard/index.spec.ts` 失败测试**

Mock `echarts/core` 与 `@/api/bid/dashboard`，验证：
1. 挂载后渲染 4 张 KPI 卡片并使用智标蓝系配色（含 `#2563EB`）。
2. 当 `appStore.setTheme('dark')` 切换为深色模式时，图表的 `setOption` 再次被调用，且图例/坐标轴文字色切换为暗色可读色（如 `#94A3B8` / `#E2E8F0`）。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter web test -- views/bid/dashboard/index.spec`
Expected: FAIL（当前看板未监听 `app.isDark`，也未使用智标蓝自定义调色板）

- [ ] **Step 3: 升级 `bid/dashboard/index.vue` 与 `bid/workbench/index.vue`**

- `web/src/views/bid/dashboard/index.vue`：
  - 统一 KPI 卡片视觉（左侧图标底托、`tabular-nums` 大数字、语义化环比胶囊徽章）。
  - 提取 `buildChartTheme(isDark: boolean)`，应用智标蓝和谐色板 `['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#6366F1']`，适配明暗双主题的图例、坐标轴标签、分割线与 tooltip 背景/文字色；监听 `() => app.isDark` 即时重绘两张图表。
- `web/src/views/bid/workbench/index.vue`：
  - 优化顶部返回导航、方案标题、项目编号胶囊、保存态脉冲指示灯，以及四步进度条（`workbench-steps`）的选中态高亮与圆角层级质感。

- [ ] **Step 4: 运行看板与工作台相关测试验证通过并提交**

Run: `pnpm --filter web test -- "views/bid/"`
Expected: PASS

```bash
git add web/src/views/bid/dashboard/index.vue web/src/views/bid/dashboard/index.spec.ts web/src/views/bid/workbench/index.vue
git commit -m "【优化】web - 统一项目看板与编标工作台质感并适配深色图表"
```

---

### Task 7: E2E 测试契约同步与全量回归验证

**Files:**
- Modify: `e2e/tests/首页展示.spec.ts`
- Modify: `e2e/tests/布局与多标签.spec.ts`
- Modify: `e2e/tests/登录链路.spec.ts`
- Modify: `e2e/tests/后端连通性.spec.ts`

- [ ] **Step 1: 同步更新 4 个 E2E 测试文件中的品牌名与新业务首页契约**

- `e2e/tests/首页展示.spec.ts`：验证进入 `/` 后 `heading` `nova-bid-agent`、定位语 `AI 驱动的智能招投标编标工作台` 与 AI 四步编标流水线导览可见（移除旧 Pinia 计数器断言）。
- `e2e/tests/布局与多标签.spec.ts`：顶栏品牌断言由 `n-1 管理系统` 更新为 `nova-bid-agent`；关闭页签回到首页后的 heading 断言由 `n-1` 更新为 `nova-bid-agent`。
- `e2e/tests/登录链路.spec.ts`：登录成功后首页 heading 断言由 `n-1` 更新为 `nova-bid-agent`。
- `e2e/tests/后端连通性.spec.ts`：登录后访问 `/`，监听并断言 `/api/bid/dashboard/overview` 经 Vite 代理返回 HTTP 200 且首页核心 KPI 卡片可见（保留无数据库环境自动跳过逻辑）。

- [ ] **Step 2: 运行全量质量门禁验证**

依次执行并核对真实输出：
1. `pnpm check`（lint + type-check + 前后端单测 + 后端 e2e）
2. `pnpm --filter web run build`（验证生产构建与静态 Logo 资源打包无报错）
3. `pnpm test:e2e:web`（若本机浏览器/服务可用，运行 Playwright 浏览器回归验证）

- [ ] **Step 3: 提交 E2E 同步并做最终视觉自检**

```bash
git add e2e/tests
git commit -m "【修改】e2e - 同步 nova-bid-agent 品牌与业务首页测试契约"
```
