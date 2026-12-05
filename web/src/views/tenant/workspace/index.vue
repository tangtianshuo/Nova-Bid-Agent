<!--
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户自助「订阅与积分」工作台：展示当前套餐与配额用量、个人升企业、双余额池积分、自助下单与流水记录
-->
<template>
  <div class="page-container n1-page-card">
    <el-row :gutter="16">
      <el-col :xs="24" :md="12">
        <el-card v-loading="loading">
          <template #header>
            <div class="card-header">
              <span>当前租户与订阅</span>
              <el-button
                v-if="current?.tenant?.tenantType === 'personal'"
                v-hasPermi="'tenant:subscription:self'"
                type="primary"
                size="small"
                @click="handleUpgradeEnterprise"
              >
                升级为企业租户
              </el-button>
            </div>
          </template>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="租户名称">
              {{ current?.tenant?.name ?? '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="租户类型">
              {{ current?.tenant?.tenantType === 'personal' ? '个人租户' : '企业租户' }}
            </el-descriptions-item>
            <el-descriptions-item label="当前套餐">
              <el-tag type="primary">
                {{ current?.subscription?.planName ?? '未开通' }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="订阅状态">
              <el-tag :type="current?.subscription?.active ? 'success' : 'danger'">
                {{ current?.subscription?.active ? (current?.subscription?.isPermanent ? '永久有效' : '有效') : '已到期' }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="成员席位">
              {{ current?.usage.users ?? 0 }} / {{ formatLimit(current?.subscription?.quotasSnapshot.maxUsers) }}
            </el-descriptions-item>
            <el-descriptions-item label="部门配额">
              {{ current?.usage.depts ?? 0 }} / {{ formatLimit(current?.subscription?.quotasSnapshot.maxDepts) }}
            </el-descriptions-item>
            <el-descriptions-item label="存储空间" :span="2">
              {{ formatStorageUsage() }}
            </el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-col>

      <el-col :xs="24" :md="12">
        <el-card v-loading="loading">
          <template #header>
            <div class="card-header">
              <span>共享积分账本（双余额池）</span>
              <span class="credit-total">可用总积分：{{ current?.credit?.totalBalance ?? 0 }}</span>
            </div>
          </template>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="本月周期积分（月末清零）">
              <strong>{{ current?.credit?.periodBalance ?? 0 }}</strong> / {{ current?.credit?.periodGranted ?? 0 }}
            </el-descriptions-item>
            <el-descriptions-item label="永久奖励积分（永不清零）">
              <strong>{{ current?.credit?.bonusBalance ?? 0 }}</strong>
            </el-descriptions-item>
            <el-descriptions-item label="累计发放">
              {{ current?.credit?.totalGranted ?? 0 }}
            </el-descriptions-item>
            <el-descriptions-item label="累计净消耗">
              {{ current?.credit?.totalConsumed ?? 0 }}
            </el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-col>
    </el-row>

    <el-card class="section-card">
      <template #header>
        <span>可选订阅套餐（付费套餐下单后请联系平台确认线下收款）</span>
      </template>
      <div class="plan-grid">
        <div v-for="plan in activePlans" :key="plan.id" class="plan-card">
          <div class="plan-name">
            {{ plan.name }}
          </div>
          <div class="plan-price">
            {{ plan.price === 0 ? '免费' : `¥${(plan.price / 100).toFixed(2)}` }}
          </div>
          <ul class="plan-features">
            <li>成员上限：{{ formatLimit(plan.maxUsers) }}</li>
            <li>部门上限：{{ formatLimit(plan.maxDepts) }}</li>
            <li>月度共享积分：{{ plan.creditsPerPeriod }}</li>
            <li>开放 API：{{ plan.featureApi ? '支持' : '不支持' }}</li>
          </ul>
          <el-button
            v-hasPermi="'tenant:subscription:self'"
            type="primary"
            plain
            :disabled="current?.subscription?.planId === plan.id && plan.price === 0"
            @click="handleOrderPlan(plan)"
          >
            {{ plan.price === 0 ? '免费开通' : '自助下单升级/续费' }}
          </el-button>
        </div>
      </div>
    </el-card>

    <el-card class="section-card">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="积分流水" name="transactions">
          <N1Table :columns="txColumns" :data="txList" :loading="txLoading" persist-key="TenantWorkspaceTx" />
          <el-pagination
            class="pagination-bar"
            layout="total, prev, pager, next"
            :total="txTotal"
            :current-page="txQuery.pageNo"
            :page-size="txQuery.pageSize"
            @current-change="handleTxPageChange"
          />
        </el-tab-pane>
        <el-tab-pane label="我的订单" name="orders">
          <N1Table :columns="orderColumns" :data="orderList" :loading="orderLoading" persist-key="TenantWorkspaceOrders" />
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'

import { getStorageUsage } from '@/api/infra/storage'
import type { StorageUsageVO } from '@/api/infra/storage'
import { getCreditTransactions } from '@/api/tenant/credit'
import type { CreditTransactionVO } from '@/api/tenant/credit'
import { listActivePlans } from '@/api/tenant/plan'
import type { PlanVO } from '@/api/tenant/plan'
import { createSubscriptionOrder, getCurrentSubscription, getMyOrderPage } from '@/api/tenant/subscription'
import type { CurrentSubscriptionVO, OrderVO } from '@/api/tenant/subscription'
import { upgradeEnterprise } from '@/api/tenant/tenant'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'TenantWorkspace' })

const loading = ref(false)
const current = ref<CurrentSubscriptionVO | null>(null)
const storageUsage = ref<StorageUsageVO | null>(null)
const activePlans = ref<PlanVO[]>([])
const activeTab = ref('transactions')

const txLoading = ref(false)
const txList = ref<CreditTransactionVO[]>([])
const txTotal = ref(0)
const txQuery = reactive({ pageNo: 1, pageSize: 10 })

const orderLoading = ref(false)
const orderList = ref<OrderVO[]>([])

const txColumns: N1TableColumn[] = [
  { field: 'type', title: '类型', width: 100 },
  { field: 'amount', title: '总变动', width: 100, align: 'right' },
  { field: 'periodDelta', title: '周期池变动', width: 110, align: 'right' },
  { field: 'bonusDelta', title: '永久池变动', width: 110, align: 'right' },
  { field: 'balanceAfter', title: '变动后余额', width: 110, align: 'right' },
  { field: 'remark', title: '说明', minWidth: 200 },
  { field: 'createTime', title: '时间', minWidth: 170, formatter: dateTimeFormatter },
]

const orderColumns: N1TableColumn[] = [
  { field: 'orderNo', title: '订单号', minWidth: 180 },
  { field: 'planName', title: '套餐', minWidth: 140 },
  { field: 'amount', title: '金额（元）', width: 110, align: 'right', formatter: ({ cellValue }) => (Number(cellValue ?? 0) / 100).toFixed(2) },
  { field: 'status', title: '状态', width: 100 },
  { field: 'createTime', title: '下单时间', minWidth: 170, formatter: dateTimeFormatter },
]

onMounted(() => {
  loadAll()
})

async function loadAll(): Promise<void> {
  loading.value = true
  try {
    const [cur, plans, storage] = await Promise.all([
      getCurrentSubscription(),
      listActivePlans(),
      getStorageUsage().catch(() => null),
    ])
    current.value = cur
    activePlans.value = plans
    storageUsage.value = storage
  }
  finally {
    loading.value = false
  }
  await Promise.all([loadTransactions(), loadOrders()])
}

async function loadTransactions(): Promise<void> {
  txLoading.value = true
  try {
    const page = await getCreditTransactions({ ...txQuery })
    txList.value = page.list
    txTotal.value = page.total
  }
  finally {
    txLoading.value = false
  }
}

async function loadOrders(): Promise<void> {
  orderLoading.value = true
  try {
    const page = await getMyOrderPage({ pageNo: 1, pageSize: 20 })
    orderList.value = page.list
  }
  catch {
    orderList.value = []
  }
  finally {
    orderLoading.value = false
  }
}

function handleTxPageChange(pageNo: number): void {
  txQuery.pageNo = pageNo
  loadTransactions()
}

async function handleOrderPlan(plan: PlanVO): Promise<void> {
  const confirmed = await ElMessageBox.confirm(
    plan.price === 0
      ? `确定立即开通「${plan.name}」吗？`
      : `确定下单「${plan.name}」（¥${(plan.price / 100).toFixed(2)}）吗？下单后将由平台确认线下收款并立即生效。`,
    '订阅确认',
    { type: 'info' },
  ).then(() => true).catch(() => false)
  if (!confirmed)
    return
  const order = await createSubscriptionOrder(plan.id)
  if (order.status === 'paid') {
    ElMessage.success('套餐已即时生效')
  }
  else {
    ElMessage.success(`订单 ${order.orderNo} 已提交，请联系平台确认线下收款`)
  }
  await loadAll()
}

async function handleUpgradeEnterprise(): Promise<void> {
  const result = await ElMessageBox.prompt('请输入升级后的企业名称（留空沿用原名称）', '升级为企业租户', {
    confirmButtonText: '确认升级',
    cancelButtonText: '取消',
  }).catch(() => null)
  if (!result)
    return
  await upgradeEnterprise(result.value || undefined)
  ElMessage.success('已成功升级为企业租户')
  await loadAll()
}

function formatLimit(value?: number): string {
  if (value === undefined)
    return '-'
  return value < 0 ? '不限' : String(value)
}

function formatStorageUsage(): string {
  if (!storageUsage.value)
    return '-'
  const usedMb = (storageUsage.value.usedBytes / (1024 * 1024)).toFixed(2)
  const limit = storageUsage.value.maxStorageMb < 0 ? '不限' : `${storageUsage.value.maxStorageMb} MB`
  return `${usedMb} MB / ${limit}（${storageUsage.value.fileCount} 个文件）`
}
</script>

<style scoped>
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.credit-total {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--n1-color-primary);
}

.section-card {
  margin-top: 16px;
}

.plan-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}

.plan-card {
  padding: 18px;
  border: 1px solid var(--n1-card-border);
  border-radius: var(--n1-radius);
  background: var(--n1-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.plan-card:hover {
  border-color: var(--n1-color-primary-border-subtle);
  box-shadow: var(--n1-card-shadow);
}

.plan-name {
  font-size: 16px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.plan-price {
  font-size: 22px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  color: var(--n1-color-primary);
}

.plan-features {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  color: var(--n1-text-2);
  flex: 1;
}
</style>
