<!--
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 平台订阅与订单管理页：确认线下收款开通/升级/续费、关闭订单与查看全量租户订阅状态
-->
<template>
  <div class="page-container">
    <el-card>
      <el-tabs v-model="activeTab" @tab-change="handleTabChange">
        <el-tab-pane label="订阅订单（线下收款确认）" name="orders">
          <N1Table :columns="orderColumns" :data="orders" :loading="orderLoading" persist-key="PlatformOrders">
            <template #status="{ row }">
              <el-tag :type="row.status === 'paid' ? 'success' : row.status === 'pending' ? 'warning' : 'info'">
                {{ row.status === 'paid' ? '已开通' : row.status === 'pending' ? '待确认' : '已关闭' }}
              </el-tag>
            </template>
            <template #action="{ row }">
              <el-button
                v-if="row.status === 'pending'"
                v-hasPermi="'tenant:subscription:assign'"
                link
                type="primary"
                @click="handleConfirmOrder(row)"
              >
                确认收款开通
              </el-button>
              <el-button
                v-if="row.status === 'pending'"
                v-hasPermi="'tenant:subscription:assign'"
                link
                type="danger"
                @click="handleCloseOrder(row)"
              >
                关闭
              </el-button>
            </template>
          </N1Table>
          <el-pagination
            class="pagination-bar"
            layout="total, prev, pager, next"
            :total="orderTotal"
            :current-page="orderQuery.pageNo"
            :page-size="orderQuery.pageSize"
            @current-change="handleOrderPageChange"
          />
        </el-tab-pane>

        <el-tab-pane label="租户订阅实例" name="subscriptions">
          <N1Table :columns="subColumns" :data="subscriptions" :loading="subLoading" persist-key="PlatformSubscriptions">
            <template #active="{ row }">
              <el-tag :type="row.active ? 'success' : 'danger'">
                {{ row.active ? (row.isPermanent ? '永久有效' : '有效') : '已到期' }}
              </el-tag>
            </template>
          </N1Table>
          <el-pagination
            class="pagination-bar"
            layout="total, prev, pager, next"
            :total="subTotal"
            :current-page="subQuery.pageNo"
            :page-size="subQuery.pageSize"
            @current-change="handleSubPageChange"
          />
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'

import { closeOrder, confirmOrder, getOrderPage, getSubscriptionPage } from '@/api/tenant/subscription'
import type { OrderVO, SubscriptionVO } from '@/api/tenant/subscription'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'TenantSubscriptionList' })

const activeTab = ref('orders')

const orderLoading = ref(false)
const orders = ref<OrderVO[]>([])
const orderTotal = ref(0)
const orderQuery = reactive({ pageNo: 1, pageSize: 10 })

const subLoading = ref(false)
const subscriptions = ref<SubscriptionVO[]>([])
const subTotal = ref(0)
const subQuery = reactive({ pageNo: 1, pageSize: 10 })

const orderColumns: N1TableColumn[] = [
  { field: 'orderNo', title: '订单号', minWidth: 170 },
  { field: 'tenantName', title: '租户', minWidth: 140 },
  { field: 'planName', title: '套餐', minWidth: 140 },
  { field: 'amount', title: '金额（元）', width: 100, align: 'right', formatter: ({ cellValue }) => (Number(cellValue ?? 0) / 100).toFixed(2) },
  { field: 'channel', title: '渠道', width: 90 },
  { field: 'status', title: '状态', width: 90, slot: 'status' },
  { field: 'createTime', title: '下单时间', minWidth: 170, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 170, fixed: 'right', slot: 'action' },
]

const subColumns: N1TableColumn[] = [
  { field: 'tenantName', title: '租户', minWidth: 150 },
  { field: 'planName', title: '当前套餐', minWidth: 140 },
  { field: 'tierCode', title: '档位', width: 100 },
  { field: 'active', title: '状态', width: 100, slot: 'active' },
  { field: 'startAt', title: '生效时间', minWidth: 170, formatter: dateTimeFormatter },
  { field: 'expireAt', title: '到期时间', minWidth: 170, formatter: dateTimeFormatter },
]

onMounted(() => {
  loadOrders()
})

async function loadOrders(): Promise<void> {
  orderLoading.value = true
  try {
    const page = await getOrderPage({ ...orderQuery })
    orders.value = page.list
    orderTotal.value = page.total
  }
  finally {
    orderLoading.value = false
  }
}

async function loadSubscriptions(): Promise<void> {
  subLoading.value = true
  try {
    const page = await getSubscriptionPage({ ...subQuery })
    subscriptions.value = page.list
    subTotal.value = page.total
  }
  finally {
    subLoading.value = false
  }
}

function handleTabChange(name: string | number): void {
  if (name === 'orders')
    loadOrders()
  else
    loadSubscriptions()
}

function handleOrderPageChange(pageNo: number): void {
  orderQuery.pageNo = pageNo
  loadOrders()
}

function handleSubPageChange(pageNo: number): void {
  subQuery.pageNo = pageNo
  loadSubscriptions()
}

async function handleConfirmOrder(order: OrderVO): Promise<void> {
  const result = await ElMessageBox.prompt(
    `确认已收到租户「${order.tenantName ?? order.tenantId}」的线下款项 ¥${(order.amount / 100).toFixed(2)} 并立即开通「${order.planName}」？可填写回单号：`,
    '确认线下收款',
    { confirmButtonText: '确认开通', cancelButtonText: '取消' },
  ).catch(() => null)
  if (!result)
    return
  await confirmOrder({ orderId: order.id, transactionId: result.value || undefined })
  ElMessage.success('已确认收款并完成开通/续费')
  await loadOrders()
}

async function handleCloseOrder(order: OrderVO): Promise<void> {
  const ok = await ElMessageBox.confirm(`确定关闭订单 ${order.orderNo} 吗？`, '提示', { type: 'warning' })
    .then(() => true)
    .catch(() => false)
  if (!ok)
    return
  await closeOrder(order.id)
  ElMessage.success('订单已关闭')
  await loadOrders()
}
</script>
