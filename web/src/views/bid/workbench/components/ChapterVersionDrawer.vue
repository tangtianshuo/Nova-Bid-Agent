<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 章节历史版本回溯抽屉：展示版本来源、字数、RAG 溯源与一键恢复历史版本
-->
<template>
  <el-drawer
    :model-value="modelValue"
    title="章节历史版本与 RAG 溯源"
    size="500px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-loading="loading" class="version-list">
      <el-empty v-if="!loading && versions.length === 0" description="暂无历史版本记录" />

      <div v-for="ver in versions" :key="ver.id" class="version-card">
        <div class="version-top">
          <div class="version-meta">
            <el-tag size="small" type="primary" effect="dark">
              v{{ ver.versionNo }}
            </el-tag>
            <el-tag size="small" type="info" effect="plain">
              {{ sourceLabel(ver.source) }}
            </el-tag>
            <span class="ver-words">{{ ver.wordCount }} 字</span>
          </div>
          <el-button
            size="small"
            type="primary"
            plain
            :loading="restoringId === ver.id"
            @click="handleRestore(ver)"
          >
            恢复此版本
          </el-button>
        </div>

        <div class="ver-time">
          {{ new Date(ver.createTime).toLocaleString() }}
        </div>

        <div v-if="ver.ragCitations.length > 0" class="ver-rag">
          <span class="rag-label">引用企业素材：</span>
          <el-tag
            v-for="cit in ver.ragCitations"
            :key="cit.chunkId"
            size="small"
            type="success"
            effect="plain"
          >
            {{ cit.title }}
          </el-tag>
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { ref, watch } from 'vue'

import {
  listBidChapterVersions,
  restoreBidChapterVersion,
  type BidChapterVersionSource,
  type BidChapterVersionVO,
} from '@/api/bid/chapter'

const props = defineProps<{
  modelValue: boolean
  chapterId: string
}>()

const emit = defineEmits<{
  'update:modelValue': [visible: boolean]
  restored: []
}>()

const loading = ref(false)
const restoringId = ref('')
const versions = ref<BidChapterVersionVO[]>([])

watch(
  () => [props.modelValue, props.chapterId] as const,
  ([visible, cid]) => {
    if (visible && cid)
      void loadVersions(cid)
  },
)

async function loadVersions(chapterId: string): Promise<void> {
  loading.value = true
  try {
    versions.value = await listBidChapterVersions(chapterId)
  }
  finally {
    loading.value = false
  }
}

async function handleRestore(ver: BidChapterVersionVO): Promise<void> {
  restoringId.value = ver.id
  try {
    await restoreBidChapterVersion(props.chapterId, ver.id)
    ElMessage.success(`已恢复至 v${ver.versionNo} 历史版本`)
    emit('restored')
    emit('update:modelValue', false)
  }
  finally {
    restoringId.value = ''
  }
}

function sourceLabel(source: BidChapterVersionSource): string {
  if (source === 'ai_generate')
    return 'AI 生成'
  if (source === 'ai_rewrite')
    return 'AI 重写'
  if (source === 'restore')
    return '版本回溯'
  return '手工保存'
}
</script>

<style scoped>
.version-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.version-card {
  padding: 12px 14px;
  border: 1px solid var(--n1-card-border);
  border-radius: var(--n1-radius);
  background: var(--n1-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.18s ease;
}

.version-card:hover {
  border-color: var(--n1-color-primary-border-subtle);
}

.version-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.version-meta {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ver-words,
.ver-time {
  font-size: 12px;
  color: var(--n1-text-3);
}

.ver-rag {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.rag-label {
  font-size: 12px;
  color: var(--n1-text-2);
}
</style>
