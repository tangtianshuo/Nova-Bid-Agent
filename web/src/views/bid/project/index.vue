<!--
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目管理页：演示多租户数据隔离、租户内编号唯一、共享积分预扣/失败原路退还及权益开关导出
-->
<template>
  <div class="page-container">
    <el-alert
      class="tenant-banner"
      type="info"
      :closable="false"
      show-icon
    >
      <template #title>
        当前隔离空间：<strong>{{ auth.tenant?.name ?? '默认租户' }}</strong>
        （Tenant ID：<code>{{ auth.tenant?.id ?? '-' }}</code>）—— 不同租户可使用相同项目编号且数据完全隔离；每次 AI 生成消耗 10 共享积分。
      </template>
    </el-alert>

    <el-card>
      <el-form class="search-bar" inline :model="queryParam" @submit.prevent>
        <el-form-item label="项目编号">
          <el-input v-model="queryParam.projectCode" placeholder="如 BID-2026-001" clearable @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item label="项目名称">
          <el-input v-model="queryParam.title" placeholder="名称模糊匹配" clearable @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="queryParam.status" placeholder="全部" clearable style="width: 120px">
            <el-option label="草稿" value="draft" />
            <el-option label="已生成" value="completed" />
            <el-option label="生成失败" value="failed" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleQuery">
            查询
          </el-button>
          <el-button @click="handleReset">
            重置
          </el-button>
          <el-button v-hasPermi="'bid:project:create'" type="primary" @click="openCreate">
            新建标书项目
          </el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card class="table-card">
      <N1Table :columns="columns" :data="tableData" :loading="loading">
        <template #status="{ row }">
          <el-tag :type="statusTagType(row.status)">
            {{ statusLabel(row.status) }}
          </el-tag>
        </template>
        <template #action="{ row }">
          <el-button
            v-hasPermi="'bid:project:generate'"
            link
            type="primary"
            :loading="generatingId === row.id"
            @click="handleGenerate(row, false)"
          >
            AI 生成(-10分)
          </el-button>
          <el-button
            v-hasPermi="'bid:project:generate'"
            link
            type="warning"
            :loading="generatingId === row.id"
            @click="handleGenerate(row, true)"
          >
            模拟失败(测退还)
          </el-button>
          <el-button link type="success" @click="openPreview(row)">
            大纲/导出
          </el-button>
          <el-button v-hasPermi="'bid:project:update'" link type="primary" @click="openEdit(row)">
            编辑
          </el-button>
          <el-button v-hasPermi="'bid:project:delete'" link type="danger" @click="handleDelete(row)">
            删除
          </el-button>
        </template>
      </N1Table>

      <el-pagination
        class="pagination-bar"
        layout="total, sizes, prev, pager, next, jumper"
        :total="total"
        :current-page="queryParam.pageNo"
        :page-size="queryParam.pageSize"
        :page-sizes="[10, 20, 50]"
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />
    </el-card>

    <el-dialog v-model="dialogVisible" :title="editId ? '编辑标书项目' : '新建标书项目'" width="500px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="项目编号" required>
          <el-input v-model="form.projectCode" placeholder="租户内唯一，如 BID-2026-001" />
        </el-form-item>
        <el-form-item label="项目名称" required>
          <el-input v-model="form.title" placeholder="请输入标书项目名称" />
        </el-form-item>
        <el-form-item label="招标单位" required>
          <el-input v-model="form.customerName" placeholder="请输入招标单位" />
        </el-form-item>
        <el-form-item label="预算（万元）" required>
          <el-input-number
            v-model="form.budget"
            :min="0"
            :precision="2"
            :step="10"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          确定
        </el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="previewVisible" title="标书大纲预览" size="520px">
      <div v-if="previewProject" class="preview-body">
        <div class="preview-actions">
          <span>项目：{{ previewProject.projectCode }} · {{ previewProject.title }}</span>
          <el-button type="primary" size="small" @click="handleExport(previewProject)">
            导出 Markdown（验权益）
          </el-button>
        </div>
        <pre class="outline-pre">{{ previewProject.outlineContent || '尚未生成大纲，请点击列表中的「AI 生成」按钮。' }}</pre>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'

import {
  createBidProject,
  deleteBidProject,
  exportBidMarkdown,
  generateBidOutline,
  getBidProjectPage,
  updateBidProject,
} from '@/api/bid/project'
import type { BidProjectStatus, BidProjectVO } from '@/api/bid/project'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { useAuthStore } from '@/stores/auth'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'BidProjectList' })

const auth = useAuthStore()

const columns: N1TableColumn[] = [
  { field: 'projectCode', title: '项目编号', width: 150 },
  { field: 'title', title: '标书项目名称', minWidth: 180 },
  { field: 'customerName', title: '招标单位', minWidth: 150 },
  { field: 'budget', title: '预算（万元）', width: 120, align: 'right', formatter: ({ cellValue }) => Number(cellValue ?? 0).toFixed(2) },
  { field: 'status', title: '状态', width: 95, slot: 'status' },
  { field: 'aiRunCount', title: 'AI 生成次数', width: 105, align: 'right' },
  { field: 'createTime', title: '创建时间', minWidth: 170, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 340, fixed: 'right', slot: 'action' },
]

const loading = ref(false)
const tableData = ref<BidProjectVO[]>([])
const total = ref(0)
const generatingId = ref('')

const queryParam = reactive({
  pageNo: 1,
  pageSize: 10,
  projectCode: '',
  title: '',
  status: undefined as BidProjectStatus | undefined,
})

const dialogVisible = ref(false)
const saving = ref(false)
const editId = ref('')
const form = reactive({
  projectCode: '',
  title: '',
  customerName: '',
  budget: 100,
})

const previewVisible = ref(false)
const previewProject = ref<BidProjectVO | null>(null)

onMounted(loadTable)

async function loadTable(): Promise<void> {
  loading.value = true
  try {
    const page = await getBidProjectPage({
      pageNo: queryParam.pageNo,
      pageSize: queryParam.pageSize,
      projectCode: queryParam.projectCode || undefined,
      title: queryParam.title || undefined,
      status: queryParam.status,
    })
    tableData.value = page.list
    total.value = page.total
  }
  finally {
    loading.value = false
  }
}

function handleQuery(): void {
  queryParam.pageNo = 1
  loadTable()
}

function handleReset(): void {
  queryParam.projectCode = ''
  queryParam.title = ''
  queryParam.status = undefined
  handleQuery()
}

function handlePageChange(pageNo: number): void {
  queryParam.pageNo = pageNo
  loadTable()
}

function handleSizeChange(pageSize: number): void {
  queryParam.pageSize = pageSize
  queryParam.pageNo = 1
  loadTable()
}

function openCreate(): void {
  editId.value = ''
  Object.assign(form, { projectCode: '', title: '', customerName: '', budget: 100 })
  dialogVisible.value = true
}

function openEdit(row: BidProjectVO): void {
  editId.value = row.id
  Object.assign(form, {
    projectCode: row.projectCode,
    title: row.title,
    customerName: row.customerName,
    budget: row.budget,
  })
  dialogVisible.value = true
}

async function handleSave(): Promise<void> {
  saving.value = true
  try {
    if (editId.value) {
      await updateBidProject({ id: editId.value, ...form })
      ElMessage.success('标书项目更新成功')
    }
    else {
      await createBidProject({ ...form })
      ElMessage.success('标书项目创建成功')
    }
    dialogVisible.value = false
    await loadTable()
  }
  finally {
    saving.value = false
  }
}

async function handleDelete(row: BidProjectVO): Promise<void> {
  const ok = await ElMessageBox.confirm(`确定删除标书项目「${row.title}」吗？`, '提示', { type: 'warning' })
    .then(() => true)
    .catch(() => false)
  if (!ok)
    return
  await deleteBidProject(row.id)
  ElMessage.success('删除成功')
  await loadTable()
}

async function handleGenerate(row: BidProjectVO, simulateFail: boolean): Promise<void> {
  generatingId.value = row.id
  try {
    const res = await generateBidOutline(row.id, simulateFail)
    const balanceHint = res.remainingBalance === null ? '（平台租户免扣积分）' : `，剩余共享积分 ${res.remainingBalance}`
    ElMessage.success(`大纲生成成功，消耗 ${res.creditsCharged} 积分${balanceHint}`)
    previewProject.value = res.project
    previewVisible.value = true
    await loadTable()
  }
  catch {
    // 失败时（含模拟失败自动退还积分 / 积分不足 300500001）由 http 拦截器弹出后端提示，刷新列表状态
    await loadTable()
  }
  finally {
    generatingId.value = ''
  }
}

function openPreview(row: BidProjectVO): void {
  previewProject.value = row
  previewVisible.value = true
}

async function handleExport(row: BidProjectVO): Promise<void> {
  const res = await exportBidMarkdown(row.id)
  const blob = new Blob([res.content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = res.filename
  link.click()
  URL.revokeObjectURL(url)
  ElMessage.success(`已导出 ${res.filename}`)
}

function statusLabel(status: BidProjectStatus): string {
  if (status === 'completed')
    return '已生成'
  if (status === 'failed')
    return '失败'
  if (status === 'generating')
    return '生成中'
  return '草稿'
}

function statusTagType(status: BidProjectStatus): 'success' | 'danger' | 'warning' | 'info' {
  if (status === 'completed')
    return 'success'
  if (status === 'failed')
    return 'danger'
  if (status === 'generating')
    return 'warning'
  return 'info'
}
</script>

<style scoped>
.tenant-banner {
  margin-bottom: 12px;
}

.preview-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.preview-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.outline-pre {
  margin: 0;
  padding: 14px;
  border-radius: var(--n1-radius);
  background: var(--n1-fill-hover);
  color: var(--n1-text-1);
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
