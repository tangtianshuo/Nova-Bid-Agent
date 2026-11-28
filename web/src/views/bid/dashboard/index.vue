<!--
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: AI 编标经营与效能分析看板（项目看板）：4 张 KPI 卡片 + ECharts 阶段分布环形图/部门人员效能柱状图 + 项目追踪明细表
-->
<template>
  <div class="dashboard-page">
    <div class="kpi-grid">
      <el-card class="kpi-card">
        <div class="kpi-label">
          进行中方案
        </div>
        <div class="kpi-value">
          {{ overview.activeProposals }}
        </div>
        <div class="kpi-sub">
          环比 {{ formatMom(overview.activeMomPercent) }}
        </div>
      </el-card>

      <el-card class="kpi-card">
        <div class="kpi-label">
          本月 AI 生成字数
        </div>
        <div class="kpi-value">
          {{ overview.monthWords.toLocaleString() }}
        </div>
        <div class="kpi-sub">
          今日新增 {{ overview.todayWords.toLocaleString() }} 字
        </div>
      </el-card>

      <el-card class="kpi-card">
        <div class="kpi-label">
          本月完成导出方案
        </div>
        <div class="kpi-value">
          {{ overview.monthCompleted }}
        </div>
        <div class="kpi-sub">
          今日完成 {{ overview.todayCompleted }} 份
        </div>
      </el-card>

      <el-card class="kpi-card">
        <div class="kpi-label">
          平均编标耗时（天）
        </div>
        <div class="kpi-value">
          {{ overview.avgDurationDays }}
        </div>
        <div class="kpi-sub">
          环比 {{ formatMom(overview.avgDurationMomPercent) }}
        </div>
      </el-card>
    </div>

    <div class="charts-grid">
      <el-card class="chart-card">
        <template #header>
          <div class="card-header">
            <span class="card-title">标书阶段分布</span>
            <el-radio-group v-model="stageRange" size="small" @change="loadStageChart">
              <el-radio-button value="7d">
                近7天
              </el-radio-button>
              <el-radio-button value="30d">
                近30天
              </el-radio-button>
              <el-radio-button value="quarter">
                本季
              </el-radio-button>
              <el-radio-button value="year">
                本年
              </el-radio-button>
            </el-radio-group>
          </div>
        </template>
        <div ref="stageChartRef" class="chart-box" />
      </el-card>

      <el-card class="chart-card">
        <template #header>
          <div class="card-header">
            <span class="card-title">部门 / 人员效能排行</span>
            <div class="chart-controls">
              <el-radio-group v-model="effDimension" size="small" @change="loadEfficiencyChart">
                <el-radio-button value="dept">
                  按部门
                </el-radio-button>
                <el-radio-button value="user">
                  按人员
                </el-radio-button>
              </el-radio-group>
              <el-select v-model="effRange" size="small" style="width: 96px" @change="loadEfficiencyChart">
                <el-option label="近7天" value="7d" />
                <el-option label="近30天" value="30d" />
                <el-option label="本季" value="quarter" />
              </el-select>
            </div>
          </div>
        </template>
        <div ref="effChartRef" class="chart-box" />
      </el-card>
    </div>

    <el-card class="tracking-card">
      <template #header>
        <div class="card-header">
          <span class="card-title">项目编标进度追踪</span>
          <div class="filter-bar">
            <el-input
              v-model="queryParam.keyword"
              size="small"
              placeholder="搜索项目或方案名称"
              clearable
              style="width: 200px"
              @keyup.enter="handleSearch"
            />
            <el-select
              v-model="queryParam.stage"
              size="small"
              placeholder="全部阶段"
              clearable
              style="width: 130px"
              @change="handleSearch"
            >
              <el-option label="创建中" value="creating" />
              <el-option label="目录生成中" value="outlining" />
              <el-option label="正文生成中" value="writing" />
              <el-option label="已导出" value="exported" />
            </el-select>
            <el-button size="small" type="primary" @click="handleSearch">
              查询
            </el-button>
          </div>
        </div>
      </template>

      <N1Table :columns="columns" :data="trackingList" :loading="loading">
        <template #stageLabel="{ row }">
          <el-tag :type="stageTagType(row.stageGroup)" size="small">
            {{ row.stageLabel }}
          </el-tag>
        </template>
        <template #progressPercent="{ row }">
          <el-progress :percentage="row.progressPercent" :stroke-width="8" />
        </template>
        <template #action="{ row }">
          <el-button link type="primary" @click="goWorkbench(row.proposalId)">
            进入工作台
          </el-button>
        </template>
      </N1Table>

      <el-pagination
        class="pagination-bar"
        layout="total, sizes, prev, pager, next"
        :total="total"
        :current-page="queryParam.pageNo"
        :page-size="queryParam.pageSize"
        :page-sizes="[10, 20, 50]"
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { BarChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { nextTick, onActivated, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import {
  getBidDashboardEfficiency,
  getBidDashboardOverview,
  getBidDashboardStageDistribution,
  getBidDashboardTracking,
  type DashboardOverviewVO,
  type DashboardRange,
  type DashboardStageGroup,
  type DashboardTrackingItemVO,
  type EfficiencyDimension,
} from '@/api/bid/dashboard'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'BidDashboard' })

echarts.use([PieChart, BarChart, TooltipComponent, LegendComponent, GridComponent, CanvasRenderer])

const router = useRouter()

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

const stageRange = ref<DashboardRange>('30d')
const effRange = ref<DashboardRange>('30d')
const effDimension = ref<EfficiencyDimension>('dept')

const stageChartRef = ref<HTMLElement | null>(null)
const effChartRef = ref<HTMLElement | null>(null)
let stageChart: echarts.ECharts | null = null
let effChart: echarts.ECharts | null = null

const loading = ref(false)
const trackingList = ref<DashboardTrackingItemVO[]>([])
const total = ref(0)
const queryParam = reactive({
  pageNo: 1,
  pageSize: 10,
  stage: undefined as DashboardStageGroup | undefined,
  keyword: '',
})

const columns: N1TableColumn[] = [
  { field: 'projectTitle', title: '项目名称', minWidth: 180 },
  { field: 'proposalName', title: '技术标方案', minWidth: 150 },
  { field: 'deptName', title: '部门', width: 120 },
  { field: 'ownerName', title: '编制人', width: 110 },
  { field: 'stageLabel', title: '当前阶段', width: 120, slot: 'stageLabel' },
  { field: 'progressPercent', title: '编标进度', width: 150, slot: 'progressPercent' },
  { field: 'totalWords', title: '累计字数', width: 110, align: 'right' },
  { field: 'updateTime', title: '最近操作', minWidth: 165, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 110, fixed: 'right', slot: 'action' },
]

function handleResize(): void {
  stageChart?.resize()
  effChart?.resize()
}

onMounted(async () => {
  await Promise.all([loadOverview(), loadStageChart(), loadEfficiencyChart(), loadTracking()])
  window.addEventListener('resize', handleResize)
})

onActivated(async () => {
  await nextTick()
  stageChart?.resize()
  effChart?.resize()
  await Promise.all([loadOverview(), loadStageChart(), loadEfficiencyChart(), loadTracking()])
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  stageChart?.dispose()
  effChart?.dispose()
  stageChart = null
  effChart = null
})

async function loadOverview(): Promise<void> {
  overview.value = await getBidDashboardOverview().catch(() => overview.value)
}

async function loadStageChart(): Promise<void> {
  const rows = await getBidDashboardStageDistribution(stageRange.value).catch(() => [])
  await nextTick()
  if (!stageChartRef.value)
    return
  if (!stageChart)
    stageChart = echarts.init(stageChartRef.value)
  stageChart.setOption({
    tooltip: { trigger: 'item', formatter: '{b}: {c} 份 ({d}%)' },
    legend: { bottom: 0 },
    series: [
      {
        name: '阶段分布',
        type: 'pie',
        radius: ['42%', '68%'],
        center: ['50%', '44%'],
        avoidLabelOverlap: true,
        label: { formatter: '{b}: {c}' },
        data: rows.map(r => ({ name: r.label, value: r.count })),
      },
    ],
  })
}

async function loadEfficiencyChart(): Promise<void> {
  const rows = await getBidDashboardEfficiency(effRange.value, effDimension.value).catch(() => [])
  await nextTick()
  if (!effChartRef.value)
    return
  if (!effChart)
    effChart = echarts.init(effChartRef.value)
  effChart.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { bottom: 0 },
    grid: { left: 48, right: 24, top: 20, bottom: 44 },
    xAxis: {
      type: 'category',
      data: rows.map(r => r.name),
      axisLabel: { interval: 0, overflow: 'truncate', width: 72 },
    },
    yAxis: [
      { type: 'value', name: '字数' },
      { type: 'value', name: '方案数', minInterval: 1 },
    ],
    series: [
      { name: '累计生成字数', type: 'bar', yAxisIndex: 0, barMaxWidth: 28, data: rows.map(r => r.totalWords) },
      { name: '方案数', type: 'bar', yAxisIndex: 1, barMaxWidth: 22, data: rows.map(r => r.proposalCount) },
    ],
  })
}

async function loadTracking(): Promise<void> {
  loading.value = true
  try {
    const res = await getBidDashboardTracking({
      pageNo: queryParam.pageNo,
      pageSize: queryParam.pageSize,
      stage: queryParam.stage,
      keyword: queryParam.keyword.trim() || undefined,
    })
    trackingList.value = res.list
    total.value = res.total
  }
  finally {
    loading.value = false
  }
}

function handleSearch(): void {
  queryParam.pageNo = 1
  void loadTracking()
}

function handlePageChange(p: number): void {
  queryParam.pageNo = p
  void loadTracking()
}

function handleSizeChange(s: number): void {
  queryParam.pageSize = s
  queryParam.pageNo = 1
  void loadTracking()
}

function goWorkbench(proposalId: string): void {
  void router.push(`/bid/workbench/${proposalId}`)
}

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
</script>

<style scoped>
.dashboard-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.kpi-card {
  border-radius: var(--n1-radius);
}

.kpi-label {
  font-size: 13px;
  color: var(--n1-text-2);
}

.kpi-value {
  margin-top: 8px;
  font-size: 26px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.kpi-sub {
  margin-top: 6px;
  font-size: 12px;
  color: var(--n1-text-3);
}

.charts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.chart-card,
.tracking-card {
  border-radius: var(--n1-radius);
  min-width: 0;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.card-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.chart-controls,
.filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.chart-box {
  height: 280px;
  width: 100%;
}

@media (max-width: 1200px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .charts-grid {
    grid-template-columns: 1fr;
  }
}
</style>
