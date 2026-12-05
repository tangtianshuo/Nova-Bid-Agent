<!--
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业结构化产品库页面：左目录树 + 右侧 N1Table 列表、单条录入/编辑弹窗及 AI 分析录入弹窗
-->
<template>
  <div class="kb-layout n1-page-card">
    <KbCategoryTree
      v-model="query.categoryId"
      kb-type="product"
      @change="handleSearch"
    />

    <div class="kb-main">
      <el-card class="kb-filter-card" shadow="never">
        <el-form class="search-bar" inline :model="query" @submit.prevent>
          <el-form-item label="关键词">
            <el-input
              v-model="query.keyword"
              placeholder="产品名称 / 品牌 / 规格型号"
              clearable
              @keyup.enter="handleSearch"
            />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleSearch">
              查询
            </el-button>
            <el-button @click="handleReset">
              重置
            </el-button>
            <el-button v-hasPermi="'kb:product:create'" type="primary" @click="openCreate">
              新增产品
            </el-button>
            <el-button v-hasPermi="'kb:product:create'" type="success" @click="aiImportVisible = true">
              AI 分析录入
            </el-button>
          </el-form-item>
        </el-form>
      </el-card>

      <el-card shadow="never">
        <N1Table :columns="columns" :data="list" :loading="loading">
          <template #techParams="{ row }">
            <span>{{ formatTechParams(row.techParams) }}</span>
          </template>
          <template #action="{ row }">
            <el-button v-hasPermi="'kb:product:update'" link type="primary" @click="openEdit(row)">
              编辑
            </el-button>
            <el-button v-hasPermi="'kb:product:delete'" link type="danger" @click="handleDelete(row)">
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

    <el-dialog v-model="saveVisible" :title="editingId ? '编辑产品' : '新增产品'" width="580px">
      <el-form :model="form" label-width="88px">
        <el-form-item label="产品名称" required>
          <el-input v-model="form.name" maxlength="200" />
        </el-form-item>
        <el-form-item label="产品类型">
          <el-input v-model="form.productType" maxlength="100" />
        </el-form-item>
        <el-form-item label="品牌/厂商">
          <el-input v-model="form.brand" maxlength="100" />
        </el-form-item>
        <el-form-item label="规格型号">
          <el-input v-model="form.modelSpec" maxlength="200" />
        </el-form-item>
        <el-form-item label="计量单位">
          <el-input v-model="form.unit" maxlength="50" />
        </el-form-item>
        <el-form-item label="技术参数">
          <div class="kb-param-list">
            <div v-for="(pair, idx) in paramPairs" :key="idx" class="kb-param-row">
              <el-input v-model="pair.key" placeholder="参数名（如额定功率）" />
              <el-input v-model="pair.value" placeholder="参数值（如 55kW）" />
              <el-button link type="danger" @click="paramPairs.splice(idx, 1)">
                删除
              </el-button>
            </div>
            <el-button link type="primary" @click="paramPairs.push({ key: '', value: '' })">
              + 添加参数
            </el-button>
          </div>
        </el-form-item>
        <el-form-item label="产品说明">
          <el-input v-model="form.description" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="saveVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          保存
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="aiImportVisible" title="AI 分析录入产品" width="500px">
      <el-form label-width="96px">
        <el-form-item label="产品资料" required>
          <S3Upload
            category="kb_doc"
            button-text="上传产品手册/XLSX"
            accept=".xlsx,.xls,.docx,.pdf,.txt,.md"
            @uploaded="handleAiFileUploaded"
          />
          <div v-if="aiFileName" class="kb-file-hint">
            已上传：{{ aiFileName }}
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="aiImportVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleAiImport">
          开始 AI 抽取
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'

import type { FileAssetVO } from '@/api/infra/storage'
import { subscribeTaskStream } from '@/api/infra/task'
import {
  aiImportKbProducts,
  createKbProduct,
  deleteKbProduct,
  getKbProductPage,
  updateKbProduct,
  type KbProductVO,
} from '@/api/kb/product'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import S3Upload from '@/components/S3Upload/index.vue'

import KbCategoryTree from '../components/KbCategoryTree.vue'

defineOptions({ name: 'KbProductList' })

const columns: N1TableColumn[] = [
  { field: 'name', title: '产品名称', minWidth: 180 },
  { field: 'productType', title: '类型', width: 110 },
  { field: 'brand', title: '品牌', width: 110 },
  { field: 'modelSpec', title: '规格型号', minWidth: 140 },
  { field: 'unit', title: '单位', width: 70 },
  { field: 'techParams', title: '技术参数', minWidth: 200, slot: 'techParams' },
  { field: 'action', title: '操作', width: 140, fixed: 'right', slot: 'action' },
]

const query = reactive<{ pageNo: number, pageSize: number, categoryId?: string, keyword: string }>({
  pageNo: 1,
  pageSize: 10,
  categoryId: undefined,
  keyword: '',
})

const loading = ref(false)
const saving = ref(false)
const list = ref<KbProductVO[]>([])
const total = ref(0)

const saveVisible = ref(false)
const editingId = ref<string | null>(null)
const editingCategoryId = ref<string | null>(null)
const form = reactive({
  name: '',
  productType: '',
  brand: '',
  modelSpec: '',
  unit: '',
  description: '',
})
const paramPairs = ref<{ key: string, value: string }[]>([])

const aiImportVisible = ref(false)
const aiFileAssetId = ref('')
const aiFileName = ref('')
let importController: AbortController | null = null

function formatTechParams(params: Record<string, string>): string {
  const entries = Object.entries(params ?? {})
  if (entries.length === 0)
    return '-'
  return entries.map(([k, v]) => `${k}: ${v}`).join('；')
}

async function fetchPage(): Promise<void> {
  loading.value = true
  try {
    const res = await getKbProductPage({
      pageNo: query.pageNo,
      pageSize: query.pageSize,
      categoryId: query.categoryId,
      keyword: query.keyword || undefined,
    })
    list.value = res.list
    total.value = res.total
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
  handleSearch()
}

function openCreate(): void {
  editingId.value = null
  editingCategoryId.value = query.categoryId ?? null
  form.name = ''
  form.productType = ''
  form.brand = ''
  form.modelSpec = ''
  form.unit = ''
  form.description = ''
  paramPairs.value = []
  saveVisible.value = true
}

function openEdit(row: KbProductVO): void {
  editingId.value = row.id
  editingCategoryId.value = row.categoryId
  form.name = row.name
  form.productType = row.productType ?? ''
  form.brand = row.brand ?? ''
  form.modelSpec = row.modelSpec ?? ''
  form.unit = row.unit ?? ''
  form.description = row.description ?? ''
  paramPairs.value = Object.entries(row.techParams ?? {}).map(([key, value]) => ({ key, value }))
  saveVisible.value = true
}

async function handleSave(): Promise<void> {
  if (!form.name.trim()) {
    ElMessage.warning('请输入产品名称')
    return
  }
  const techParams: Record<string, string> = {}
  for (const pair of paramPairs.value) {
    if (pair.key.trim() && pair.value.trim())
      techParams[pair.key.trim()] = pair.value.trim()
  }

  saving.value = true
  try {
    const payload = {
      categoryId: editingId.value ? editingCategoryId.value : (query.categoryId ?? null),
      name: form.name.trim(),
      productType: form.productType.trim() || null,
      brand: form.brand.trim() || null,
      modelSpec: form.modelSpec.trim() || null,
      unit: form.unit.trim() || null,
      techParams,
      description: form.description.trim() || null,
    }
    if (editingId.value) {
      await updateKbProduct(editingId.value, payload)
      ElMessage.success('产品已更新')
    }
    else {
      await createKbProduct(payload)
      ElMessage.success('产品已新增')
    }
    saveVisible.value = false
    await fetchPage()
  }
  finally {
    saving.value = false
  }
}

async function handleDelete(row: KbProductVO): Promise<void> {
  await ElMessageBox.confirm(`确认删除产品「${row.name}」吗？`, '提示', { type: 'warning' })
  await deleteKbProduct(row.id)
  ElMessage.success('已删除')
  await fetchPage()
}

function handleAiFileUploaded(asset: FileAssetVO): void {
  aiFileAssetId.value = asset.id
  aiFileName.value = asset.originalName
}

async function handleAiImport(): Promise<void> {
  if (!aiFileAssetId.value) {
    ElMessage.warning('请先上传产品资料')
    return
  }
  saving.value = true
  try {
    const { taskId } = await aiImportKbProducts({
      fileAssetId: aiFileAssetId.value,
      categoryId: query.categoryId ?? null,
    })
    ElMessage.success('已提交 AI 产品分析录入任务')
    aiImportVisible.value = false
    aiFileAssetId.value = ''
    aiFileName.value = ''

    importController?.abort()
    importController = new AbortController()
    void subscribeTaskStream(taskId, {
      signal: importController.signal,
      onEvent(ev) {
        if (ev.status === 'completed') {
          ElMessage.success('AI 产品录入已完成')
          void fetchPage()
        }
        else if (ev.status === 'failed') {
          ElMessage.error(`AI 产品录入失败：${ev.errorMessage || '未知错误'}`)
        }
      },
    })
  }
  finally {
    saving.value = false
  }
}

onMounted(() => {
  void fetchPage()
})

onBeforeUnmount(() => {
  importController?.abort()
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

.kb-param-list {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.kb-param-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.kb-file-hint {
  margin-top: 6px;
  font-size: 12px;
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
