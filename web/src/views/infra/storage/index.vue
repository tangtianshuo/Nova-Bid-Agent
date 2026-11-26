<!--
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户文件资产与对象存储管理页：展示实时存储空间配额、支持 S3 预签名直传、分类检索、安全下载与删除回收容量
-->
<template>
  <div class="page-container">
    <el-card v-loading="usageLoading">
      <div class="usage-bar">
        <div class="usage-info">
          <div class="usage-title">
            本租户对象存储用量（私有桶强租户前缀隔离）
          </div>
          <div class="usage-meta">
            已用：<strong>{{ formatBytes(usage?.usedBytes ?? 0) }}</strong>
            <span v-if="(usage?.reservedBytes ?? 0) > 0">
              （上传预占：{{ formatBytes(usage?.reservedBytes ?? 0) }}）
            </span>
            / 配额上限：<strong>{{ usage && usage.maxStorageMb < 0 ? '不限' : `${usage?.maxStorageMb ?? 0} MB` }}</strong>
            · 文件总数：<strong>{{ usage?.fileCount ?? 0 }}</strong>
          </div>
        </div>
        <div class="usage-actions">
          <el-select v-model="uploadCategory" style="width: 140px">
            <el-option v-for="item in categoryOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
          <S3Upload
            v-hasPermi="'infra:storage:upload'"
            :category="uploadCategory"
            button-text="S3 直传文件"
            @uploaded="handleUploaded"
          />
        </div>
      </div>
      <el-progress
        v-if="usage && usage.maxStorageBytes > 0"
        class="quota-progress"
        :percentage="usagePercent"
        :status="usagePercent >= 90 ? 'exception' : undefined"
      />
    </el-card>

    <el-card class="table-card">
      <el-form class="search-bar" inline :model="queryParam" @submit.prevent>
        <el-form-item label="文件分类">
          <el-select
            v-model="queryParam.category"
            placeholder="全部分类"
            clearable
            style="width: 150px"
            @change="handleQuery"
          >
            <el-option v-for="item in categoryOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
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

      <N1Table :columns="columns" :data="tableData" :loading="loading" persist-key="InfraStorageTable">
        <template #category="{ row }">
          <el-tag size="small" type="info">
            {{ categoryLabelMap[row.category as FileAssetCategory] ?? row.category }}
          </el-tag>
        </template>
        <template #sizeBytes="{ row }">
          {{ formatBytes(row.sizeBytes) }}
        </template>
        <template #action="{ row }">
          <el-button v-hasPermi="'infra:storage:query'" link type="primary" @click="handleDownload(row)">
            安全下载
          </el-button>
          <el-button v-hasPermi="'infra:storage:delete'" link type="danger" @click="handleDelete(row)">
            删除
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
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'

import {
  deleteFileAsset,
  getStoragePage,
  getStorageUsage,
  presignDownload,
  type FileAssetCategory,
  type FileAssetVO,
  type StorageUsageVO,
} from '@/api/infra/storage'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import S3Upload from '@/components/S3Upload/index.vue'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'InfraStorage' })

const categoryOptions: Array<{ value: FileAssetCategory, label: string }> = [
  { value: 'tender', label: '招标文件' },
  { value: 'boq', label: '工程清单' },
  { value: 'drawing', label: '工程图纸' },
  { value: 'kb_doc', label: '知识库文档' },
  { value: 'kb_img', label: '知识库图库' },
  { value: 'export', label: '导出标书' },
  { value: 'temp', label: '临时文件' },
]

const categoryLabelMap: Record<FileAssetCategory, string> = {
  tender: '招标文件',
  boq: '工程清单',
  drawing: '工程图纸',
  kb_doc: '知识库文档',
  kb_img: '知识库图库',
  export: '导出标书',
  temp: '临时文件',
}

const columns: N1TableColumn[] = [
  { field: 'originalName', title: '文件名称', minWidth: 220 },
  { field: 'category', title: '分类', width: 120, slot: 'category' },
  { field: 'mimeType', title: 'MIME 类型', minWidth: 160 },
  { field: 'sizeBytes', title: '大小', width: 110, align: 'right', slot: 'sizeBytes' },
  { field: 'createTime', title: '上传时间', minWidth: 170, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 150, fixed: 'right', slot: 'action' },
]

const uploadCategory = ref<FileAssetCategory>('tender')
const usageLoading = ref(false)
const usage = ref<StorageUsageVO | null>(null)
const loading = ref(false)
const tableData = ref<FileAssetVO[]>([])
const total = ref(0)

const queryParam = reactive({
  pageNo: 1,
  pageSize: 10,
  category: undefined as FileAssetCategory | undefined,
})

const usagePercent = computed(() => {
  if (!usage.value || usage.value.maxStorageBytes <= 0)
    return 0
  return Math.min(100, Math.round((usage.value.usedBytes / usage.value.maxStorageBytes) * 100))
})

onMounted(() => {
  loadAll()
})

async function loadAll(): Promise<void> {
  await Promise.all([loadUsage(), loadTable()])
}

async function loadUsage(): Promise<void> {
  usageLoading.value = true
  try {
    usage.value = await getStorageUsage()
  }
  finally {
    usageLoading.value = false
  }
}

async function loadTable(): Promise<void> {
  loading.value = true
  try {
    const page = await getStoragePage({
      pageNo: queryParam.pageNo,
      pageSize: queryParam.pageSize,
      category: queryParam.category,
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
  queryParam.category = undefined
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

async function handleUploaded(): Promise<void> {
  await loadAll()
}

async function handleDownload(row: FileAssetVO): Promise<void> {
  const res = await presignDownload(row.id)
  window.open(res.downloadUrl, '_blank', 'noopener,noreferrer')
}

async function handleDelete(row: FileAssetVO): Promise<void> {
  const confirmed = await ElMessageBox.confirm(`确定删除文件「${row.originalName}」并回收配额吗？`, '提示', {
    type: 'warning',
  }).then(() => true).catch(() => false)
  if (!confirmed)
    return
  await deleteFileAsset(row.id)
  ElMessage.success('已删除并回收存储空间')
  await loadAll()
}

function formatBytes(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}
</script>

<style scoped>
.usage-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.usage-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.usage-meta {
  margin-top: 4px;
  font-size: 13px;
  color: var(--n1-text-2);
}

.usage-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.quota-progress {
  margin-top: 12px;
}

.table-card {
  margin-top: 16px;
}
</style>
