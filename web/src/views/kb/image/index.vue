<!--
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业图库素材页：左目录树 + 右侧图片卡片网格，支持上传图片、从文档抽图、图注编辑与删除
-->
<template>
  <div class="kb-layout n1-page-card">
    <KbCategoryTree
      v-model="query.categoryId"
      kb-type="image"
      @change="handleSearch"
    />

    <div class="kb-main">
      <el-card class="kb-filter-card" shadow="never">
        <el-form class="search-bar" inline :model="query" @submit.prevent>
          <el-form-item label="关键词">
            <el-input
              v-model="query.keyword"
              placeholder="标题或图注关键词"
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
            <el-button v-hasPermi="'kb:image:create'" type="primary" @click="uploadVisible = true">
              上传图片
            </el-button>
            <el-button v-hasPermi="'kb:image:create'" type="success" @click="openExtractDialog">
              从文档抽图
            </el-button>
          </el-form-item>
        </el-form>
      </el-card>

      <el-card v-loading="loading" shadow="never">
        <el-empty v-if="!loading && list.length === 0" description="暂无图片素材" />
        <div v-else class="kb-image-grid">
          <div v-for="item in list" :key="item.id" class="kb-image-card">
            <el-image
              class="kb-image-thumb"
              :src="item.previewUrl || ''"
              :preview-src-list="item.previewUrl ? [item.previewUrl] : []"
              fit="cover"
            >
              <template #error>
                <div class="kb-image-placeholder">
                  无预览
                </div>
              </template>
            </el-image>
            <div class="kb-image-body">
              <div class="kb-image-title" :title="item.title">
                {{ item.title }}
              </div>
              <div class="kb-image-caption" :title="item.caption || ''">
                {{ item.caption || '暂无图注' }}
              </div>
              <div class="kb-image-actions">
                <el-button
                  v-hasPermi="'kb:image:create'"
                  link
                  type="primary"
                  size="small"
                  @click="openEdit(item)"
                >
                  编辑图注
                </el-button>
                <el-button
                  v-hasPermi="'kb:image:delete'"
                  link
                  type="danger"
                  size="small"
                  @click="handleDelete(item)"
                >
                  删除
                </el-button>
              </div>
            </div>
          </div>
        </div>

        <div class="kb-pagination">
          <el-pagination
            v-model:current-page="query.pageNo"
            v-model:page-size="query.pageSize"
            :total="total"
            :page-sizes="[12, 24, 48]"
            layout="total, sizes, prev, pager, next"
            @current-change="fetchPage"
            @size-change="handleSearch"
          />
        </div>
      </el-card>
    </div>

    <el-dialog v-model="uploadVisible" title="上传图片入库" width="500px">
      <el-form :model="uploadForm" label-width="80px">
        <el-form-item label="图片文件" required>
          <S3Upload
            category="kb_img"
            button-text="选择并直传图片"
            accept=".png,.jpg,.jpeg,.webp,.gif"
            @uploaded="handleImageUploaded"
          />
          <div v-if="uploadForm.fileName" class="kb-file-hint">
            已上传：{{ uploadForm.fileName }}
          </div>
        </el-form-item>
        <el-form-item label="图片标题">
          <el-input v-model="uploadForm.title" maxlength="200" />
        </el-form-item>
        <el-form-item label="图注说明">
          <el-input v-model="uploadForm.caption" type="textarea" :rows="3" placeholder="用于 AI 编标语义搜图" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="uploadVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleCreateImage">
          保存入库
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="editVisible" title="编辑图片图注" width="460px">
      <el-form :model="editForm" label-width="80px">
        <el-form-item label="图片标题" required>
          <el-input v-model="editForm.title" maxlength="200" />
        </el-form-item>
        <el-form-item label="图注说明">
          <el-input v-model="editForm.caption" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleUpdateImage">
          保存
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="extractVisible" title="从企业文档抽图" width="480px">
      <el-form label-width="84px">
        <el-form-item label="选择文档" required>
          <el-select v-model="extractDocId" placeholder="请选择 DOCX 文档素材" style="width: 100%">
            <el-option v-for="doc in docOptions" :key="doc.id" :label="doc.title" :value="doc.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="extractVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleExtractFromDoc">
          开始抽图
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'

import type { FileAssetVO } from '@/api/infra/storage'
import { getKbDocumentPage, type KbDocumentVO } from '@/api/kb/document'
import {
  createKbImage,
  deleteKbImage,
  extractKbImagesFromDoc,
  getKbImagePage,
  updateKbImage,
  type KbImageVO,
} from '@/api/kb/image'
import S3Upload from '@/components/S3Upload/index.vue'

import KbCategoryTree from '../components/KbCategoryTree.vue'

defineOptions({ name: 'KbImageList' })

const query = reactive<{
  pageNo: number
  pageSize: number
  categoryId?: string
  keyword: string
}>({
  pageNo: 1,
  pageSize: 12,
  categoryId: undefined,
  keyword: '',
})

const loading = ref(false)
const saving = ref(false)
const list = ref<KbImageVO[]>([])
const total = ref(0)

const uploadVisible = ref(false)
const uploadForm = reactive({ fileAssetId: '', fileName: '', title: '', caption: '' })

const editVisible = ref(false)
const editForm = reactive({ id: '', title: '', caption: '' })

const extractVisible = ref(false)
const extractDocId = ref('')
const docOptions = ref<KbDocumentVO[]>([])

async function fetchPage(): Promise<void> {
  loading.value = true
  try {
    const res = await getKbImagePage({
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

function handleImageUploaded(asset: FileAssetVO): void {
  uploadForm.fileAssetId = asset.id
  uploadForm.fileName = asset.originalName
  if (!uploadForm.title)
    uploadForm.title = asset.originalName.replace(/\.[^.]+$/, '')
}

async function handleCreateImage(): Promise<void> {
  if (!uploadForm.fileAssetId) {
    ElMessage.warning('请先上传图片')
    return
  }
  saving.value = true
  try {
    await createKbImage({
      fileAssetId: uploadForm.fileAssetId,
      categoryId: query.categoryId ?? null,
      title: uploadForm.title || undefined,
      caption: uploadForm.caption || undefined,
    })
    ElMessage.success('图片已入库')
    uploadVisible.value = false
    uploadForm.fileAssetId = ''
    uploadForm.fileName = ''
    uploadForm.title = ''
    uploadForm.caption = ''
    await fetchPage()
  }
  finally {
    saving.value = false
  }
}

function openEdit(item: KbImageVO): void {
  editForm.id = item.id
  editForm.title = item.title
  editForm.caption = item.caption ?? ''
  editVisible.value = true
}

async function handleUpdateImage(): Promise<void> {
  if (!editForm.title.trim()) {
    ElMessage.warning('请输入图片标题')
    return
  }
  saving.value = true
  try {
    await updateKbImage(editForm.id, {
      title: editForm.title.trim(),
      caption: editForm.caption.trim() || null,
    })
    ElMessage.success('已更新')
    editVisible.value = false
    await fetchPage()
  }
  finally {
    saving.value = false
  }
}

async function openExtractDialog(): Promise<void> {
  extractVisible.value = true
  const res = await getKbDocumentPage({ pageNo: 1, pageSize: 50 })
  docOptions.value = res.list
}

async function handleExtractFromDoc(): Promise<void> {
  if (!extractDocId.value) {
    ElMessage.warning('请选择文档')
    return
  }
  saving.value = true
  try {
    await extractKbImagesFromDoc(extractDocId.value)
    ElMessage.success('已提交后台抽图任务，稍后刷新查看')
    extractVisible.value = false
  }
  finally {
    saving.value = false
  }
}

async function handleDelete(item: KbImageVO): Promise<void> {
  await ElMessageBox.confirm(`确认删除图片「${item.title}」吗？`, '提示', { type: 'warning' })
  await deleteKbImage(item.id)
  ElMessage.success('已删除')
  await fetchPage()
}

onMounted(() => {
  void fetchPage()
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

.kb-image-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 14px;
}

.kb-image-card {
  border: 1px solid var(--n1-card-border);
  border-radius: var(--n1-radius);
  overflow: hidden;
  background: var(--n1-surface-subtle);
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease,
    transform 0.18s ease;
}

.kb-image-card:hover {
  border-color: var(--n1-color-primary-border-subtle);
  box-shadow: var(--n1-card-shadow);
  transform: translateY(-1px);
}

.kb-image-thumb {
  width: 100%;
  height: 148px;
  display: block;
  background: var(--n1-card-bg);
  border-bottom: 1px solid var(--n1-divider);
}

.kb-image-placeholder {
  width: 100%;
  height: 148px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--n1-fill-hover);
  border-bottom: 1px solid var(--n1-divider);
  color: var(--n1-text-3);
  font-size: 13px;
}

.kb-image-body {
  padding: 12px;
}

.kb-image-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kb-image-caption {
  margin-top: 4px;
  font-size: 12px;
  color: var(--n1-text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kb-image-actions {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--n1-divider);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.kb-pagination {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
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
