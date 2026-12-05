<!--
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库共用左侧目录树组件：支持按 kbType 加载、选中过滤与目录增删改
-->
<template>
  <el-card class="kb-tree-card" shadow="never">
    <template #header>
      <div class="kb-tree-header">
        <span class="kb-tree-title">目录分类</span>
        <el-button
          v-hasPermi="'kb:category:manage'"
          link
          type="primary"
          size="small"
          @click="openCreate(null)"
        >
          + 新建
        </el-button>
      </div>
    </template>

    <div
      class="kb-cat-all"
      role="button"
      tabindex="0"
      :class="{ 'is-active': !modelValue }"
      @click="selectCategory(undefined)"
      @keydown.enter.prevent="selectCategory(undefined)"
      @keydown.space.prevent="selectCategory(undefined)"
    >
      全部
    </div>

    <el-tree
      v-loading="loading"
      :data="treeData"
      node-key="id"
      :props="{ label: 'name', children: 'children' }"
      :highlight-current="Boolean(modelValue)"
      :current-node-key="modelValue"
      default-expand-all
      :expand-on-click-node="false"
      @node-click="handleNodeClick"
    >
      <template #default="{ data }">
        <div class="kb-tree-node">
          <span class="kb-tree-label">{{ data.name }}</span>
          <span v-hasPermi="'kb:category:manage'" class="kb-tree-actions" @click.stop>
            <el-button link type="primary" size="small" @click="openCreate(data.id)">+</el-button>
            <el-button link type="primary" size="small" @click="openEdit(data)">改</el-button>
            <el-button link type="danger" size="small" @click="handleDelete(data)">删</el-button>
          </span>
        </div>
      </template>
    </el-tree>

    <el-dialog v-model="dialogVisible" :title="editingId ? '重命名目录' : '新建目录'" width="400px">
      <el-form :model="form" label-width="72px">
        <el-form-item label="目录名称" required>
          <el-input v-model="form.name" placeholder="请输入目录名称" maxlength="100" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" :max="9999" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleSubmit">
          保存
        </el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref, watch } from 'vue'

import {
  createKbCategory,
  deleteKbCategory,
  getKbCategoryTree,
  updateKbCategory,
  type KbCategoryTreeNodeVO,
  type KbType,
} from '@/api/kb/category'

const props = defineProps<{
  kbType: KbType
  modelValue?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string | undefined]
  change: [value: string | undefined]
}>()

const loading = ref(false)
const saving = ref(false)
const treeData = ref<KbCategoryTreeNodeVO[]>([])
const dialogVisible = ref(false)
const editingId = ref<string | null>(null)
const form = reactive<{ parentId: string | null, name: string, sort: number }>({
  parentId: null,
  name: '',
  sort: 0,
})

async function fetchTree(): Promise<void> {
  loading.value = true
  try {
    treeData.value = await getKbCategoryTree(props.kbType)
  }
  finally {
    loading.value = false
  }
}

function selectCategory(id: string | undefined): void {
  emit('update:modelValue', id)
  emit('change', id)
}

function handleNodeClick(node: KbCategoryTreeNodeVO): void {
  selectCategory(node.id)
}

function openCreate(parentId: string | null): void {
  editingId.value = null
  form.parentId = parentId
  form.name = ''
  form.sort = 0
  dialogVisible.value = true
}

function openEdit(node: KbCategoryTreeNodeVO): void {
  editingId.value = node.id
  form.parentId = node.parentId
  form.name = node.name
  form.sort = node.sort
  dialogVisible.value = true
}

async function handleSubmit(): Promise<void> {
  if (!form.name.trim()) {
    ElMessage.warning('请输入目录名称')
    return
  }
  saving.value = true
  try {
    if (editingId.value) {
      await updateKbCategory({
        id: editingId.value,
        name: form.name.trim(),
        sort: form.sort,
      })
      ElMessage.success('目录已更新')
    }
    else {
      await createKbCategory({
        kbType: props.kbType,
        parentId: form.parentId,
        name: form.name.trim(),
        sort: form.sort,
      })
      ElMessage.success('目录已创建')
    }
    dialogVisible.value = false
    await fetchTree()
  }
  finally {
    saving.value = false
  }
}

async function handleDelete(node: KbCategoryTreeNodeVO): Promise<void> {
  await ElMessageBox.confirm(`确认删除目录「${node.name}」吗？`, '提示', { type: 'warning' })
  await deleteKbCategory(node.id)
  ElMessage.success('已删除')
  if (props.modelValue === node.id) {
    selectCategory(undefined)
  }
  await fetchTree()
}

watch(() => props.kbType, () => {
  void fetchTree()
})

onMounted(() => {
  void fetchTree()
})
</script>

<style scoped>
.kb-tree-card {
  width: 248px;
  flex-shrink: 0;
  border-radius: var(--n1-radius);
}

.kb-tree-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.kb-tree-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.kb-cat-all {
  position: relative;
  padding: 8px 12px;
  margin-bottom: 8px;
  border-radius: var(--n1-radius-small);
  cursor: pointer;
  font-size: 13px;
  color: var(--n1-text-2);
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.kb-cat-all:hover {
  background: var(--n1-fill-hover);
  color: var(--n1-text-1);
}

.kb-cat-all.is-active {
  background: var(--n1-color-primary-bg-light);
  color: var(--n1-color-primary);
  font-weight: 600;
}

.kb-tree-card :deep(.el-tree-node__content) {
  height: 34px;
  border-radius: var(--n1-radius-small);
  transition: background-color 0.16s ease;
}

.kb-tree-card :deep(.el-tree--highlight-current .el-tree-node.is-current > .el-tree-node__content) {
  background-color: var(--n1-color-primary-bg-light);
  color: var(--n1-color-primary);
  font-weight: 600;
}

.kb-tree-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-width: 0;
  padding-right: 4px;
  gap: 6px;
}

.kb-tree-label {
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kb-tree-actions {
  display: inline-flex;
  gap: 2px;
  flex-shrink: 0;
  opacity: 0.72;
  transition: opacity 0.16s ease;
}

.kb-tree-node:hover .kb-tree-actions,
.kb-tree-node:focus-within .kb-tree-actions {
  opacity: 1;
}

@media (max-width: 960px) {
  .kb-tree-card {
    width: 100%;
  }
}
</style>
