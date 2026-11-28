<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 技术标导出审批中心页（待审批 / 已处理 / 审批历史三视图，展示本轮新增字数、累计字数、同意/驳回与已失效状态）
-->
<template>
  <div class="page-container">
    <el-card>
      <el-tabs v-model="activeTab" @tab-change="handleTabChange">
        <el-tab-pane label="待审批" name="pending" />
        <el-tab-pane label="已处理" name="processed" />
        <el-tab-pane label="审批历史" name="all" />
      </el-tabs>

      <N1Table :columns="columns" :data="tableData" :loading="loading">
        <template #status="{ row }">
          <el-tag :type="statusTagType(row.status)">
            {{ statusLabel(row.status) }}
          </el-tag>
        </template>
        <template #action="{ row }">
          <el-button
            v-if="row.status === 'pending'"
            v-hasPermi="'bid:export:approve'"
            link
            type="success"
            @click="handleApprove(row)"
          >
            同意
          </el-button>
          <el-button
            v-if="row.status === 'pending'"
            v-hasPermi="'bid:export:approve'"
            link
            type="danger"
            @click="handleReject(row)"
          >
            驳回
          </el-button>
          <el-button
            v-if="row.status === 'approved' && row.exportDocxFileId"
            link
            type="primary"
            @click="handleDownload(row)"
          >
            下载成果
          </el-button>
        </template>
      </N1Table>

      <el-pagination
        class="pagination-bar"
        layout="total, sizes, prev, pager, next, jumper"
        :total="total"
        :current-page="pageNo"
        :page-size="pageSize"
        :page-sizes="[10, 20, 50]"
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, ref } from 'vue'

import {
  approveBidExport,
  getBidExportApprovalPage,
  getBidExportDownload,
  rejectBidExport,
  type BidExportApprovalStatus,
  type BidExportApprovalVO,
} from '@/api/bid/export-approval'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'BidExportApproval' })

const columns: N1TableColumn[] = [
  { field: 'projectTitle', title: '项目名称', minWidth: 180 },
  { field: 'proposalName', title: '技术标方案', minWidth: 160 },
  { field: 'deltaWords', title: '本轮新增字数', width: 120, align: 'right' },
  { field: 'cumulativeWords', title: '累计字数', width: 110, align: 'right' },
  { field: 'physicalPageCount', title: '物理页数', width: 95, align: 'right' },
  { field: 'status', title: '审批状态', width: 160, slot: 'status' },
  { field: 'rejectReason', title: '驳回原因', minWidth: 150 },
  { field: 'createTime', title: '申请时间', minWidth: 165, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 180, fixed: 'right', slot: 'action' },
]

const activeTab = ref<'pending' | 'processed' | 'all'>('pending')
const loading = ref(false)
const tableData = ref<BidExportApprovalVO[]>([])
const total = ref(0)
const pageNo = ref(1)
const pageSize = ref(10)

onMounted(loadTable)

async function loadTable(): Promise<void> {
  loading.value = true
  try {
    const res = await getBidExportApprovalPage({
      pageNo: pageNo.value,
      pageSize: pageSize.value,
      tab: activeTab.value,
    })
    tableData.value = res.list
    total.value = res.total
  }
  finally {
    loading.value = false
  }
}

function handleTabChange(): void {
  pageNo.value = 1
  void loadTable()
}

function handlePageChange(p: number): void {
  pageNo.value = p
  void loadTable()
}

function handleSizeChange(s: number): void {
  pageSize.value = s
  pageNo.value = 1
  void loadTable()
}

async function handleApprove(row: BidExportApprovalVO): Promise<void> {
  await approveBidExport(row.id)
  ElMessage.success('审批通过，已自动触发整份暗标 Word/PDF 编译')
  await loadTable()
}

async function handleReject(row: BidExportApprovalVO): Promise<void> {
  const res = await ElMessageBox.prompt('请填写驳回原因', '驳回导出申请', {
    confirmButtonText: '确认驳回',
    cancelButtonText: '取消',
  }).catch(() => null)
  if (!res?.value?.trim())
    return
  await rejectBidExport(row.id, res.value.trim())
  ElMessage.success('已驳回该导出申请')
  await loadTable()
}

async function handleDownload(row: BidExportApprovalVO): Promise<void> {
  const dl = await getBidExportDownload(row.id)
  if (!dl.docxUrl)
    return
  const link = document.createElement('a')
  link.href = dl.docxUrl
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.download = `${row.proposalName || 'proposal'}.docx`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

function statusLabel(status: BidExportApprovalStatus): string {
  if (status === 'approved')
    return '已同意'
  if (status === 'rejected')
    return '已驳回'
  if (status === 'expired')
    return '已同意（已失效）'
  return '待审批'
}

function statusTagType(status: BidExportApprovalStatus): 'success' | 'danger' | 'warning' | 'info' {
  if (status === 'approved')
    return 'success'
  if (status === 'rejected')
    return 'danger'
  if (status === 'expired')
    return 'info'
  return 'warning'
}
</script>
