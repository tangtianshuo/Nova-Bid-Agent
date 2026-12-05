<!--
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目管理页：支持一对多技术标方案管理、进入 AI 编标工作台、+ 再写一份克隆、多租户隔离与大纲导出
-->
<template>
  <div class="page-container bid-project-page n1-page-card">
    <section class="tenant-strip">
      <div class="tenant-strip-main">
        <span class="tenant-strip-badge">隔离空间</span>
        <strong class="tenant-strip-name">{{ auth.tenant?.name ?? '默认租户' }}</strong>
        <span class="tenant-strip-desc">
          单个标书项目可并行维护多份技术标方案，点击「进入工作台」或「+ 再写一份」即可启动四步 AI 编标流水线。
        </span>
      </div>
    </section>

    <el-card class="filter-card">
      <el-form class="search-bar" inline :model="queryParam" @submit.prevent>
        <el-form-item label="项目编号">
          <el-input v-model="queryParam.projectCode" placeholder="如 BID-2026-001" clearable @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item label="项目名称">
          <el-input v-model="queryParam.title" placeholder="名称模糊匹配" clearable @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item label="项目类型">
          <el-select v-model="queryParam.projectType" placeholder="全部" clearable style="width: 120px">
            <el-option
              v-for="opt in BID_PROJECT_TYPE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleQuery">
            查询
          </el-button>
          <el-button @click="handleReset">
            重置
          </el-button>
          <el-button v-hasPermi="'bid:project:create'" type="primary" @click="openCreate(false)">
            新建标书项目
          </el-button>
          <el-button v-hasPermi="'bid:proposal:manage'" type="success" @click="openCreate(true)">
            创建技术标
          </el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card class="table-card">
      <N1Table :columns="columns" :data="tableData" :loading="loading">
        <template #projectType="{ row }">
          <el-tag type="info" effect="plain">
            {{ projectTypeLabel(row.projectType) }}
          </el-tag>
        </template>
        <template #parseStatus="{ row }">
          <el-tag :type="parseTagType(row.parseStatus)">
            {{ parseStatusLabel(row.parseStatus) }}
          </el-tag>
        </template>
        <template #proposals="{ row }">
          <div class="proposal-cell">
            <el-button link type="primary" @click="openProposalDrawer(row)">
              技术标 {{ row.proposals?.length ?? 0 }} 份
            </el-button>
            <el-button
              v-if="row.proposals && row.proposals.length > 0"
              link
              type="success"
              @click="goWorkbench(row.proposals[0].id)"
            >
              进入工作台
            </el-button>
            <el-button
              v-else
              v-hasPermi="'bid:proposal:manage'"
              link
              type="success"
              @click="createPrimaryAndEnter(row)"
            >
              新建方案
            </el-button>
          </div>
        </template>
        <template #action="{ row }">
          <el-button link type="primary" @click="openProposalDrawer(row)">
            多方案
          </el-button>
          <el-button
            v-hasPermi="'bid:project:generate'"
            link
            type="primary"
            :loading="generatingId === row.id"
            @click="handleGenerate(row, false)"
          >
            快速大纲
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

    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="项目编号" required>
          <el-input v-model="form.projectCode" placeholder="租户内唯一，如 BID-2026-001" />
        </el-form-item>
        <el-form-item label="项目名称" required>
          <el-input v-model="form.title" placeholder="请输入标书项目名称" />
        </el-form-item>
        <el-form-item label="项目类型" required>
          <el-select v-model="form.projectType" style="width: 100%">
            <el-option
              v-for="opt in BID_PROJECT_TYPE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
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
        <el-form-item label="开标时间">
          <el-date-picker
            v-model="form.bidOpeningAt"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss.SSSZ"
            placeholder="可选，用于标书追踪与校对"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item v-if="createAndEnterWorkbench" label="首份方案名">
          <el-input v-model="form.proposalName" placeholder="留空自动命名为「技术标方案」" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          {{ createAndEnterWorkbench ? '创建并进入工作台' : '确定' }}
        </el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="proposalDrawerVisible" title="项目多方案管理" size="560px">
      <div v-if="activeProject" class="proposal-drawer">
        <div class="proposal-drawer-header">
          <div>
            <div class="drawer-project-title">
              {{ activeProject.title }}
            </div>
            <div class="drawer-project-meta">
              {{ activeProject.projectCode }} · {{ activeProject.customerName }} · {{ projectTypeLabel(activeProject.projectType) }}
            </div>
          </div>
          <el-button v-hasPermi="'bid:proposal:manage'" type="primary" size="small" @click="createPrimaryAndEnter(activeProject)">
            + 新建方案
          </el-button>
        </div>

        <el-empty v-if="!activeProject.proposals || activeProject.proposals.length === 0" description="该项目尚未创建技术标方案">
          <el-button v-hasPermi="'bid:proposal:manage'" type="primary" @click="createPrimaryAndEnter(activeProject)">
            立即创建首份方案并进入工作台
          </el-button>
        </el-empty>

        <div v-else class="proposal-card-list">
          <div
            v-for="item in activeProject.proposals"
            :key="item.id"
            class="proposal-card"
          >
            <div class="proposal-card-top">
              <div class="proposal-name-row">
                <el-tag v-if="item.isPrimary" size="small" type="warning" effect="dark">
                  首
                </el-tag>
                <span class="proposal-name">{{ item.name }}</span>
                <el-tag size="small" type="info" effect="plain">
                  {{ BID_STAGE_LABELS[item.stage] }}
                </el-tag>
              </div>
              <div class="proposal-meta">
                目标 {{ item.targetPages }} 页（约 {{ item.targetWords }} 字） · 已写 {{ item.totalWords }} 字
              </div>
            </div>

            <el-progress :percentage="item.progressPercent" :stroke-width="6" />

            <div class="proposal-card-actions">
              <el-button type="primary" size="small" @click="goWorkbench(item.id)">
                进入工作台
              </el-button>
              <el-button v-hasPermi="'bid:proposal:manage'" size="small" @click="handleCloneProposal(item)">
                + 再写一份
              </el-button>
              <el-button
                v-hasPermi="'bid:proposal:manage'"
                size="small"
                type="danger"
                plain
                @click="handleDeleteProposal(item)"
              >
                删除
              </el-button>
            </div>
          </div>
        </div>
      </div>
    </el-drawer>

    <el-drawer v-model="previewVisible" title="标书大纲预览" size="520px">
      <div v-if="previewProject" class="preview-body">
        <div class="preview-actions">
          <span>项目：{{ previewProject.projectCode }} · {{ previewProject.title }}</span>
          <el-button type="primary" size="small" @click="handleExport(previewProject)">
            导出 Markdown（验权益）
          </el-button>
        </div>
        <pre class="outline-pre">{{ previewProject.outlineContent || '尚未生成大纲，请点击列表中的「快速大纲」按钮。' }}</pre>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import {
  createBidProject,
  deleteBidProject,
  exportBidMarkdown,
  generateBidOutline,
  getBidProjectPage,
  updateBidProject,
} from '@/api/bid/project'
import {
  cloneBidProposal,
  createBidProposal,
  deleteBidProposal,
} from '@/api/bid/proposal'
import {
  BID_PROJECT_TYPE_OPTIONS,
  BID_STAGE_LABELS,
  type BidParseStatus,
  type BidProjectType,
  type BidProjectVO,
  type BidProposalSummaryVO,
} from '@/api/bid/types'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { useAuthStore } from '@/stores/auth'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'BidProjectList' })

const auth = useAuthStore()
const router = useRouter()

const columns: N1TableColumn[] = [
  { field: 'projectCode', title: '项目编号', width: 145 },
  { field: 'title', title: '标书项目名称', minWidth: 190 },
  { field: 'projectType', title: '类型', width: 90, slot: 'projectType' },
  { field: 'customerName', title: '招标单位', minWidth: 140 },
  { field: 'parseStatus', title: '招标解析', width: 95, slot: 'parseStatus' },
  { field: 'proposals', title: '技术标方案', width: 205, slot: 'proposals' },
  { field: 'createTime', title: '创建时间', minWidth: 180, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 240, fixed: 'right', slot: 'action' },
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
  projectType: undefined as BidProjectType | undefined,
})

const dialogVisible = ref(false)
const saving = ref(false)
const editId = ref('')
const createAndEnterWorkbench = ref(false)
const form = reactive({
  projectCode: '',
  title: '',
  customerName: '',
  budget: 100,
  projectType: 'engineering' as BidProjectType,
  bidOpeningAt: null as string | null,
  proposalName: '',
})

const dialogTitle = computed(() => {
  if (editId.value)
    return '编辑标书项目'
  return createAndEnterWorkbench.value ? '创建技术标（新建项目并进入工作台）' : '新建标书项目'
})

const proposalDrawerVisible = ref(false)
const activeProject = ref<BidProjectVO | null>(null)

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
      projectType: queryParam.projectType,
    })
    tableData.value = page.list
    total.value = page.total
    if (activeProject.value) {
      const refreshed = page.list.find(p => p.id === activeProject.value?.id)
      if (refreshed)
        activeProject.value = refreshed
    }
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
  queryParam.projectType = undefined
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

function openCreate(enterWorkbench: boolean): void {
  editId.value = ''
  createAndEnterWorkbench.value = enterWorkbench
  Object.assign(form, {
    projectCode: `BID-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
    title: '',
    customerName: '',
    budget: 100,
    projectType: 'engineering',
    bidOpeningAt: null,
    proposalName: '',
  })
  dialogVisible.value = true
}

function openEdit(row: BidProjectVO): void {
  editId.value = row.id
  createAndEnterWorkbench.value = false
  Object.assign(form, {
    projectCode: row.projectCode,
    title: row.title,
    customerName: row.customerName,
    budget: row.budget,
    projectType: row.projectType ?? 'engineering',
    bidOpeningAt: row.bidOpeningAt ? new Date(row.bidOpeningAt).toISOString() : null,
    proposalName: '',
  })
  dialogVisible.value = true
}

async function handleSave(): Promise<void> {
  saving.value = true
  try {
    if (editId.value) {
      await updateBidProject({
        id: editId.value,
        projectCode: form.projectCode,
        title: form.title,
        customerName: form.customerName,
        budget: form.budget,
        projectType: form.projectType,
        bidOpeningAt: form.bidOpeningAt,
      })
      ElMessage.success('标书项目更新成功')
      dialogVisible.value = false
      await loadTable()
      return
    }

    const projectId = await createBidProject({
      projectCode: form.projectCode,
      title: form.title,
      customerName: form.customerName,
      budget: form.budget,
      projectType: form.projectType,
      bidOpeningAt: form.bidOpeningAt,
    })
    dialogVisible.value = false

    if (createAndEnterWorkbench.value) {
      const proposal = await createBidProposal({
        projectId,
        name: form.proposalName.trim() || `${form.title.trim()}-技术标方案`,
        targetPages: 100,
      })
      ElMessage.success('已创建技术标项目与首份方案')
      await router.push(`/bid/workbench/${proposal.id}`)
      return
    }

    ElMessage.success('标书项目创建成功')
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

function openProposalDrawer(row: BidProjectVO): void {
  activeProject.value = row
  proposalDrawerVisible.value = true
}

async function createPrimaryAndEnter(project: BidProjectVO): Promise<void> {
  const count = project.proposals?.length ?? 0
  const proposal = await createBidProposal({
    projectId: project.id,
    name: count === 0 ? `${project.title}-技术标首案` : `${project.title}-技术标方案${count + 1}`,
    targetPages: 100,
  })
  ElMessage.success('方案创建成功，正在进入 AI 编标工作台')
  proposalDrawerVisible.value = false
  await router.push(`/bid/workbench/${proposal.id}`)
}

async function handleCloneProposal(item: BidProposalSummaryVO): Promise<void> {
  const cloned = await cloneBidProposal(item.id)
  ElMessage.success(`已衍生新方案「${cloned.name}」`)
  await loadTable()
}

async function handleDeleteProposal(item: BidProposalSummaryVO): Promise<void> {
  const ok = await ElMessageBox.confirm(`确定删除技术标方案「${item.name}」吗？`, '提示', { type: 'warning' })
    .then(() => true)
    .catch(() => false)
  if (!ok)
    return
  await deleteBidProposal(item.id)
  ElMessage.success('方案已删除')
  await loadTable()
}

function goWorkbench(proposalId: string): void {
  proposalDrawerVisible.value = false
  void router.push(`/bid/workbench/${proposalId}`)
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

function projectTypeLabel(type: BidProjectType): string {
  return BID_PROJECT_TYPE_OPTIONS.find(o => o.value === type)?.label ?? '工程类'
}

function parseStatusLabel(status: BidParseStatus): string {
  if (status === 'ready')
    return '已解析'
  if (status === 'parsing')
    return '解析中'
  if (status === 'failed')
    return '解析失败'
  return '待解析'
}

function parseTagType(status: BidParseStatus): 'success' | 'warning' | 'danger' | 'info' {
  if (status === 'ready')
    return 'success'
  if (status === 'parsing')
    return 'warning'
  if (status === 'failed')
    return 'danger'
  return 'info'
}
</script>

<style scoped>
.bid-project-page {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.tenant-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-radius: var(--n1-radius);
  border: 1px solid var(--n1-color-primary-border-subtle);
  background: var(--n1-color-primary-bg-light);
}

.tenant-strip-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
  line-height: 1.5;
}

.tenant-strip-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  background: var(--n1-color-primary);
}

.tenant-strip-name {
  color: var(--n1-text-1);
  font-weight: 700;
}

.tenant-strip-desc {
  color: var(--n1-text-2);
}

.filter-card :deep(.el-card__body) {
  padding: 14px 16px 6px;
}

.table-card {
  margin-top: 0;
}

.proposal-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.proposal-drawer {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.proposal-drawer-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--n1-divider);
}

.drawer-project-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.drawer-project-meta {
  margin-top: 4px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--n1-text-3);
}

.proposal-card-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.proposal-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid var(--n1-card-border);
  border-radius: var(--n1-radius);
  background: var(--n1-surface-subtle);
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.proposal-card:hover {
  border-color: var(--n1-color-primary-border-subtle);
  box-shadow: var(--n1-card-shadow);
}

.proposal-card-top {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.proposal-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.proposal-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.proposal-meta {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--n1-text-3);
}

.proposal-card-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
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
  padding: 14px 16px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius);
  background: var(--n1-surface-subtle);
  color: var(--n1-text-1);
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
