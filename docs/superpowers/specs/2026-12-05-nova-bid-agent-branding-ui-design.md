# nova-bid-agent 前端品牌化与质感升级设计文档

> 日期：2026-12-05
> 状态：待审批
> 依据：用户确认采用 **方案 A（智标蓝 · 精密政企 SaaS）**，结合 `ui-ux-pro-max` 设计智能与 [branding.md](../../../rules/branding.md) 品牌化约束。

---

## 1. 背景与目标（Why）

当前项目虽已落地完整的 AI 招投标编标业务（项目看板、多方案管理、四步 AI 编标工作台、知识资产库、多租户与积分体系），但前端呈现仍停留在上游脚手架 `n-1` 状态：

1. **品牌割裂**：浏览器标签页、顶栏品牌区、登录页、首页仍显示 `n-1` / `n-1 管理系统` / `企业级全栈项目框架底座`，缺乏 `nova-bid-agent` 的独立产品视觉识别与专属 Logo。
2. **首页未业务化**：[HomeView.vue](../../../web/src/views/HomeView.vue) 仍是脚手架示例（Pinia 计数器 + `/api/health` 连通性检查），用户登录后落到的第一屏与 AI 编标业务毫无关联。
3. **视觉质感偏模板化**：全站仍沿用脚手架默认青碧色调与平铺卡片布局；登录/注册页为单调单卡；主布局与核心业务页（看板、工作台）在层次、排版数字对齐、深色模式图表适配、键盘焦点可访问性上仍有明显提升空间。

### 核心目标
1. **确立 `nova-bid-agent` 品牌识别**：生成专属产品 Logo 图片并沉淀为多场景前端资产（顶栏、登录/注册、浏览器 Favicon），替换所有用户可见的 `n-1` 品牌文案与标题。
2. **全站质感升级（智标蓝 · 精密政企 SaaS）**：基于 `ui-ux-pro-max` 推荐的企业级 B2B SaaS 色板与交互规范，升级明暗双套设计 token、字体排印、卡片层次、交互过渡与无障碍细节。
3. **重构真正业务首页**：将 [HomeView.vue](../../../web/src/views/HomeView.vue) 升级为「`nova-bid-agent` 编标指挥台」，整合租户与积分摘要、核心编标 KPI、进行中方案快捷续写与四步 AI 编标导览，同时严格遵守权限边界优雅降级。
4. **同步升级门面与核心业务页**：重构登录/注册页为响应式分栏门面；通过框架槽位注册机制接入品牌 Logo；打磨主布局、项目看板（含 ECharts 深色模式适配）与四步编标工作台头部视觉；同步更新受品牌与首页变更影响的 e2e 契约与文档。

### 非目标（Non-Goals）
- **不改动后端 API 或数据库结构**：所有首页与业务页数据严格复用现有后端接口（`bid/dashboard/*`、`tenant/credit/account`）。
- **不改写框架层命名与前缀**：严格遵守 [branding.md](../../../rules/branding.md)，不重命名 `--n1-*` CSS 变量、`N1Table` 组件、`N1_*` 存储键、目录名或注释中的框架称谓。
- **不重写深层业务交互逻辑**：不改变四步工作台（Step 1~4）的数据流、SSE 流式逻辑、Tiptap 编辑能力、多标签 keep-alive 与权限守卫机制。
- **不引入 Tailwind 或 Sass 等新样式构建栈**：延续现有纯 CSS 变量 + Scoped CSS + Element Plus / vxe-table 变量覆写体系，保持零新增构建复杂度。

### 反目标（Anti-Goals）
- **不能破坏现有权限与无后端纯前端 e2e 链路**：当用户没有 `bid:dashboard:view` 或 `tenant:credit:query` 权限时（包括纯前端 e2e 使用 `mockAuthState` 的默认场景），首页**严禁**发出无权 API 请求导致报错弹窗或 401 重定向循环。
- **不能破坏登录页与布局的既有交互/选择器契约**：保留登录表单 placeholder（`请输入登录账号` / `请输入登录密码`）、按钮文案（`登 录`）、顶栏 `.user-entry`、侧栏 `role=menubar`、`menuitem 首页` 与页签 `.n1-tag[data-fullpath]`。
- **不能在暗色模式出现回蓝、黑字或对比度不达标**：保持 `element-overrides.css` 的 `:root, html.dark` 同特异性覆写策略，确保正文字体与按钮对比度达到 WCAG AA（≥ 4.5:1）。

---

## 2. 方案对比与选型（Approaches）

在讨论阶段评估了 3 套方向：

| 方案 | 视觉路线 | 优势 | 取舍 |
| --- | --- | --- | --- |
| **方案 A（已选）** | **智标蓝 · 精密政企 SaaS**（`#2563EB` 主色 + 冷白画布 `#F8FAFC` + 精细边框层次 + `Plus Jakarta Sans` 数字排版） | 品牌跃迁感与专业政企信任度最强，长时高频编标耐看、明暗双套对比度优秀，完全贴合 `ui-ux-pro-max` 企业 B2B AI 工作台建议 | 需同步调整 `--n1-color-primary` 及 Element Plus / vxe-table 色阶与 ECharts 配色（收口在样式层） |
| 方案 B | 青碧进阶（沿用 `#0D9488` 做精细化打磨） | 与原脚手架色板兼容度最高、色阶零改动 | 视觉惯性仍接近原脚手架，独立产品品牌辨识度偏弱 |
| 方案 C | 星曜靛紫 · 轻玻璃 AI 科技风（`#4F46E5` + Glassmorphism） | 演示第一眼 AI 科技感最强 | 政企工程招投标重度长文场景下，过多磨砂与渐变层次容易造成视觉疲劳 |

用户已明确选定 **方案 A**。

---

## 3. 架构与视觉设计规范

### 3.1 品牌识别与 Logo 资产

- **产品名称**：`nova-bid-agent`（UI 展示统一采用 `nova-bid-agent`，副标语：`AI 驱动的智能招投标编标工作台`）
- **浏览器标题**：
  - `web/index.html`：`<title>nova-bid-agent</title>`，挂载品牌 Favicon（`<link rel="icon" type="image/png" href="/logo.png" />`）
  - `web/src/router/guard.ts`：`document.title = title ? `${title} · nova-bid-agent` : 'nova-bid-agent'`
- **Logo 图像生成与沉淀**：
  - 使用内置图像生成能力生成 `nova-bid-agent` 专属品牌图标（方形圆角友好构图、高辨识度极简几何「星芒 Nova + 标书折页/智笔 Bid」意象、深蓝到亮蓝精密质感、干净纯色背景便于圆角裁切与小尺寸清晰呈现）。
  - 资产落地路径：
    - `web/public/logo.png`（同时用作 Favicon 与静态资源兜底）
    - `web/src/assets/brand/nova-logo.png`（供 Vue 组件通过 Vite 静态导入打包）
  - 品牌常量集中定义：`web/src/config/brand.ts`（维护 `BRAND_NAME = 'nova-bid-agent'`、`BRAND_TAGLINE`、`BRAND_SUBTITLE`、`BRAND_HIGHLIGHTS`，避免多处硬编码分散）。

### 3.2 设计 Token 与明暗双主题（智标蓝）

遵守 `rules/branding.md`，继续使用 `--n1-*` 变量名，在 [tokens.css](../../../web/src/styles/tokens.css)、[element-overrides.css](../../../web/src/styles/element-overrides.css)、[vxe-overrides.css](../../../web/src/styles/vxe-overrides.css) 中升级色板与质感 token，并在项目根目录落盘 `design-system/nova-bid-agent/MASTER.md` 作为长期设计基准：

| 类别 | Token | 浅色模式 | 深色模式（`html.dark`） | 说明 |
| --- | --- | --- | --- | --- |
| 主色 | `--n1-color-primary` | `#2563EB` | `#3B82F6` | 智标信任蓝（浅色白字对比度 5.38:1） |
| 主色悬停 | `--n1-color-primary-hover` | `#1D4ED8` | `#60A5FA` | 浅色加深 / 深色提亮 |
| 主色按下 | `--n1-color-primary-active` | `#1E40AF` | `#93C5FD` | 按压态反馈 |
| 主色浅底 | `--n1-color-primary-bg-light` | `#EFF6FF` | `rgba(59, 130, 246, 0.16)` | 侧栏激活项 / 激活页签底 |
| 强调点缀 | `--n1-color-accent` | `#EA580C` | `#FB923C` | 核心 AI 洞察 / 重要徽章点缀（克制使用） |
| 强调浅底 | `--n1-color-accent-bg-light` | `#FFF7ED` | `rgba(251, 146, 60, 0.14)` | 强调徽章底色 |
| 画布背景 | `--n1-canvas` | `#F4F6FA` | `#0E1117` | 极浅冷蓝灰，衬托纯白/深石墨卡片 |
| 卡片背景 | `--n1-card-bg` | `#FFFFFF` | `#161B22` | 主卡片表面 |
| 浮层/次级表面 | `--n1-surface-subtle` | `#F8FAFC` | `#1C222D` | 卡片内次级模块、指标内嵌块 |
| 卡片边框 | `--n1-card-border` | `#E2E8F0` | `#273040` | 精密 1px 定界 |
| 卡片阴影 | `--n1-card-shadow` | `0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.03)` | `0 1px 3px rgba(0, 0, 0, 0.35)` | 轻盈分层立体感 |
| 文字主/次/弱 | `--n1-text-1 / 2 / 3` | `#0F172A` / `#475569` / `#64748B` | `#F1F5F9` / `#94A3B8` / `#64748B` | 提升浅色三级文字对比度 |
| 焦点环 | `--n1-focus-ring` | `0 0 0 3px rgba(37, 99, 235, 0.22)` | `0 0 0 3px rgba(96, 165, 250, 0.3)` | 全局键盘 `:focus-visible` 规范 |

- **Element Plus 刻度同步**：按 `element-overrides.css` 既有的 `:root, html.dark` 并列覆写规则更新 `--el-color-primary-light-3/5/7/8/9` 与 `--el-color-primary-dark-2`（浅色混白 / 深色混黑，无 sass 依赖），并补充暗色模式下 `.el-button--primary` 使用 `#2563EB` 底 + `#FFFFFF` 文字以确保按钮对比度 ≥ 5.3:1。
- **排版与无障碍细节**：
  - 字体栈升级：`'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif`（`web/index.html` 可选预连字体，无外网环境下无缝回退系统现代无衬线字体，不阻塞首屏）。
  - KPI 数值、字数、耗时、积分余额统一启用 `font-variant-numeric: tabular-nums`。
  - 全局增加 `@media (prefers-reduced-motion: reduce)` 规则抑制非必要过渡动画，并为自定义可交互元素补齐 `:focus-visible` 焦点环（替换原有的 `outline: none`）。

### 3.3 顶栏品牌接入（槽位注册表模式）

遵守 [布局与风格设计.md](../../前端/布局与风格设计.md) §5「业务通过槽位注册表覆盖，不绕过框架」：
- 新建 `web/src/components/brand/NovaLogo.vue`：渲染生成的 Logo 图片（28×28 圆角精致图标）+ `nova-bid-agent` 品牌标题 + 精简 `AI` 徽标，点击可快捷返回首页 `/home`。
- 在 `web/src/main.ts` 挂载前调用 `registerComponentOverride(SLOT_KEYS.layoutLogo, NovaLogo)` 注入顶栏品牌区。
- 同步将 `DefaultLogo.vue` 的默认兜底文案也更新为 `nova-bid-agent`（避免在未注册槽位的单测场景回退旧名）。

### 3.4 主布局壳层与导航质感精修

保留现有结构与所有框架契约（`.n1-app-wrapper`、`LayoutHeader`、`LayoutSidebar`、`TagsBar`、`.n1-content-card`），做精细化打磨：
- **顶栏**：微调高度与右侧工具区控件圆角/边框质感（租户徽章、主题切换按钮、用户头像渐变/胶囊态，保留 `.user-entry` 类与 `title="主题设置"`）。
- **侧栏**：优化激活菜单项左侧 3px 品牌指示条与微阴影、折叠过渡流畅度、底部收起按钮焦点可见性（保留 `el-menu` 的 `role=menubar` 与 `title="收起侧栏"`）。
- **多标签栏**：激活页签增加精致浅蓝描边与圆角质感，非激活页签 hover 过渡更顺滑，保留 `.n1-tag[data-fullpath]` 与右键菜单行为。

### 3.5 业务首页重构（`HomeView.vue` → `nova-bid-agent` 编标指挥台）

彻底移除脚手架的 Pinia 计数器示例与 `/api/health` 按钮，将 [HomeView.vue](../../../web/src/views/HomeView.vue) 重构为面向招投标团队的真正业务首页（保留 `defineOptions({ name: 'Home' })`）：

1. **顶部品牌 Hero 工作区卡片**：
   - 左侧：问候语（`你好，{nickname}`）+ `<h1>nova-bid-agent</h1>` 品牌主标题（兼顾语义清晰与页面主标题层级）+ 副标题「AI 驱动的智能招投标编标工作台，覆盖招标解析、目录编排、正文生成与暗标体检全流程」+ 当前租户空间徽章。
   - 右侧：
     - **快捷操作按钮组**（按权限显示）：「进入标书项目」（需 `bid:project:query`，跳转 `/bid/project`）、「查看项目看板」（需 `bid:dashboard:view`，跳转 `/bid/dashboard`）、「企业知识库」（需 `kb:doc:query`，跳转 `/kb/doc`）。
     - **共享积分摘要胶囊**（仅在持有 `tenant:credit:query` 时请求 `getCreditAccount()` 并展示可用总积分 + 跳转 `/tenant/workspace`）。
2. **核心编标 KPI 四卡网格（`kpi-grid`）**：
   - 仅当持有 `bid:dashboard:view` 时调用 `getBidDashboardOverview()`；展示 4 张高质感指标卡（带线性 SVG 图标底托、`tabular-nums` 大字号数值、环比或今日增量徽章）：
     1. 进行中方案（含环比徽章）
     2. 本月 AI 生成字数（含今日新增）
     3. 本月完成导出方案（含今日完成）
     4. 平均编标耗时（天，含环比）
   - 若用户无 `bid:dashboard:view` 权限，则不发起该请求，改为展示精简的「能力入口卡片组」（按其实际拥有的路由权限展示可进入的功能模块），确保普通角色与纯前端 mock 环境下零报错、零空白。
3. **主内容双栏区（左 7 : 右 5，窄屏自动单栏）**：
   - **左栏：最近编标方案（续写入口）**：
     - 持有 `bid:dashboard:view` 时调用 `getBidDashboardTracking({ pageNo: 1, pageSize: 5 })`，展示最近 5 条方案的项目名、方案名、阶段标签、进度条、字数与「进入工作台」按钮（直达 `/bid/workbench/:proposalId`）。
     - 空数据时展示精致空状态 + 「去创建首个标书项目」引导按钮；无权限时展示「快速开始指南」卡片。
   - **右栏：AI 四步编标流水线导览 + 资产入口**：
     - 直观呈现四步核心流程（`01 方案初始化与招标上传` → `02 AI 招标解析与评分拆解` → `03 智能目录树编排` → `04 流式正文写作与暗标体检导出`），帮助新老成员一眼建立工作流认知。
     - 底部附带常用快捷入口（文档素材、图片素材、产品素材、导出审批、订阅与积分——均按对应权限过滤显示）。
4. **到期租户与静默降级策略（工程判定）**：
   - 由于 `bid/dashboard/*` 受后端 `TenantAccessGuard` 订阅态守卫约束，已到期付费租户登录落到 `/home` 时若直接请求会返回业务码 `300400002`，而现有 `web/src/api/http.ts` 默认会弹出错误 toast。
   - **处理方案**：在 `web/src/api/http.ts` 为 `AxiosRequestConfig` 扩展可选的 `silentError?: boolean` 标志（完全向后兼容，不影响既有调用方），`HomeView.vue` 的首屏聚合查询传入 `{ silentError: true }` 抑制全局错误弹窗；当捕获 `ApiError.code === 300400002` 时，在首页顶部温和呈现一条「订阅已到期」提示条并引导前往 `/tenant/workspace` 续费，避免双弹窗打扰。

### 3.6 登录页 / 注册页 / 404 页门面重塑

- **登录页（[login/index.vue](../../../web/src/views/login/index.vue)）**：
  - 桌面端（≥ 960px）升级为**左右双栏门面**：
    - 左侧（品牌价值面板，深蓝智标渐变 + 精细网格几何底纹）：展示生成的 `nova-bid-agent` Logo、`nova-bid-agent` 品牌标题、定位语以及 3 条核心能力卡片（招标文件 AI 深度解析、多方案并行流式编标、暗标合规体检与 Word 导出）。
    - 右侧（登录表单面板）：洁净高质感卡片，包含欢迎标题、账号与密码输入框、全宽主按钮、免费注册入口。
  - 移动端/窄屏（< 960px）：左侧面板收敛为顶部紧凑品牌头，表单卡片居中显示，无横向滚动。
  - **严格保留 e2e 契约**：`placeholder="请输入登录账号"`、`placeholder="请输入登录密码"`、按钮文本 `登 录`。
- **注册页（[register/index.vue](../../../web/src/views/register/index.vue)）**：
  - 与登录页共享统一的左右双栏品牌门面与生成的 `nova-bid-agent` Logo（替换原 `NB` 字标），清晰传达「免费开通租户空间 + 每月共享积分」价值点，保留全部注册与验证码交互逻辑。
- **404 页（[NotFoundView.vue](../../../web/src/views/NotFoundView.vue)）**：
  - 补充 `nova-bid-agent` 品牌标识与更精致的卡片排版，支持明暗双主题与返回首页操作。

### 3.7 核心业务页质感一致性打磨

- **项目看板（[bid/dashboard/index.vue](../../../web/src/views/bid/dashboard/index.vue)）**：
  - 顶部 KPI 卡片与首页统一视觉语言（左侧图标容器、等宽数字、语义趋势色徽章）。
  - **ECharts 主题色与深色模式适配**：替换 ECharts 默认配色为智标蓝系协调色板（`#2563EB`, `#0EA5E9`, `#10B981`, `#F59E0B`, `#6366F1`），监听 `app.isDark`（或 `html.dark` 变化）动态刷新图表坐标轴、图例与 tooltip 颜色，解决暗色模式下图表文字对比度偏低问题。
- **AI 编标工作台壳层（[bid/workbench/index.vue](../../../web/src/views/bid/workbench/index.vue)）**：
  - 升级顶部上下文栏与四步进度导航视觉层次（更清晰的数字步骤指示、当前步骤高亮底纹、保存状态脉冲点与项目信息徽章），提升大屏长时写作的专注度与精致感。

---

## 4. 测试与文档同步策略

1. **单元测试（Vitest）**：
   - 为 `HomeView.vue` 新增/补充组件测试：验证有权限时加载 KPI / 最近方案 / 积分，无权限时不触发受保护 API 且渲染降级引导；验证 `NovaLogo.vue` 渲染品牌名与 Logo 图片。
   - 保持现有全部 `web` 单元测试通过（`pnpm --filter web test`）。
2. **E2E 测试同步**：
   - 更新 `e2e/tests/首页展示.spec.ts`：断言新业务首页标题 `nova-bid-agent`、定位语与核心工作流入口可见。
   - 更新 `e2e/tests/后端连通性.spec.ts`（工程判定）：移除对原脚手架「检查 /api/health」按钮的依赖，改写为登录后访问 `/` 验证浏览器经 Vite 代理成功拉取真实业务接口（如 `/api/bid/dashboard/overview` 返回 200 且首页 KPI 区域渲染正常），保留前后端全链路冒烟覆盖。
   - 更新 `e2e/tests/布局与多标签.spec.ts`：顶栏品牌断言由 `n-1 管理系统` 改为 `nova-bid-agent`，首页标题断言由 `n-1` 改为 `nova-bid-agent`。
   - 更新 `e2e/tests/登录链路.spec.ts`：登录后首页标题断言由 `n-1` 改为 `nova-bid-agent`。
3. **设计文档与设计系统同步**：
   - 生成并落盘 `design-system/nova-bid-agent/MASTER.md`（由 `ui-ux-pro-max` 工具持久化）。
   - 更新 `docs/前端/布局与风格设计.md` 变更记录与色板说明，保持设计与实现一致。

---

## 5. 交由实现阶段决定的细节（Left to the Builder）

- 业务首页内图标的具体选用（均从 `@element-plus/icons-vue` 或内联极简 SVG 选取，禁止使用 Emoji 作为 UI 图标）。
- 卡片阴影、间距微调值（8px/12px/16px/20px 栅格内按实际视觉效果校准）与过渡时长（150ms~250ms）。
- 登录页左侧品牌面板的装饰性 SVG 几何网格与光晕细节（确保暗色与浅色下均自然协调）。
- `web/src/stores/counter.ts` 若仍有其他单测引用则保留文件本身避免破坏无关测试，仅从 `HomeView.vue` 中移除脚手架示例依赖。
