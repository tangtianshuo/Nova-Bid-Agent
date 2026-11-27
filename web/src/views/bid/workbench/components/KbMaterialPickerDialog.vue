<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 企业素材库挑选弹窗：支持按关键词检索并多选企业文档素材与结构化产品素材，回传关联 ID 集合
-->
<template>
  <el-dialog
    :model-value="modelValue"
    title="从企业知识库挑选素材"
    width="760px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-tabs v-model="activeTab">
      <el-tab-pane :label="`文档素材（已选 ${selectedDocIds.length}）`" name="doc">
        <div class="picker-search">
          <el-input
            v-model="docKeyword"
            placeholder="搜索技术方案 / 业绩文档标题"
            clearable
            @keyup.enter="loadDocs"
          />
          <el-button type="primary" @click="loadDocs">
            搜索
          </el-button>
        </div>

        <el-table v-loading="loadingDocs" :data="docList" size="small" max-height="320">
          <el-table-column width="54" align="center">
            <template #default="{ row }">
              <el-checkbox
                :model-value="selectedDocIds.includes(row.id)"
                @change="toggleDoc(row.id, Boolean($event))"
              />
            </template>
          </el-table-column>
          <el-table-column prop="title" label="文档标题" min-width="200" show-overflow-tooltip />
          <el-table-column prop="chunkCount" label="切片数" width="80" align="right" />
          <el-table-column prop="parseStatus" label="解析态" width="90" />
        </el-table>
      </el-tab-pane>

      <el-tab-pane :label="`产品素材（已选 ${selectedProductIds.length}）`" name="product">
        <div class="picker-search">
          <el-input
            v-model="productKeyword"
            placeholder="搜索产品名称 / 品牌 / 型号规格"
            clearable
            @keyup.enter="loadProducts"
          />
          <el-button type="primary" @click="loadProducts">
            搜索
          </el-button>
        </div>

        <el-table v-loading="loadingProducts" :data="productList" size="small" max-height="320">
          <el-table-column width="54" align="center">
            <template #default="{ row }">
              <el-checkbox
                :model-value="selectedProductIds.includes(row.id)"
                @change="toggleProduct(row.id, Boolean($event))"
              />
            </template>
          </el-table-column>
          <el-table-column prop="name" label="产品名称" min-width="160" show-overflow-tooltip />
          <el-table-column prop="modelSpec" label="型号规格" width="140" show-overflow-tooltip />
          <el-table-column prop="brand" label="品牌" width="110" show-overflow-tooltip />
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <template #footer>
      <el-button @click="emit('update:modelValue', false)">
        取消
      </el-button>
      <el-button type="primary" @click="handleConfirm">
        确认关联（文档 {{ selectedDocIds.length }} / 产品 {{ selectedProductIds.length }}）
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'

import { getKbDocumentPage, type KbDocumentVO } from '@/api/kb/document'
import { getKbProductPage, type KbProductVO } from '@/api/kb/product'

const props = defineProps<{
  modelValue: boolean
  initialDocIds: string[]
  initialProductIds: string[]
}>()

const emit = defineEmits<{
  'update:modelValue': [visible: boolean]
  confirm: [payload: { docIds: string[], productIds: string[] }]
}>()

const activeTab = ref<'doc' | 'product'>('doc')
const docKeyword = ref('')
const productKeyword = ref('')
const loadingDocs = ref(false)
const loadingProducts = ref(false)
const docList = ref<KbDocumentVO[]>([])
const productList = ref<KbProductVO[]>([])
const selectedDocIds = ref<string[]>([])
const selectedProductIds = ref<string[]>([])

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible)
      return
    selectedDocIds.value = [...props.initialDocIds]
    selectedProductIds.value = [...props.initialProductIds]
    void loadDocs()
    void loadProducts()
  },
)

async function loadDocs(): Promise<void> {
  loadingDocs.value = true
  try {
    const res = await getKbDocumentPage({
      pageNo: 1,
      pageSize: 50,
      keyword: docKeyword.value || undefined,
    })
    docList.value = res.list
  }
  finally {
    loadingDocs.value = false
  }
}

async function loadProducts(): Promise<void> {
  loadingProducts.value = true
  try {
    const res = await getKbProductPage({
      pageNo: 1,
      pageSize: 50,
      keyword: productKeyword.value || undefined,
    })
    productList.value = res.list
  }
  finally {
    loadingProducts.value = false
  }
}

function toggleDoc(id: string, checked: boolean): void {
  if (checked && !selectedDocIds.value.includes(id))
    selectedDocIds.value.push(id)
  else if (!checked)
    selectedDocIds.value = selectedDocIds.value.filter(item => item !== id)
}

function toggleProduct(id: string, checked: boolean): void {
  if (checked && !selectedProductIds.value.includes(id))
    selectedProductIds.value.push(id)
  else if (!checked)
    selectedProductIds.value = selectedProductIds.value.filter(item => item !== id)
}

function handleConfirm(): void {
  emit('confirm', {
    docIds: [...selectedDocIds.value],
    productIds: [...selectedProductIds.value],
  })
  emit('update:modelValue', false)
}
</script>

<style scoped>
.picker-search {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
</style>
