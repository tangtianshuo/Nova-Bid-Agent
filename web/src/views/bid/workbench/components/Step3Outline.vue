<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标工作台 Step 3（生成与编排标书目录）：左栏招标原文对照 + 右栏量化目录树（AI 生成 SSE、自动编序号、重设总页数、行内编辑与增删）
-->
<template>
  <div class="step3-layout">
    <el-card class="left-ref-card">
      <template #header>
        <div class="pane-header">
          <span class="pane-title">招标原文参考</span>
          <el-input
            v-model="searchKeyword"
            size="small"
            placeholder="检索原文关键词"
            clearable
            style="width: 180px"
          />
        </div>
      </template>

      <div class="ref-markdown-box">
        <template v-if="proposal.project.parsedTenderMarkdown">
          <template v-for="(seg, idx) in highlightedSegments" :key="idx">
            <mark v-if="seg.match" class="highlight-match">{{ seg.text }}</mark>
            <span v-else>{{ seg.text }}</span>
          </template>
        </template>
        <el-empty v-else description="暂无招标解析原文，可先在 Step 2 完成解析或直接人工编排目录" />
      </div>
    </el-card>

    <el-card v-loading="loading" class="right-outline-card">
      <template #header>
        <div class="outline-header">
          <div>
            <div class="pane-title">
              标书量化目录工作区
            </div>
            <div data-testid="outline-summary" class="outline-summary">
              共 <strong>{{ totalNodeCount }}</strong> 个章节 · 总页数：<strong>{{ totalPagesSummary }}</strong> 页（约 <strong>{{ totalWordsSummary }}</strong> 字）
            </div>
          </div>

          <div class="outline-toolbar">
            <el-button
              type="primary"
              size="small"
              :loading="generating"
              @click="handleGenerateOutline"
            >
              {{ treeNodes.length > 0 ? 'AI 重新生成目录' : 'AI 生成目录' }}
            </el-button>
            <el-button data-testid="auto-number-btn" size="small" @click="autoNumberAll">
              自动编序号
            </el-button>
            <el-button size="small" @click="openRescaleDialog">
              重设总页数
            </el-button>
            <el-button
              data-testid="add-root-chapter"
              size="small"
              type="success"
              plain
              @click="addRootChapter"
            >
              + 新增一级章
            </el-button>
          </div>
        </div>
      </template>

      <el-alert
        v-if="generating"
        type="warning"
        :closable="false"
        class="gen-banner"
      >
        <template #title>
          <div class="sse-row">
            <span>{{ genStageMessage }}</span>
            <el-progress :percentage="genProgress" :stroke-width="6" style="width: 180px" />
          </div>
        </template>
      </el-alert>

      <el-empty v-if="treeNodes.length === 0 && !generating" description="尚未生成目录，点击上方「AI 生成目录」或「+ 新增一级章」开始编排" />

      <div v-else class="outline-tree-list">
        <div
          v-for="(root, rootIdx) in treeNodes"
          :key="root.id"
          class="root-chapter-block"
        >
          <div class="chapter-row level-1">
            <el-tag size="small" type="primary" effect="plain" class="num-tag">
              {{ root.numbering }}
            </el-tag>
            <el-input v-model="root.title" size="small" placeholder="一级章标题" class="title-input" />
            <div class="budget-inputs">
              <el-input-number
                v-model="root.targetPages"
                :min="0.5"
                :max="2000"
                :step="1"
                :precision="1"
                size="small"
                style="width: 96px"
                @change="syncWords(root)"
              />
              <span class="unit-label">页 · 约 {{ root.targetWords }} 字</span>
            </div>
            <div class="row-actions">
              <el-button link type="primary" size="small" @click="addSubChapter(root)">
                + 子节
              </el-button>
              <el-button link type="danger" size="small" @click="removeRootChapter(rootIdx)">
                删除
              </el-button>
            </div>
          </div>

          <div v-if="root.children.length > 0" class="sub-chapter-list">
            <div
              v-for="(sub, subIdx) in root.children"
              :key="sub.id"
              class="chapter-row level-2"
            >
              <el-tag size="small" type="info" effect="plain" class="num-tag">
                {{ sub.numbering }}
              </el-tag>
              <el-input v-model="sub.title" size="small" placeholder="二级节标题" class="title-input" />
              <div class="budget-inputs">
                <el-input-number
                  v-model="sub.targetPages"
                  :min="0.5"
                  :max="1000"
                  :step="0.5"
                  :precision="1"
                  size="small"
                  style="width: 96px"
                  @change="syncWords(sub)"
                />
                <span class="unit-label">页 · 约 {{ sub.targetWords }} 字</span>
              </div>
              <div class="row-actions">
                <el-button link type="danger" size="small" @click="removeSubChapter(root, subIdx)">
                  删除
                </el-button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="step3-footer">
        <el-button @click="emit('prev-step')">
          上一步（返回 Step 2）
        </el-button>
        <div class="footer-right">
          <el-button :loading="saving" @click="handleSave(false)">
            保存目录
          </el-button>
          <el-button type="primary" :loading="saving" :disabled="treeNodes.length === 0" @click="handleSave(true)">
            保存并进入 Step 4（撰写正文）
          </el-button>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import {
  batchSaveBidChapters,
  generateBidOutlineTree,
  getBidChaptersTree,
  type BidChapterBatchItemInput,
  type BidChapterTreeNodeVO,
} from '@/api/bid/chapter'
import { updateBidProposal } from '@/api/bid/proposal'
import { BID_WORDS_PER_PAGE, type BidProposalDetailVO } from '@/api/bid/types'
import { connectSse } from '@/api/sse'

interface EditableChapterNode {
  id: string
  parentId: string | null
  numbering: string
  title: string
  targetPages: number
  targetWords: number
  scoringPointRefs: string[]
  children: EditableChapterNode[]
}

const props = defineProps<{
  proposal: BidProposalDetailVO
}>()

const emit = defineEmits<{
  'prev-step': []
  saved: []
  'next-step': []
}>()

const loading = ref(false)
const saving = ref(false)
const generating = ref(false)
const genProgress = ref(0)
const genStageMessage = ref('正在规划量化标书目录...')
const searchKeyword = ref('')
const treeNodes = ref<EditableChapterNode[]>([])
let sseController: AbortController | null = null
let localSeq = 1

const highlightedSegments = computed(() => {
  const text = props.proposal.project.parsedTenderMarkdown ?? ''
  const kw = searchKeyword.value.trim()
  if (!text || !kw)
    return [{ text, match: false }]
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(${escaped})`, 'gi')
  return text
    .split(regex)
    .filter(part => part.length > 0)
    .map(part => ({ text: part, match: part.toLowerCase() === kw.toLowerCase() }))
})

const totalNodeCount = computed(() =>
  treeNodes.value.reduce((acc, r) => acc + 1 + r.children.length, 0),
)

const totalPagesSummary = computed(() =>
  Number(treeNodes.value.reduce((acc, r) => acc + (Number(r.targetPages) || 0), 0).toFixed(1)),
)

const totalWordsSummary = computed(() =>
  treeNodes.value.reduce((acc, r) => acc + (Number(r.targetWords) || 0), 0),
)

function mapToEditable(nodes: BidChapterTreeNodeVO[]): EditableChapterNode[] {
  return nodes.map(n => ({
    id: n.id,
    parentId: n.parentId,
    numbering: n.numbering,
    title: n.title,
    targetPages: Number(n.targetPages),
    targetWords: Number(n.targetWords),
    scoringPointRefs: [...(n.scoringPointRefs ?? [])],
    children: mapToEditable(n.children ?? []),
  }))
}

async function loadTree(): Promise<void> {
  loading.value = true
  try {
    const res = await getBidChaptersTree(props.proposal.id)
    treeNodes.value = mapToEditable(res.chapters)
  }
  finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadTree()
})

onBeforeUnmount(() => {
  sseController?.abort()
})

function syncWords(node: EditableChapterNode): void {
  node.targetWords = Math.max(250, Math.round((Number(node.targetPages) || 1) * BID_WORDS_PER_PAGE))
}

function autoNumberAll(): void {
  treeNodes.value.forEach((root, rIdx) => {
    root.numbering = String(rIdx + 1)
    root.children.forEach((sub, sIdx) => {
      sub.numbering = `${root.numbering}.${sIdx + 1}`
    })
  })
}

function addRootChapter(): void {
  const id = `new-root-${Date.now()}-${localSeq++}`
  treeNodes.value.push({
    id,
    parentId: null,
    numbering: String(treeNodes.value.length + 1),
    title: '新增技术方案章节',
    targetPages: 10,
    targetWords: 10 * BID_WORDS_PER_PAGE,
    scoringPointRefs: [],
    children: [],
  })
}

function addSubChapter(root: EditableChapterNode): void {
  const id = `new-sub-${Date.now()}-${localSeq++}`
  root.children.push({
    id,
    parentId: root.id,
    numbering: `${root.numbering}.${root.children.length + 1}`,
    title: '新增子章节',
    targetPages: 5,
    targetWords: 5 * BID_WORDS_PER_PAGE,
    scoringPointRefs: [],
    children: [],
  })
}

function removeRootChapter(idx: number): void {
  treeNodes.value.splice(idx, 1)
  autoNumberAll()
}

function removeSubChapter(root: EditableChapterNode, idx: number): void {
  root.children.splice(idx, 1)
  autoNumberAll()
}

function rescalePages(targetTotal: number): void {
  if (treeNodes.value.length === 0 || targetTotal <= 0)
    return
  const currentSum = treeNodes.value.reduce((acc, r) => acc + Math.max(0.5, r.targetPages), 0) || 1
  const factor = targetTotal / currentSum
  for (const root of treeNodes.value) {
    root.targetPages = Number(Math.max(0.5, root.targetPages * factor).toFixed(1))
    syncWords(root)
    for (const sub of root.children) {
      sub.targetPages = Number(Math.max(0.5, sub.targetPages * factor).toFixed(1))
      syncWords(sub)
    }
  }
  const diff = Number((targetTotal - treeNodes.value.reduce((acc, r) => acc + r.targetPages, 0)).toFixed(1))
  treeNodes.value[0].targetPages = Number(Math.max(0.5, treeNodes.value[0].targetPages + diff).toFixed(1))
  syncWords(treeNodes.value[0])
}

async function openRescaleDialog(): Promise<void> {
  const res = await ElMessageBox.prompt('请输入新的全篇目标总页数（1~5000）', '按比例重设总页数', {
    confirmButtonText: '应用',
    cancelButtonText: '取消',
    inputValue: String(totalPagesSummary.value || props.proposal.targetPages),
  }).catch(() => null)
  const val = Number(res?.value)
  if (Number.isFinite(val) && val >= 1 && val <= 5000) {
    rescalePages(val)
    ElMessage.success(`已按比例缩放全篇目录至 ${val} 页`)
  }
}

async function handleGenerateOutline(): Promise<void> {
  generating.value = true
  genProgress.value = 10
  genStageMessage.value = '正在提交 AI 量化目录规划任务...'
  try {
    const { taskId } = await generateBidOutlineTree(props.proposal.id, {
      strategy: props.proposal.outlineStrategy,
      targetPages: props.proposal.targetPages,
    })
    sseController?.abort()
    sseController = new AbortController()
    void connectSse<{ progress?: number, stageMessage?: string, errorMessage?: string }>({
      path: `/infra/tasks/${taskId}/stream`,
      signal: sseController.signal,
      onMessage(eventType, data) {
        if (typeof data?.progress === 'number')
          genProgress.value = data.progress
        if (data?.stageMessage)
          genStageMessage.value = data.stageMessage
        if (eventType === 'completed') {
          generating.value = false
          ElMessage.success('量化目录树已生成')
          void loadTree()
          emit('saved')
        }
        else if (eventType === 'failed') {
          generating.value = false
          ElMessage.error(data?.errorMessage ?? '目录生成失败')
        }
      },
      onError() {
        generating.value = false
      },
    }).catch(() => {
      generating.value = false
    })
  }
  catch {
    generating.value = false
  }
}

async function handleSave(advanceToStep4: boolean): Promise<void> {
  saving.value = true
  try {
    autoNumberAll()
    const items: BidChapterBatchItemInput[] = []
    treeNodes.value.forEach((root, rIdx) => {
      items.push({
        id: root.id,
        parentId: null,
        title: root.title.trim() || `第${rIdx + 1}章`,
        sortOrder: rIdx + 1,
        targetPages: root.targetPages,
        targetWords: root.targetWords,
        scoringPointRefs: root.scoringPointRefs,
      })
      root.children.forEach((sub, sIdx) => {
        items.push({
          id: sub.id,
          parentId: root.id,
          title: sub.title.trim() || `第${rIdx + 1}.${sIdx + 1}节`,
          sortOrder: sIdx + 1,
          targetPages: sub.targetPages,
          targetWords: sub.targetWords,
          scoringPointRefs: sub.scoringPointRefs,
        })
      })
    })

    const saved = await batchSaveBidChapters(props.proposal.id, { items })
    treeNodes.value = mapToEditable(saved.chapters)
    if (advanceToStep4) {
      await updateBidProposal(props.proposal.id, { stage: 'step4_writing' })
      ElMessage.success('目录已保存，进入 Step 4 正文写作')
      emit('saved')
      emit('next-step')
      return
    }
    ElMessage.success('标书目录已保存')
    emit('saved')
  }
  finally {
    saving.value = false
  }
}

defineExpose({ treeNodes, rescalePages, autoNumberAll })
</script>

<style scoped>
.step3-layout {
  display: grid;
  grid-template-columns: minmax(260px, 32%) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}

.left-ref-card,
.right-outline-card {
  border-radius: var(--n1-radius);
  min-width: 0;
}

.pane-header,
.outline-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.pane-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.outline-summary {
  margin-top: 4px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--n1-text-3);
}

.outline-toolbar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.ref-markdown-box {
  height: 600px;
  overflow-y: auto;
  padding: 14px 16px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius-small);
  background: var(--n1-surface-subtle);
  color: var(--n1-text-1);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.highlight-match {
  padding: 0 3px;
  border-radius: 3px;
  background: var(--n1-color-accent-bg-light);
  color: var(--n1-color-accent);
  font-weight: 600;
}

.gen-banner {
  margin-bottom: 12px;
}

.sse-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.outline-tree-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 540px;
  overflow-y: auto;
  padding-right: 4px;
}

.root-chapter-block {
  border: 1px solid var(--n1-card-border);
  border-radius: var(--n1-radius);
  padding: 12px 14px;
  background: var(--n1-surface-subtle);
  transition: border-color 0.18s ease;
}

.root-chapter-block:hover {
  border-color: var(--n1-color-primary-border-subtle);
}

.chapter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.level-2 {
  margin-top: 8px;
  padding-left: 26px;
}

.num-tag {
  min-width: 44px;
  text-align: center;
  flex-shrink: 0;
}

.title-input {
  flex: 1;
  min-width: 160px;
}

.budget-inputs {
  display: flex;
  align-items: center;
  gap: 6px;
}

.unit-label {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--n1-text-3);
  white-space: nowrap;
}

.row-actions {
  display: flex;
  gap: 4px;
}

.step3-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--n1-divider);
}

.footer-right {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

@media (max-width: 1120px) {
  .step3-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .ref-markdown-box {
    height: 320px;
  }
}
</style>
