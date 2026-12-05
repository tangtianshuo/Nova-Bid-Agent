<!--
 * 作者: Harley-xk
 * 创建: 2026-09-10
 *
 * 描述: nova-bid-agent 业务首页（AI 编标指挥台）：租户与积分摘要、核心编标 KPI、进行中方案续写与四步 AI 编标流水线导览
-->
<script setup lang="ts">
import {
  ArrowRight,
  Checked,
  Coin,
  DataAnalysis,
  Document,
  EditPen,
  FolderOpened,
  Goods,
  OfficeBuilding,
  Picture,
  Timer,
  TrendCharts,
  WarningFilled,
} from '@element-plus/icons-vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import {
  getBidDashboardOverview,
  getBidDashboardTracking,
  type DashboardOverviewVO,
  type DashboardStageGroup,
  type DashboardTrackingItemVO,
} from '@/api/bid/dashboard'
import { ApiError } from '@/api/http'
import { getCreditAccount, type CreditAccountVO } from '@/api/tenant/credit'
import logoUrl from '@/assets/brand/nova-logo.png'
import {
  BRAND_HIGHLIGHTS,
  BRAND_NAME,
  BRAND_SUBTITLE,
  BRAND_TAGLINE,
  BRAND_WORKFLOW_STEPS,
} from '@/config/brand'
import { useAuthStore } from '@/stores/auth'

defineOptions({ name: 'Home' })

const SUBSCRIPTION_EXPIRED_CODE = 300400002

const router = useRouter()
const auth = useAuthStore()

const canViewDashboard = computed(() => auth.hasPermission('bid:dashboard:view'))
const canViewProject = computed(() => auth.hasPermission('bid:project:query'))
const canViewCredit = computed(() => auth.hasPermission('tenant:credit:query'))
const canViewKbDoc = computed(() => auth.hasPermission('kb:doc:query'))
const canViewKbImage = computed(() => auth.hasPermission('kb:image:query'))
const canViewKbProduct = computed(() => auth.hasPermission('kb:product:query'))
const canViewApproval = computed(() => auth.hasPermission('bid:export:history'))

const displayName = computed(() => auth.user?.nickname || auth.user?.username || '成员')
const tenantName = computed(() => auth.tenant?.name || '默认工作空间')

const loadingDashboard = ref(false)
const subscriptionExpired = ref(false)
const showDashboardContent = computed(() => canViewDashboard.value && !subscriptionExpired.value)
const overview = ref<DashboardOverviewVO>({
  activeProposals: 0,
  activeMomPercent: 0,
  monthWords: 0,
  todayWords: 0,
  monthCompleted: 0,
  todayCompleted: 0,
  avgDurationDays: 0,
  avgDurationMomPercent: 0,
})
const recentProposals = ref<DashboardTrackingItemVO[]>([])
const creditAccount = ref<CreditAccountVO | null>(null)

interface QuickEntry {
  title: string
  desc: string
  path: string
  icon: typeof Document
  visible: boolean
}

const assetEntries = computed<QuickEntry[]>(() => [
  {
    title: '标书项目管理',
    desc: '维护招标项目与多版本技术标方案',
    path: '/bid/project',
    icon: FolderOpened,
    visible: canViewProject.value,
  },
  {
    title: '项目效能看板',
    desc: '查看阶段分布、部门与人员编标效能',
    path: '/bid/dashboard',
    icon: DataAnalysis,
    visible: canViewDashboard.value,
  },
  {
    title: '文档知识素材',
    desc: '沉淀施工组织、资质与业绩文档',
    path: '/kb/doc',
    icon: Document,
    visible: canViewKbDoc.value,
  },
  {
    title: '图片素材库',
    desc: '管理工程节点图与设备工艺图片',
    path: '/kb/image',
    icon: Picture,
    visible: canViewKbImage.value,
  },
  {
    title: '产品参数库',
    desc: '维护设备型号、参数与应答口径',
    path: '/kb/product',
    icon: Goods,
    visible: canViewKbProduct.value,
  },
  {
    title: '导出审批中心',
    desc: '复核暗标合规报告与成果放行记录',
    path: '/bid/export-approval',
    icon: Checked,
    visible: canViewApproval.value,
  },
].filter(item => item.visible))

async function loadDashboardData(): Promise<void> {
  if (!canViewDashboard.value)
    return
  loadingDashboard.value = true
  try {
    const [overviewRes, trackingRes] = await Promise.all([
      getBidDashboardOverview({ silentError: true }),
      getBidDashboardTracking({ pageNo: 1, pageSize: 5 }, { silentError: true }),
    ])
    overview.value = overviewRes
    recentProposals.value = trackingRes.list
    subscriptionExpired.value = false
  }
  catch (error) {
    if (error instanceof ApiError && error.code === SUBSCRIPTION_EXPIRED_CODE) {
      subscriptionExpired.value = true
    }
  }
  finally {
    loadingDashboard.value = false
  }
}

async function loadCreditData(): Promise<void> {
  if (!canViewCredit.value)
    return
  try {
    creditAccount.value = await getCreditAccount({ silentError: true })
  }
  catch {
    // 积分查询失败不阻断首页主流程
  }
}

onMounted(() => {
  void Promise.all([loadDashboardData(), loadCreditData()])
})

function formatMom(val: number): string {
  const sign = val > 0 ? '+' : ''
  return `${sign}${val}%`
}

function stageTagType(stage: DashboardStageGroup): 'success' | 'primary' | 'warning' | 'info' {
  if (stage === 'exported')
    return 'success'
  if (stage === 'writing')
    return 'primary'
  if (stage === 'outlining')
    return 'warning'
  return 'info'
}

function navigateTo(path: string): void {
  void router.push(path)
}
</script>

<template>
  <div class="home-page">
    <!-- 顶部品牌欢迎与快捷入口 Hero -->
    <section class="home-hero">
      <div class="hero-main">
        <div class="hero-brand-row">
          <img
            :src="logoUrl"
            :alt="BRAND_NAME"
            class="hero-logo"
            width="44"
            height="44"
          >
          <div class="hero-title-group">
            <div class="hero-greeting-row">
              <span class="hero-greeting">你好，{{ displayName }}</span>
              <span class="hero-tenant-pill">
                <el-icon :size="13"><OfficeBuilding /></el-icon>
                <span>{{ tenantName }}</span>
              </span>
            </div>
            <h1 class="hero-title">
              {{ BRAND_NAME }}
            </h1>
          </div>
        </div>
        <p class="hero-tagline">
          {{ BRAND_TAGLINE }}
        </p>
        <p class="hero-subtitle">
          {{ BRAND_SUBTITLE }}
        </p>
      </div>

      <div class="hero-side">
        <button
          v-if="canViewCredit && creditAccount"
          type="button"
          class="credit-pill"
          @click="navigateTo('/tenant/workspace')"
        >
          <span class="credit-pill-icon">
            <el-icon :size="16"><Coin /></el-icon>
          </span>
          <span class="credit-pill-body">
            <span class="credit-pill-label">当前可用共享积分</span>
            <span class="credit-pill-value tabular-nums">{{ creditAccount.totalBalance.toLocaleString() }}</span>
          </span>
          <el-icon class="credit-pill-arrow" :size="14">
            <ArrowRight />
          </el-icon>
        </button>

        <div class="hero-actions">
          <el-button v-if="canViewProject" type="primary" @click="navigateTo('/bid/project')">
            进入标书项目
          </el-button>
          <el-button v-if="canViewDashboard" plain @click="navigateTo('/bid/dashboard')">
            查看项目看板
          </el-button>
          <el-button v-if="canViewKbDoc" plain @click="navigateTo('/kb/doc')">
            企业知识库
          </el-button>
        </div>
      </div>
    </section>

    <!-- 到期租户温和续费引导条 -->
    <section v-if="subscriptionExpired" class="expired-banner">
      <div class="expired-banner-left">
        <el-icon class="expired-icon" :size="18">
          <WarningFilled />
        </el-icon>
        <div class="expired-text">
          <div class="expired-title">
            当前租户订阅已到期或尚未开通有效套餐
          </div>
          <div class="expired-desc">
            续费或升级套餐后，即可恢复 AI 编标工作台、实时效能统计与成果导出服务。
          </div>
        </div>
      </div>
      <el-button
        v-if="canViewCredit"
        type="primary"
        size="small"
        @click="navigateTo('/tenant/workspace')"
      >
        前往续费
      </el-button>
      <span v-else class="expired-admin-hint">请联系租户管理员续费</span>
    </section>

    <!-- 核心编标 KPI 四卡（有看板权限且订阅有效时展示） -->
    <section v-if="showDashboardContent" v-loading="loadingDashboard" class="kpi-grid">
      <article class="kpi-tile">
        <div class="kpi-head">
          <span class="kpi-label">进行中方案</span>
          <span class="kpi-icon kpi-icon-blue">
            <el-icon :size="17"><FolderOpened /></el-icon>
          </span>
        </div>
        <div class="kpi-value tabular-nums">
          {{ overview.activeProposals }}
        </div>
        <div class="kpi-foot">
          <span class="kpi-badge" :class="{ 'is-up': overview.activeMomPercent > 0 }">
            环比 {{ formatMom(overview.activeMomPercent) }}
          </span>
          <span class="kpi-meta">当前并行编制</span>
        </div>
      </article>

      <article class="kpi-tile">
        <div class="kpi-head">
          <span class="kpi-label">本月 AI 生成字数</span>
          <span class="kpi-icon kpi-icon-cyan">
            <el-icon :size="17"><EditPen /></el-icon>
          </span>
        </div>
        <div class="kpi-value tabular-nums">
          {{ overview.monthWords.toLocaleString() }}
        </div>
        <div class="kpi-foot">
          <span class="kpi-badge is-up tabular-nums">今日 +{{ overview.todayWords.toLocaleString() }}</span>
          <span class="kpi-meta">实时流式写作累计</span>
        </div>
      </article>

      <article class="kpi-tile">
        <div class="kpi-head">
          <span class="kpi-label">本月完成导出方案</span>
          <span class="kpi-icon kpi-icon-green">
            <el-icon :size="17"><Checked /></el-icon>
          </span>
        </div>
        <div class="kpi-value tabular-nums">
          {{ overview.monthCompleted }}
        </div>
        <div class="kpi-foot">
          <span class="kpi-badge tabular-nums">今日完成 {{ overview.todayCompleted }} 份</span>
          <span class="kpi-meta">已通过合规导出</span>
        </div>
      </article>

      <article class="kpi-tile">
        <div class="kpi-head">
          <span class="kpi-label">平均编标耗时（天）</span>
          <span class="kpi-icon kpi-icon-amber">
            <el-icon :size="17"><Timer /></el-icon>
          </span>
        </div>
        <div class="kpi-value tabular-nums">
          {{ overview.avgDurationDays }}
        </div>
        <div class="kpi-foot">
          <span class="kpi-badge" :class="{ 'is-good': overview.avgDurationMomPercent < 0 }">
            环比 {{ formatMom(overview.avgDurationMomPercent) }}
          </span>
          <span class="kpi-meta">周期越短效率越高</span>
        </div>
      </article>
    </section>

    <!-- 无看板权限时的能力亮点卡片（平滑降级，零无权报错） -->
    <section v-else-if="!subscriptionExpired" class="highlights-grid">
      <article v-for="item in BRAND_HIGHLIGHTS" :key="item.key" class="highlight-card">
        <div class="highlight-icon">
          <el-icon :size="18">
            <TrendCharts v-if="item.key === 'parse'" />
            <EditPen v-else-if="item.key === 'write'" />
            <Checked v-else />
          </el-icon>
        </div>
        <h2 class="highlight-title">
          {{ item.title }}
        </h2>
        <p class="highlight-desc">
          {{ item.desc }}
        </p>
      </article>
    </section>

    <!-- 主内容双栏：左最近方案续写 / 右 AI 四步编标流水线与资产入口 -->
    <div class="home-grid">
      <section class="panel-card">
        <header class="panel-header">
          <div>
            <h2 class="panel-title">
              {{ showDashboardContent ? '最近编标方案' : '快速开始编标' }}
            </h2>
            <p class="panel-subtitle">
              {{ showDashboardContent ? '按最近操作排序，一键直达 AI 四步工作台续写' : '按业务模块快速切入你的日常工作' }}
            </p>
          </div>
          <el-button
            v-if="canViewProject"
            link
            type="primary"
            @click="navigateTo('/bid/project')"
          >
            全部项目
            <el-icon class="el-icon--right">
              <ArrowRight />
            </el-icon>
          </el-button>
        </header>

        <!-- 有看板权限且订阅有效：方案续写列表 -->
        <template v-if="showDashboardContent">
          <div v-if="recentProposals.length > 0" class="proposal-list">
            <div
              v-for="item in recentProposals"
              :key="item.proposalId"
              class="proposal-row"
            >
              <div class="proposal-info">
                <div class="proposal-name-row">
                  <span class="proposal-project">{{ item.projectTitle }}</span>
                  <el-tag :type="stageTagType(item.stageGroup)" size="small" effect="light">
                    {{ item.stageLabel }}
                  </el-tag>
                </div>
                <div class="proposal-meta">
                  <span>{{ item.proposalName }}</span>
                  <span class="meta-dot">·</span>
                  <span>{{ item.ownerName }}</span>
                  <span class="meta-dot">·</span>
                  <span class="tabular-nums">{{ item.totalWords.toLocaleString() }} 字</span>
                </div>
              </div>

              <div class="proposal-progress-col">
                <el-progress :percentage="item.progressPercent" :stroke-width="6" />
              </div>

              <el-button
                v-if="canViewProject"
                type="primary"
                plain
                size="small"
                @click="navigateTo(`/bid/workbench/${item.proposalId}`)"
              >
                进入工作台
              </el-button>
            </div>
          </div>

          <div v-else-if="!loadingDashboard" class="empty-block">
            <p class="empty-title">
              暂无进行中的技术标方案
            </p>
            <p class="empty-desc">
              创建一个标书项目并上传招标文件，即可由 AI 自动拆解评分点与目录树。
            </p>
            <el-button v-if="canViewProject" type="primary" @click="navigateTo('/bid/project')">
              前往标书项目
            </el-button>
          </div>
        </template>

        <!-- 无看板权限或到期态：可用功能入口矩阵 -->
        <div v-else class="fallback-entries">
          <button
            v-for="entry in assetEntries"
            :key="entry.path"
            type="button"
            class="entry-item"
            @click="navigateTo(entry.path)"
          >
            <span class="entry-icon">
              <el-icon :size="18"><component :is="entry.icon" /></el-icon>
            </span>
            <span class="entry-text">
              <span class="entry-title">{{ entry.title }}</span>
              <span class="entry-desc">{{ entry.desc }}</span>
            </span>
            <el-icon class="entry-arrow" :size="14">
              <ArrowRight />
            </el-icon>
          </button>
          <div v-if="assetEntries.length === 0" class="empty-block">
            <p class="empty-title">
              欢迎使用 {{ BRAND_NAME }}
            </p>
            <p class="empty-desc">
              请从左侧导航菜单进入已授权的功能模块，或联系租户管理员分配编标权限。
            </p>
          </div>
        </div>
      </section>

      <!-- 右栏：AI 四步编标流水线导览 + 快捷入口 -->
      <aside class="panel-card">
        <header class="panel-header">
          <div>
            <h2 class="panel-title">
              AI 四步编标流水线
            </h2>
            <p class="panel-subtitle">
              从招标文件解析到暗标合规导出的一体化标准流程
            </p>
          </div>
        </header>

        <ol class="workflow-list">
          <li v-for="item in BRAND_WORKFLOW_STEPS" :key="item.step" class="workflow-item">
            <span class="workflow-num tabular-nums">{{ item.step }}</span>
            <div class="workflow-body">
              <div class="workflow-title">
                {{ item.title }}
              </div>
              <div class="workflow-desc">
                {{ item.desc }}
              </div>
            </div>
          </li>
        </ol>

        <div v-if="showDashboardContent && assetEntries.length > 0" class="quick-links-section">
          <div class="quick-links-title">
            常用业务入口
          </div>
          <div class="quick-links-grid">
            <button
              v-for="entry in assetEntries.slice(0, 4)"
              :key="entry.path"
              type="button"
              class="quick-chip"
              @click="navigateTo(entry.path)"
            >
              <el-icon :size="15">
                <component :is="entry.icon" />
              </el-icon>
              <span>{{ entry.title }}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.home-page {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 顶部 Hero 卡片 */
.home-hero {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 22px 24px;
  border-radius: var(--n1-radius);
  border: 1px solid var(--n1-card-border);
  background:
    radial-gradient(circle at 92% 16%, rgba(37, 99, 235, 0.1), transparent 44%),
    var(--n1-surface-subtle);
  overflow: hidden;
}

.hero-main {
  min-width: 0;
  flex: 1;
}

.hero-brand-row {
  display: flex;
  align-items: center;
  gap: 14px;
}

.hero-logo {
  width: 44px;
  height: 44px;
  border-radius: 11px;
  object-fit: cover;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.24);
}

.hero-title-group {
  min-width: 0;
}

.hero-greeting-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.hero-greeting {
  font-size: 13px;
  font-weight: 500;
  color: var(--n1-text-2);
}

.hero-tenant-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}

.hero-title {
  margin: 4px 0 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.2;
  color: var(--n1-text-1);
}

.hero-tagline {
  margin: 12px 0 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.hero-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--n1-text-2);
  max-width: 680px;
}

.hero-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  flex-shrink: 0;
}

.credit-pill {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  cursor: pointer;
  text-align: left;
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.credit-pill:hover {
  border-color: var(--n1-color-primary);
  box-shadow: var(--n1-card-shadow);
}

.credit-pill-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--n1-color-accent);
  background: var(--n1-color-accent-bg-light);
}

.credit-pill-body {
  display: flex;
  flex-direction: column;
}

.credit-pill-label {
  font-size: 11px;
  color: var(--n1-text-3);
}

.credit-pill-value {
  font-size: 17px;
  font-weight: 700;
  color: var(--n1-text-1);
  line-height: 1.2;
}

.credit-pill-arrow {
  color: var(--n1-text-3);
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* 订阅到期温和引导条 */
.expired-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 16px;
  padding: 14px 18px;
  border-radius: var(--n1-radius);
  border: 1px solid rgba(234, 88, 12, 0.28);
  background: var(--n1-color-accent-bg-light);
}

.expired-banner-left {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.expired-text {
  min-width: 0;
}

.expired-admin-hint {
  font-size: 12px;
  font-weight: 600;
  color: var(--n1-color-accent);
  white-space: nowrap;
}

.expired-icon {
  color: var(--n1-color-accent);
  margin-top: 2px;
  flex-shrink: 0;
}

.expired-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.expired-desc {
  margin-top: 2px;
  font-size: 12px;
  color: var(--n1-text-2);
}

/* 四卡 KPI 网格 */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.kpi-tile {
  padding: 16px 18px;
  border-radius: var(--n1-radius);
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  box-shadow: var(--n1-card-shadow);
  transition:
    border-color 0.18s ease,
    transform 0.18s ease;
}

.kpi-tile:hover {
  border-color: var(--n1-color-primary-border-subtle);
}

.kpi-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.kpi-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--n1-text-2);
}

.kpi-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.kpi-icon-blue {
  color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}

.kpi-icon-cyan {
  color: var(--n1-color-info);
  background: var(--n1-color-info-bg-light);
}

.kpi-icon-green {
  color: var(--n1-color-success);
  background: var(--n1-color-success-bg-light);
}

.kpi-icon-amber {
  color: var(--n1-color-accent);
  background: var(--n1-color-accent-bg-light);
}

.kpi-value {
  margin-top: 10px;
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--n1-text-1);
  line-height: 1.15;
}

.kpi-foot {
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.kpi-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: var(--n1-text-2);
  background: var(--n1-surface-subtle);
}

.kpi-badge.is-up,
.kpi-badge.is-good {
  color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}

.kpi-meta {
  font-size: 12px;
  color: var(--n1-text-3);
}

/* 降级亮点三卡 */
.highlights-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.highlight-card {
  padding: 18px;
  border-radius: var(--n1-radius);
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
}

.highlight-icon {
  width: 36px;
  height: 36px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}

.highlight-title {
  margin: 12px 0 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.highlight-desc {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--n1-text-2);
}

/* 主双栏区 */
.home-grid {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  gap: 16px;
  align-items: start;
}

.panel-card {
  padding: 18px 20px;
  border-radius: var(--n1-radius);
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  box-shadow: var(--n1-card-shadow);
}

.panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--n1-divider);
}

.panel-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.panel-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--n1-text-3);
}

/* 最近方案列表 */
.proposal-list {
  display: flex;
  flex-direction: column;
  margin-top: 8px;
}

.proposal-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 13px 8px;
  border-bottom: 1px solid var(--n1-divider);
  border-radius: 8px;
  transition: background-color 0.16s ease;
}

.proposal-row:last-child {
  border-bottom: none;
}

.proposal-row:hover {
  background: var(--n1-surface-subtle);
}

.proposal-info {
  flex: 1;
  min-width: 0;
}

.proposal-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.proposal-project {
  min-width: 0;
  max-width: 100%;
  font-size: 14px;
  font-weight: 600;
  color: var(--n1-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.proposal-meta {
  margin-top: 5px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--n1-text-3);
  flex-wrap: wrap;
}

.meta-dot {
  opacity: 0.6;
}

.proposal-progress-col {
  width: 112px;
  flex-shrink: 0;
}

.empty-block {
  padding: 36px 16px;
  text-align: center;
}

.empty-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.empty-desc {
  margin: 6px 0 16px;
  font-size: 13px;
  color: var(--n1-text-3);
}

/* 降级入口列表 */
.fallback-entries {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}

.entry-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--n1-border);
  background: var(--n1-surface-subtle);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease;
}

.entry-item:hover {
  border-color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}

.entry-icon {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--n1-color-primary);
  background: var(--n1-card-bg);
}

.entry-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.entry-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.entry-desc {
  margin-top: 2px;
  font-size: 12px;
  color: var(--n1-text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.entry-arrow {
  color: var(--n1-text-3);
  flex-shrink: 0;
}

/* 四步流水线 */
.workflow-list {
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.workflow-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--n1-surface-subtle);
}

.workflow-num {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}

.workflow-body {
  min-width: 0;
}

.workflow-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.workflow-desc {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--n1-text-2);
}

.quick-links-section {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--n1-divider);
}

.quick-links-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--n1-text-3);
  margin-bottom: 10px;
}

.quick-links-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.quick-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--n1-border);
  background: var(--n1-card-bg);
  font-size: 12px;
  font-weight: 500;
  color: var(--n1-text-1);
  cursor: pointer;
  transition:
    border-color 0.18s ease,
    color 0.18s ease,
    background-color 0.18s ease;
}

.quick-chip:hover {
  border-color: var(--n1-color-primary);
  color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}

@media (max-width: 1200px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1024px) {
  .home-hero {
    flex-direction: column;
    align-items: flex-start;
  }

  .hero-side {
    width: 100%;
    align-items: flex-start;
  }

  .home-grid,
  .highlights-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .kpi-grid,
  .fallback-entries,
  .quick-links-grid {
    grid-template-columns: 1fr;
  }

  .proposal-row {
    flex-wrap: wrap;
  }

  .proposal-progress-col {
    width: 100%;
  }
}
</style>
