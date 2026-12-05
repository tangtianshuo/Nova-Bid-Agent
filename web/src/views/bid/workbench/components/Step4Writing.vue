<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标工作台 Step 4（三栏正文写作台）：左大纲树 + 中 Tiptap 富文本流式编辑与划词微调 + 右评分点/企业素材/图库辅助
-->
<template>
  <div class="step4-layout">
    <el-card v-loading="loadingTree" class="left-outline-pane">
      <template #header>
        <div class="left-header">
          <span class="pane-title">章节大纲</span>
          <el-button
            type="primary"
            size="small"
            :loading="generatingAll"
            @click="handleGenerateAll"
          >
            一键生成全篇
          </el-button>
        </div>
      </template>

      <div class="chapter-nav-list">
        <div
          v-for="item in flatChapters"
          :key="item.id"
          data-testid="chapter-nav-item"
          role="button"
          tabindex="0"
          class="chapter-nav-item"
          :class="{ active: item.id === activeChapterId, 'is-sub': item.level > 1 }"
          @click="selectChapter(item.id)"
          @keydown.enter.prevent="selectChapter(item.id)"
          @keydown.space.prevent="selectChapter(item.id)"
        >
          <span class="status-dot" :class="`dot-${item.status}`" />
          <span class="nav-title">{{ item.numbering }} {{ item.title }}</span>
          <span class="nav-words">{{ item.actualWords }}字</span>
        </div>
      </div>

      <div class="left-footer">
        <el-button size="small" plain style="width: 100%" @click="appendixDialogVisible = true">
          + 生成工程附表
        </el-button>
      </div>
    </el-card>

    <el-card v-loading="loadingChapter" class="center-editor-pane">
      <template #header>
        <div class="editor-header">
          <div data-testid="active-chapter-title" class="chapter-heading">
            {{ activeChapter ? `${activeChapter.numbering} ${activeChapter.title}` : '请从左侧选择章节' }}
          </div>
          <div v-if="activeChapter" class="editor-actions">
            <el-button
              data-testid="generate-chapter-btn"
              type="primary"
              size="small"
              :loading="streamingChapter"
              @click="handleGenerateChapter"
            >
              {{ activeChapter.actualWords > 0 ? 'AI 重新生成' : 'AI 生成本节' }}
            </el-button>
            <el-button
              data-testid="save-chapter-btn"
              type="success"
              size="small"
              :loading="savingChapter"
              @click="handleSaveChapter"
            >
              保存章节
            </el-button>
            <el-button size="small" @click="versionDrawerVisible = true">
              历史版本 (v{{ activeChapter.currentVersion }})
            </el-button>
            <el-button size="small" @click="handleExportDocx">
              导出单章
            </el-button>
          </div>
        </div>
      </template>

      <el-alert
        v-if="streamingChapter || generatingAll"
        type="warning"
        :closable="false"
        class="stream-banner"
      >
        <template #title>
          <div class="sse-row">
            <span>{{ streamStageMessage }}</span>
            <el-progress :percentage="streamProgress" :stroke-width="6" style="width: 180px" />
          </div>
        </template>
      </el-alert>

      <div v-if="streamingChapter && streamPreviewText" class="stream-live-box">
        <div class="stream-live-label">
          AI 实时流式输出预览：
        </div>
        <pre class="stream-live-pre">{{ streamPreviewText }}</pre>
      </div>

      <TiptapEditor
        v-if="activeChapter"
        ref="editorRef"
        v-model="editorHtml"
        :inline-loading="inlineLoading"
        @inline-edit="handleInlineEdit"
      />
      <el-empty v-else description="请先在 Step 3 生成或新增标书目录" />

      <div class="disclaimer-bar">
        <span>内容由 AI 辅助生成，请结合招标要求人工复核甄别。</span>
        <div class="disclaimer-actions">
          <el-button size="small" @click="emit('prev-step')">
            返回 Step 3 调整目录
          </el-button>
          <el-button size="small" type="warning" plain @click="auditDrawerVisible = true">
            暗标合规体检
          </el-button>
          <el-button size="small" type="primary" @click="exportDrawerVisible = true">
            整份导出
          </el-button>
        </div>
      </div>
    </el-card>

    <RightAssistPanel
      :active-chapter-id="activeChapterId"
      :scoring-criteria="proposal.project.scoringCriteria"
      :scoring-point-refs="activeChapter?.scoringPointRefs ?? []"
      :citations="activeChapter?.latestRagCitations ?? []"
      :linked-kb-doc-ids="proposal.linkedKbDocIds"
      :linked-kb-product-ids="proposal.linkedKbProductIds"
      @insert-text="handleInsertText"
      @insert-image="handleInsertImage"
    />

    <ChapterVersionDrawer
      v-model="versionDrawerVisible"
      :chapter-id="activeChapterId"
      @restored="handleVersionRestored"
    />

    <AppendixGeneratorDialog
      v-model="appendixDialogVisible"
      :proposal-id="proposal.id"
      :active-chapter-id="activeChapterId"
      @inserted="handleVersionRestored"
    />

    <ExportProposalDrawer
      v-model="exportDrawerVisible"
      :proposal="proposal"
    />

    <DarkBidAuditDrawer
      v-model="auditDrawerVisible"
      :proposal-id="proposal.id"
      @locate-chapter="selectChapter"
      @fixed="handleVersionRestored"
    />
  </div>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import {
  exportBidChapterDocx,
  generateAllBidChapters,
  generateBidChapter,
  getBidChapter,
  getBidChaptersTree,
  inlineEditBidChapter,
  saveBidChapter,
  type BidChapterDetailVO,
  type BidChapterTreeNodeVO,
  type BidInlineEditAction,
} from '@/api/bid/chapter'
import type { BidProposalDetailVO } from '@/api/bid/types'
import { connectSse } from '@/api/sse'

import AppendixGeneratorDialog from './AppendixGeneratorDialog.vue'
import ChapterVersionDrawer from './ChapterVersionDrawer.vue'
import DarkBidAuditDrawer from './DarkBidAuditDrawer.vue'
import ExportProposalDrawer from './ExportProposalDrawer.vue'
import RightAssistPanel from './RightAssistPanel.vue'
import TiptapEditor from './TiptapEditor.vue'

const props = defineProps<{
  proposal: BidProposalDetailVO
}>()

const emit = defineEmits<{
  'prev-step': []
  saved: []
}>()

const loadingTree = ref(false)
const loadingChapter = ref(false)
const savingChapter = ref(false)
const streamingChapter = ref(false)
const generatingAll = ref(false)
const inlineLoading = ref(false)

const treeChapters = ref<BidChapterTreeNodeVO[]>([])
const activeChapterId = ref('')
const activeChapter = ref<BidChapterDetailVO | null>(null)
const editorHtml = ref('')
const editorRef = ref<InstanceType<typeof TiptapEditor> | null>(null)

const streamProgress = ref(0)
const streamStageMessage = ref('')
const streamPreviewText = ref('')
const versionDrawerVisible = ref(false)
const appendixDialogVisible = ref(false)
const exportDrawerVisible = ref(false)
const auditDrawerVisible = ref(false)
let sseController: AbortController | null = null

const flatChapters = computed(() => {
  const result: BidChapterTreeNodeVO[] = []
  const walk = (list: BidChapterTreeNodeVO[]): void => {
    for (const item of list) {
      result.push(item)
      if (item.children?.length)
        walk(item.children)
    }
  }
  walk(treeChapters.value)
  return result
})

async function loadTree(selectFirst = false): Promise<void> {
  loadingTree.value = true
  try {
    const res = await getBidChaptersTree(props.proposal.id)
    treeChapters.value = res.chapters
    if (selectFirst && flatChapters.value.length > 0 && !activeChapterId.value) {
      await selectChapter(flatChapters.value[0].id)
    }
  }
  finally {
    loadingTree.value = false
  }
}

async function selectChapter(chapterId: string): Promise<void> {
  // 切换章节时主动中止前序 SSE 流，防止旧章节分片串台写入新章节
  if (sseController && !generatingAll.value) {
    sseController.abort()
    sseController = null
    streamingChapter.value = false
    streamPreviewText.value = ''
  }

  activeChapterId.value = chapterId
  loadingChapter.value = true
  try {
    const detail = await getBidChapter(chapterId)
    if (activeChapterId.value !== chapterId)
      return
    activeChapter.value = detail
    editorHtml.value = detail.contentHtml ?? '<p></p>'
  }
  finally {
    loadingChapter.value = false
  }
}

onMounted(() => {
  void loadTree(true)
})

onBeforeUnmount(() => {
  sseController?.abort()
})

async function handleSaveChapter(): Promise<void> {
  if (!activeChapter.value)
    return
  savingChapter.value = true
  try {
    const saved = await saveBidChapter(activeChapter.value.id, {
      contentHtml: editorHtml.value,
      contentJson: editorRef.value?.getJson() ?? null,
    })
    activeChapter.value = saved
    ElMessage.success(`章节已保存（v${saved.currentVersion}）`)
    await loadTree(false)
    emit('saved')
  }
  finally {
    savingChapter.value = false
  }
}

async function handleGenerateChapter(): Promise<void> {
  if (!activeChapter.value)
    return
  const targetChapterId = activeChapter.value.id
  streamingChapter.value = true
  streamProgress.value = 10
  streamStageMessage.value = '正在提交单章 AI 流式撰写任务...'
  streamPreviewText.value = ''

  try {
    const { taskId } = await generateBidChapter(targetChapterId, { rewrite: true })
    sseController?.abort()
    sseController = new AbortController()
    void connectSse<{ progress?: number, stageMessage?: string, chunk?: string, errorMessage?: string }>({
      path: `/infra/tasks/${taskId}/stream`,
      signal: sseController.signal,
      onMessage(eventType, data) {
        if (activeChapterId.value !== targetChapterId)
          return
        if (typeof data?.progress === 'number')
          streamProgress.value = data.progress
        if (data?.stageMessage)
          streamStageMessage.value = data.stageMessage
        if (data?.chunk)
          streamPreviewText.value += data.chunk
        if (eventType === 'completed') {
          streamingChapter.value = false
          streamPreviewText.value = ''
          ElMessage.success('本节正文生成完成')
          void selectChapter(targetChapterId)
          void loadTree(false)
          emit('saved')
        }
        else if (eventType === 'failed') {
          streamingChapter.value = false
          ElMessage.error(data?.errorMessage ?? '本节生成失败')
          void loadTree(false)
        }
      },
      onError() {
        streamingChapter.value = false
      },
    }).catch(() => {
      streamingChapter.value = false
    })
  }
  catch {
    streamingChapter.value = false
  }
}

async function handleGenerateAll(): Promise<void> {
  generatingAll.value = true
  streamProgress.value = 5
  streamStageMessage.value = '正在启动全篇一键分章生成...'
  try {
    const { taskId, chapterCount } = await generateAllBidChapters(props.proposal.id, true)
    ElMessage.success(`已启动全篇一键生成（共 ${chapterCount} 节，逐章落库与分步核销积分）`)
    sseController?.abort()
    sseController = new AbortController()
    void connectSse<{ progress?: number, stageMessage?: string, errorMessage?: string }>({
      path: `/infra/tasks/${taskId}/stream`,
      signal: sseController.signal,
      onMessage(eventType, data) {
        if (typeof data?.progress === 'number')
          streamProgress.value = data.progress
        if (data?.stageMessage)
          streamStageMessage.value = data.stageMessage
        if (eventType === 'completed') {
          generatingAll.value = false
          ElMessage.success('全篇正文生成完毕')
          void loadTree(false)
          if (activeChapterId.value)
            void selectChapter(activeChapterId.value)
          emit('saved')
        }
        else if (eventType === 'failed') {
          generatingAll.value = false
          ElMessage.error(data?.errorMessage ?? '全篇生成中途中断，已完成章节已保留且余量积分已自动退还')
          void loadTree(false)
        }
      },
      onError() {
        generatingAll.value = false
      },
    }).catch(() => {
      generatingAll.value = false
    })
  }
  catch {
    generatingAll.value = false
  }
}

async function handleInlineEdit(payload: { action: BidInlineEditAction, selectedText: string }): Promise<void> {
  if (!activeChapter.value)
    return
  inlineLoading.value = true
  try {
    const res = await inlineEditBidChapter(activeChapter.value.id, payload)
    editorRef.value?.replaceSelection(res.resultText)
    ElMessage.success('划词 AI 微调已替换至正文')
  }
  finally {
    inlineLoading.value = false
  }
}

function handleInsertText(text: string): void {
  editorRef.value?.insertHtml(`<p>${text}</p>`)
  ElMessage.success('已插入企业素材至光标位置')
}

function handleInsertImage(payload: { url: string, alt: string }): void {
  editorRef.value?.insertImage(payload.url, payload.alt)
  ElMessage.success('已插入企业图库图片')
}

async function handleVersionRestored(): Promise<void> {
  if (activeChapterId.value)
    await selectChapter(activeChapterId.value)
  await loadTree(false)
  emit('saved')
}

async function handleExportDocx(): Promise<void> {
  if (!activeChapter.value)
    return
  const blob = await exportBidChapterDocx(activeChapter.value.id)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${activeChapter.value.numbering || 'chapter'}-${activeChapter.value.title}.docx`
  link.click()
  URL.revokeObjectURL(url)
  ElMessage.success('单章 Word 已导出')
}
</script>

<style scoped>
.step4-layout {
  display: grid;
  grid-template-columns: 230px minmax(0, 1fr) 270px;
  gap: 12px;
  align-items: start;
}

.step4-layout > * {
  min-width: 0;
}

@media (max-width: 1360px) {
  .step4-layout {
    grid-template-columns: 205px minmax(0, 1fr) 245px;
    gap: 10px;
  }
}

@media (max-width: 1080px) {
  .step4-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

.left-outline-pane,
.center-editor-pane {
  border-radius: var(--n1-radius);
  min-width: 0;
}

.left-header,
.editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.pane-title,
.chapter-heading {
  font-size: 15px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.editor-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.chapter-nav-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: calc(100vh - 380px);
  min-height: 220px;
  overflow-y: auto;
}

.chapter-nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--n1-radius-small);
  cursor: pointer;
  font-size: 13px;
  color: var(--n1-text-1);
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.chapter-nav-item:hover {
  background: var(--n1-fill-hover);
}

.chapter-nav-item.active {
  background: var(--n1-color-primary-bg-light);
  color: var(--n1-color-primary);
  font-weight: 600;
}

.chapter-nav-item.active::before {
  content: "";
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--n1-color-primary);
}

.chapter-nav-item.is-sub {
  padding-left: 22px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.dot-pending {
  background: var(--n1-text-3);
}

.dot-generating {
  background: var(--n1-color-primary);
}

.dot-generated,
.dot-edited {
  background: var(--n1-color-success);
}

.nav-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-words {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--n1-text-3);
}

.left-footer {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--n1-divider);
}

.stream-banner {
  margin-bottom: 10px;
}

.sse-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.stream-live-box {
  margin-bottom: 10px;
  padding: 12px 14px;
  border: 1px dashed var(--n1-color-primary);
  border-radius: var(--n1-radius-small);
  background: var(--n1-color-primary-bg-light);
}

.stream-live-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--n1-color-primary);
  margin-bottom: 6px;
}

.stream-live-pre {
  margin: 0;
  max-height: 160px;
  overflow-y: auto;
  white-space: pre-wrap;
  font-size: 12px;
  line-height: 1.6;
  color: var(--n1-text-1);
}

.disclaimer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--n1-divider);
  font-size: 12px;
  color: var(--n1-text-3);
}

.disclaimer-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
