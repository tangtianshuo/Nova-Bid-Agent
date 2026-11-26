<!--
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户异步任务中心页：展示 BullMQ 长耗时 AI/导出任务列表、支持 SSE 实时订阅进度与取消任务
-->
<template>
  <div class="page-container">
    <el-card>
      <el-form class="search-bar" inline :model="queryParam" @submit.prevent>
        <el-form-item label="任务状态">
          <el-select
            v-model="queryParam.status"
            placeholder="全部状态"
            clearable
            style="width: 140px"
            @change="handleQuery"
          >
            <el-option label="排队中" value="pending" />
            <el-option label="执行中" value="running" />
            <el-option label="已完成" value="completed" />
            <el-option label="失败" value="failed" />
            <el-option label="已取消" value="cancelled" />
          </el-select>
        </el-form-item>
        <el-form-item label="任务类型">
          <el-input v-model="queryParam.taskType" placeholder="如 bid_generate" clearable @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleQuery">
            查询
          </el-button>
          <el-button @click="handleReset">
            重置
          </el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card class="table-card">
      <N1Table :columns="columns" :data="tableData" :loading="loading" persist-key="InfraTaskTable">
        <template #status="{ row }">
          <el-tag :type="statusTagType(row.status)" size="small">
            {{ statusLabel(row.status) }}
          </el-tag>
        </template>
        <template #progress="{ row }">
          <el-progress :percentage="row.progress" :stroke-width="6" />
        </template>
        <template #action="{ row }">
          <el-button v-hasPermi="'infra:task:query'" link type="primary" @click="openStreamDrawer(row)">
            实时追踪
          </el-button>
          <el-button
            v-if="row.status === 'pending' || row.status === 'running'"
            v-hasPermi="'infra:task:cancel'"
            link
            type="danger"
            @click="handleCancel(row)"
          >
            取消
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

    <el-drawer v-model="drawerVisible" title="任务 SSE 实时追踪" size="460px" @closed="stopStream">
      <div v-if="activeTask" class="stream-panel">
        <el-descriptions :column="1" border size="small">
          <el-descriptions-item label="任务 ID">
            {{ activeTask.id }}
          </el-descriptions-item>
          <el-descriptions-item label="任务类型">
            {{ activeTask.taskType }}
          </el-descriptions-item>
          <el-descriptions-item label="当前状态">
            <el-tag :type="statusTagType(liveStatus)" size="small">
              {{ statusLabel(liveStatus) }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="阶段说明">
            {{ liveStage || '-' }}
          </el-descriptions-item>
        </el-descriptions>
        <el-progress class="drawer-progress" :percentage="liveProgress" />
        <div class="stream-log-title">
          SSE 事件流
        </div>
        <pre class="stream-log-box">{{ streamLogs.join('\n') || '等待事件...' }}</pre>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'

import {
  cancelTask,
  getTaskPage,
  subscribeTaskStream,
  type AsyncTaskStatus,
  type AsyncTaskVO,
} from '@/api/infra/task'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'InfraTask' })

const columns: N1TableColumn[] = [
  { field: 'taskType', title: '任务类型', minWidth: 140 },
  { field: 'status', title: '状态', width: 100, slot: 'status' },
  { field: 'progress', title: '进度', width: 160, slot: 'progress' },
  { field: 'stageMessage', title: '当前阶段', minWidth: 200 },
  { field: 'createTime', title: '提交时间', minWidth: 170, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 150, fixed: 'right', slot: 'action' },
]

const loading = ref(false)
const tableData = ref<AsyncTaskVO[]>([])
const total = ref(0)
const queryParam = reactive({
  pageNo: 1,
  pageSize: 10,
  status: undefined as AsyncTaskStatus | undefined,
  taskType: '',
})

const drawerVisible = ref(false)
const activeTask = ref<AsyncTaskVO | null>(null)
const liveStatus = ref<AsyncTaskStatus>('pending')
const liveProgress = ref(0)
const liveStage = ref('')
const streamLogs = ref<string[]>([])
let abortController: AbortController | null = null

onMounted(() => {
  loadTable()
})

onBeforeUnmount(() => {
  stopStream()
})

async function loadTable(): Promise<void> {
  loading.value = true
  try {
    const page = await getTaskPage({
      pageNo: queryParam.pageNo,
      pageSize: queryParam.pageSize,
      status: queryParam.status,
      taskType: queryParam.taskType || undefined,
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
  queryParam.status = undefined
  queryParam.taskType = ''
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

async function handleCancel(row: AsyncTaskVO): Promise<void> {
  const ok = await ElMessageBox.confirm('确定取消该异步任务并解冻未核销积分吗？', '提示', {
    type: 'warning',
  }).then(() => true).catch(() => false)
  if (!ok)
    return
  await cancelTask(row.id)
  ElMessage.success('任务已取消')
  loadTable()
}

function openStreamDrawer(row: AsyncTaskVO): void {
  stopStream()
  activeTask.value = row
  liveStatus.value = row.status
  liveProgress.value = row.progress
  liveStage.value = row.stageMessage ?? ''
  streamLogs.value = []
  drawerVisible.value = true

  abortController = new AbortController()
  void subscribeTaskStream(row.id, {
    signal: abortController.signal,
    onEvent(ev) {
      liveStatus.value = ev.status
      liveProgress.value = ev.progress
      if (ev.stageMessage)
        liveStage.value = ev.stageMessage
      const line = `[${ev.eventType}] ${ev.progress}% ${ev.stageMessage ?? ''} ${ev.chunk ?? ''}`.trim()
      streamLogs.value.push(line)
      if (ev.eventType === 'completed' || ev.eventType === 'failed' || ev.eventType === 'cancelled') {
        loadTable()
      }
    },
    onError() {
      streamLogs.value.push('[disconnected] SSE 连接已结束')
    },
  }).catch(() => undefined)
}

function stopStream(): void {
  if (abortController) {
    abortController.abort()
    abortController = null
  }
}

function statusLabel(status: AsyncTaskStatus): string {
  const map: Record<AsyncTaskStatus, string> = {
    pending: '排队中',
    running: '执行中',
    completed: '已完成',
    failed: '失败',
    cancelled: '已取消',
  }
  return map[status] ?? status
}

function statusTagType(status: AsyncTaskStatus): 'info' | 'primary' | 'success' | 'danger' | 'warning' {
  const map: Record<AsyncTaskStatus, 'info' | 'primary' | 'success' | 'danger' | 'warning'> = {
    pending: 'info',
    running: 'primary',
    completed: 'success',
    failed: 'danger',
    cancelled: 'warning',
  }
  return map[status] ?? 'info'
}
</script>

<style scoped>
.table-card {
  margin-top: 16px;
}

.stream-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.drawer-progress {
  margin-top: 4px;
}

.stream-log-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.stream-log-box {
  margin: 0;
  padding: 12px;
  border-radius: var(--n1-radius);
  background: var(--n1-bg-subtle);
  color: var(--n1-text-2);
  font-size: 12px;
  line-height: 1.6;
  max-height: 360px;
  overflow: auto;
  white-space: pre-wrap;
}
</style>
