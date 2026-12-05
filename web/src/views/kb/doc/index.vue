<!--
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业文档素材管理页：左目录树 + 右内容区，支持 S3 直传入库、SSE 解析进度、切片预览、重解析与一键抽图
-->
<template>
  <div class="kb-layout n1-page-card">
    <KbCategoryTree
      v-model="query.categoryId"
      kb-type="doc"
      @change="handleSearch"
    />

    <div class="kb-main">
      <el-card class="kb-filter-card" shadow="never">
        <el-form class="search-bar" inline :model="query" @submit.prevent>
          <el-form-item label="文档标题">
            <el-input
              v-model="query.keyword"
              placeholder="输入标题关键词"
              clearable
              @keyup.enter="handleSearch"
            />
          </el-form-item>
          <el-form-item label="解析状态">
            <el-select v-model="query.parseStatus" placeholder="全部" clearable style="width: 130px">
              <el-option label="排队中" value="pending" />
              <el-option label="解析中" value="parsing" />
              <el-option label="已完成" value="ready" />
              <el-option label="解析失败" value="failed" />
            </el-select>
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleSearch">
              查询
            </el-button>
            <el-button @click="handleReset">
              重置
            </el-button>
            <el-button v-hasPermi="'kb:doc:create'" type="primary" @click="uploadVisible = true">
              上传文档素材
            </el-button>
          </el-form-item>
        </el-form>
      </el-card>

      <el-card class="kb-table-card" shadow="never">
        <N1Table :columns="columns" :data="list" :loading="loading">
          <template #parseStatus="{ row }">
            <el-tag :type="statusTagType(row.parseStatus)">
              {{ statusLabel(row.parseStatus) }}
            </el-tag>
          </template>
          <template #action="{ row }">
            <el-button link type="primary" @click="openChunks(row)">
              查看切片
            </el-button>
            <el-button
              v-hasPermi="'kb:doc:create'"
              link
              type="primary"
              :disabled="row.parseStatus === 'pending' || row.parseStatus === 'parsing'"
              @click="handleReparse(row, false)"
            >
              重解析
            </el-button>
            <el-button
              v-hasPermi="'kb:doc:create'"
              link
              type="success"
              :disabled="row.parseStatus === 'pending' || row.parseStatus === 'parsing'"
              @click="handleReparse(row, true)"
            >
              一键抽图
            </el-button>
            <el-button
              v-hasPermi="'kb:doc:delete'"
              link
              type="danger"
              @click="handleDelete(row)"
            >
              删除
            </el-button>
          </template>
        </N1Table>

        <div class="kb-pagination">
          <el-pagination
            v-model:current-page="query.pageNo"
            v-model:page-size="query.pageSize"
            :total="total"
            :page-sizes="[10, 20, 50]"
            layout="total, sizes, prev, pager, next"
            @current-change="fetchPage"
            @size-change="handleSearch"
          />
        </div>
      </el-card>
    </div>

    <el-dialog v-model="uploadVisible" title="上传文档素材" width="520px">
      <el-form :model="uploadForm" label-width="96px">
        <el-form-item label="文档文件" required>
          <S3Upload
            category="kb_doc"
            button-text="选择并直传文档"
            accept=".docx,.doc,.pdf,.txt,.md,.xlsx"
            @uploaded="handleFileUploaded"
          />
          <div v-if="uploadForm.fileName" class="kb-file-hint">
            已上传：{{ uploadForm.fileName }}
          </div>
        </el-form-item>
        <el-form-item label="文档标题">
          <el-input v-model="uploadForm.title" placeholder="留空默认使用文件名" maxlength="200" />
        </el-form-item>
        <el-form-item label="自动抽图">
          <el-switch v-model="uploadForm.extractImages" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="uploadVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" @click="handleCreateDoc">
          确认入库并解析
        </el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="chunksVisible" :title="`切片预览 - ${currentDocTitle}`" size="560px">
      <div v-loading="chunksLoading" class="kb-chunk-list">
        <el-empty v-if="!chunksLoading && chunks.length === 0" description="暂无解析切片" />
        <el-card v-for="chunk in chunks" :key="chunk.id" class="kb-chunk-item" shadow="never">
          <template #header>
            <div class="kb-chunk-header">
              <span>#{{ chunk.chunkIndex + 1 }} {{ chunk.headingPath || '正文片段' }}</span>
              <el-tag size="small" type="info">
                {{ chunk.tokenCount }} tokens
              </el-tag>
            </div>
          </template>
          <div class="kb-chunk-content">
            {{ chunk.content }}
          </div>
        </el-card>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'

import type { FileAssetVO } from '@/api/infra/storage'
import { subscribeTaskStream } from '@/api/infra/task'
import {
  createKbDocument,
  deleteKbDocument,
  getKbDocumentChunks,
  getKbDocumentPage,
  reparseKbDocument,
  type KbDocumentChunkVO,
  type KbDocumentParseStatus,
  type KbDocumentVO,
} from '@/api/kb/document'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import S3Upload from '@/components/S3Upload/index.vue'

import KbCategoryTree from '../components/KbCategoryTree.vue'

defineOptions({ name: 'KbDocList' })

const columns: N1TableColumn[] = [
  { field: 'title', title: '文档标题', minWidth: 220 },
  { field: 'parseStatus', title: '解析状态', width: 110, slot: 'parseStatus' },
  { field: 'chunkCount', title: '切片数', width: 90 },
  { field: 'extractedImageCount', title: '抽图数', width: 90 },
  { field: 'errorMessage', title: '异常信息', minWidth: 160 },
  { field: 'action', title: '操作', width: 240, fixed: 'right', slot: 'action' },
]

const query = reactive<{
  pageNo: number
  pageSize: number
  categoryId?: string
  keyword: string
  parseStatus?: KbDocumentParseStatus
}>({
  pageNo: 1,
  pageSize: 10,
  categoryId: undefined,
  keyword: '',
  parseStatus: undefined,
})

const loading = ref(false)
const list = ref<KbDocumentVO[]>([])
const total = ref(0)

const uploadVisible = ref(false)
const submitting = ref(false)
const uploadForm = reactive({
  fileAssetId: '',
  fileName: '',
  title: '',
  extractImages: true,
})

const chunksVisible = ref(false)
const chunksLoading = ref(false)
const currentDocTitle = ref('')
const chunks = ref<KbDocumentChunkVO[]>([])

const activeStreams = new Map<string, AbortController>()
const terminalTaskIds = new Set<string>()

function statusLabel(status: KbDocumentParseStatus): string {
  const map: Record<KbDocumentParseStatus, string> = {
    pending: '排队中',
    parsing: '解析中',
    ready: '已完成',
    failed: '失败',
  }
  return map[status]
}

function statusTagType(status: KbDocumentParseStatus): 'info' | 'warning' | 'success' | 'danger' {
  const map: Record<KbDocumentParseStatus, 'info' | 'warning' | 'success' | 'danger'> = {
    pending: 'info',
    parsing: 'warning',
    ready: 'success',
    failed: 'danger',
  }
  return map[status]
}

function watchTask(taskId: string): void {
  if (!taskId || activeStreams.has(taskId) || terminalTaskIds.has(taskId))
    return
  const controller = new AbortController()
  activeStreams.set(taskId, controller)
  void subscribeTaskStream(taskId, {
    signal: controller.signal,
    onEvent(ev) {
      if (ev.status === 'completed' || ev.status === 'failed' || ev.status === 'cancelled') {
        activeStreams.delete(taskId)
        terminalTaskIds.add(taskId)
        if (ev.eventType !== 'snapshot') {
          void fetchPage()
        }
      }
    },
    onError() {
      activeStreams.delete(taskId)
    },
    onClose() {
      activeStreams.delete(taskId)
    },
  })
}

async function fetchPage(): Promise<void> {
  loading.value = true
  try {
    const res = await getKbDocumentPage({
      pageNo: query.pageNo,
      pageSize: query.pageSize,
      categoryId: query.categoryId,
      keyword: query.keyword || undefined,
      parseStatus: query.parseStatus,
    })
    list.value = res.list
    total.value = res.total
    for (const item of res.list) {
      if ((item.parseStatus === 'pending' || item.parseStatus === 'parsing') && item.parseTaskId) {
        watchTask(item.parseTaskId)
      }
    }
  }
  finally {
    loading.value = false
  }
}

function handleSearch(): void {
  query.pageNo = 1
  void fetchPage()
}

function handleReset(): void {
  query.keyword = ''
  query.parseStatus = undefined
  handleSearch()
}

function handleFileUploaded(asset: FileAssetVO): void {
  uploadForm.fileAssetId = asset.id
  uploadForm.fileName = asset.originalName
  if (!uploadForm.title) {
    uploadForm.title = asset.originalName.replace(/\.[^.]+$/, '')
  }
}

async function handleCreateDoc(): Promise<void> {
  if (!uploadForm.fileAssetId) {
    ElMessage.warning('请先上传文档文件')
    return
  }
  submitting.value = true
  try {
    const created = await createKbDocument({
      fileAssetId: uploadForm.fileAssetId,
      categoryId: query.categoryId ?? null,
      title: uploadForm.title || undefined,
      extractImages: uploadForm.extractImages,
    })
    ElMessage.success('文档已入库，正在后台解析切片')
    uploadVisible.value = false
    uploadForm.fileAssetId = ''
    uploadForm.fileName = ''
    uploadForm.title = ''
    if (created.parseTaskId)
      watchTask(created.parseTaskId)
    await fetchPage()
  }
  finally {
    submitting.value = false
  }
}

async function handleReparse(row: KbDocumentVO, extractImages: boolean): Promise<void> {
  const updated = await reparseKbDocument(row.id, extractImages)
  ElMessage.success(extractImages ? '已提交文档抽图与重解析任务' : '已提交重解析任务')
  if (updated.parseTaskId)
    watchTask(updated.parseTaskId)
  await fetchPage()
}

async function openChunks(row: KbDocumentVO): Promise<void> {
  currentDocTitle.value = row.title
  chunksVisible.value = true
  chunksLoading.value = true
  try {
    chunks.value = await getKbDocumentChunks(row.id)
  }
  finally {
    chunksLoading.value = false
  }
}

async function handleDelete(row: KbDocumentVO): Promise<void> {
  await ElMessageBox.confirm(`确认删除文档「${row.title}」及其向量切片吗？`, '提示', { type: 'warning' })
  await deleteKbDocument(row.id)
  ElMessage.success('已删除')
  await fetchPage()
}

onMounted(() => {
  void fetchPage()
})

onBeforeUnmount(() => {
  activeStreams.forEach(ctrl => ctrl.abort())
  activeStreams.clear()
})
</script>

<style scoped>
.kb-layout {
  padding: 16px;
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.kb-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.kb-filter-card :deep(.el-card__body) {
  padding: 14px 16px 6px;
}

.kb-pagination {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
}

.kb-file-hint {
  margin-top: 6px;
  font-size: 12px;
  color: var(--n1-text-2);
}

.kb-chunk-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.kb-chunk-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.kb-chunk-content {
  white-space: pre-wrap;
  line-height: 1.65;
  font-size: 13px;
  color: var(--n1-text-2);
}

@media (max-width: 960px) {
  .kb-layout {
    flex-direction: column;
  }

  .kb-main {
    width: 100%;
  }
}
</style>
