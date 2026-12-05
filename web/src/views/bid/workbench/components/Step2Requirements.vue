<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标工作台 Step 2（确认招标要求）：左栏 PDF/Markdown 原文对照检索高亮 + 右栏 SSE 进度、招标要求/组成目录/评分标准表格校对与 4 选 1 目录策略
-->
<template>
  <div class="step2-layout">
    <el-card class="left-preview-card">
      <template #header>
        <div class="pane-header">
          <span class="pane-title">招标原文对照</span>
          <el-radio-group v-model="previewMode" size="small">
            <el-radio-button value="markdown">
              解析文本
            </el-radio-button>
            <el-radio-button value="pdf" :disabled="!activeFileIsPdf">
              PDF 原文
            </el-radio-button>
          </el-radio-group>
        </div>
      </template>

      <div class="preview-toolbar">
        <el-select
          v-if="previewFiles.length > 0"
          v-model="activeFileId"
          size="small"
          placeholder="选择已上传文件"
          style="width: 190px"
          @change="handleSelectFile"
        >
          <el-option
            v-for="f in previewFiles"
            :key="f.fileId"
            :label="`[${slotLabel(f.slot)}] ${f.originalName}`"
            :value="f.fileId"
          />
        </el-select>

        <el-input
          v-if="previewMode === 'markdown'"
          v-model="searchKeyword"
          data-testid="preview-search-input"
          size="small"
          placeholder="检索原文关键词（高亮）"
          clearable
          style="flex: 1"
        />

        <el-tag
          v-if="previewMode === 'markdown' && searchKeyword.trim()"
          data-testid="preview-match-count"
          size="small"
          type="warning"
        >
          命中 {{ matchCount }} 处
        </el-tag>
      </div>

      <div v-if="previewMode === 'pdf' && activeFile && activeFileIsPdf" class="pdf-iframe-wrap">
        <iframe :src="activeFile.downloadUrl" class="pdf-iframe" title="招标文件 PDF 预览" />
      </div>

      <div v-else data-testid="markdown-preview" class="markdown-preview-box">
        <template v-if="rawPreviewText">
          <template v-for="(seg, idx) in highlightedSegments" :key="idx">
            <mark v-if="seg.match" class="highlight-match">{{ seg.text }}</mark>
            <span v-else>{{ seg.text }}</span>
          </template>
        </template>
        <el-empty v-else description="暂无已解析的招标原文，请先在 Step 1 上传文件并触发 AI 解析" />
      </div>
    </el-card>

    <el-card class="right-editor-card">
      <template #header>
        <div class="pane-header">
          <span class="pane-title">投标关键信息与评分标准校对</span>
          <el-button
            type="primary"
            plain
            size="small"
            :loading="reparsing || parseStatus === 'parsing'"
            @click="handleReparse"
          >
            {{ parseStatus === 'parsing' ? 'AI 解析中...' : '重新 AI 解析' }}
          </el-button>
        </div>
      </template>

      <el-alert
        v-if="parseStatus === 'parsing'"
        type="warning"
        :closable="false"
        class="parse-banner"
      >
        <template #title>
          <div class="sse-progress-row">
            <span>{{ parseStageMessage }}</span>
            <el-progress :percentage="parseProgress" :stroke-width="6" style="width: 180px" />
          </div>
        </template>
      </el-alert>

      <el-alert
        v-else-if="parseStatus === 'failed'"
        type="error"
        :closable="false"
        :title="`最近一次解析失败：${proposal.project.parseErrorMessage ?? '未知错误'}`"
        class="parse-banner"
      />

      <el-form :model="form" label-position="top" class="req-form">
        <el-row :gutter="12">
          <el-col :span="14">
            <el-form-item label="招标项目名称">
              <el-input v-model="form.title" />
            </el-form-item>
          </el-col>
          <el-col :span="10">
            <el-form-item label="开标时间">
              <el-date-picker
                v-model="form.bidOpeningAt"
                type="datetime"
                value-format="YYYY-MM-DDTHH:mm:ss.SSSZ"
                placeholder="可选"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="招标要求（暗标/废标项与关键响应要求）">
          <el-input
            v-model="form.tenderRequirements"
            type="textarea"
            :rows="4"
            placeholder="AI 解析后将自动填入，可人工补充与修正"
          />
        </el-form-item>

        <el-form-item label="投标文件组成目录">
          <el-input
            v-model="form.bidComposition"
            type="textarea"
            :rows="4"
            placeholder="招标文件规定的技术标组成结构"
          />
        </el-form-item>

        <div class="scoring-section">
          <div class="scoring-header">
            <span class="section-label">技术评分标准（可增删改）</span>
            <div class="scoring-actions">
              <el-tag data-testid="scoring-total" type="success" effect="plain">
                当前总分：{{ totalScore }} 分
              </el-tag>
              <el-button
                data-testid="add-scoring-row"
                size="small"
                type="primary"
                plain
                @click="addCriterion"
              >
                + 新增评分项
              </el-button>
            </div>
          </div>

          <el-table :data="form.scoringCriteria" size="small" border>
            <el-table-column label="类别" width="120">
              <template #default="{ row }">
                <el-input v-model="row.category" size="small" placeholder="类别" />
              </template>
            </el-table-column>
            <el-table-column label="评分点" min-width="150">
              <template #default="{ row }">
                <el-input v-model="row.item" size="small" placeholder="评分点名称" />
              </template>
            </el-table-column>
            <el-table-column label="分值" width="95">
              <template #default="{ row }">
                <el-input-number
                  v-model="row.maxScore"
                  :min="0"
                  :max="100"
                  size="small"
                  controls-position="right"
                  style="width: 100%"
                />
              </template>
            </el-table-column>
            <el-table-column label="评分细则" min-width="180">
              <template #default="{ row }">
                <el-input v-model="row.detail" size="small" placeholder="评分细则说明" />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="66" align="center">
              <template #default="{ $index }">
                <el-button link type="danger" size="small" @click="removeCriterion($index)">
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <el-row :gutter="12" class="summary-row">
          <el-col :span="12">
            <el-form-item label="清单解析摘要">
              <el-input v-model="form.boqSummary" type="textarea" :rows="3" placeholder="工程量清单核心摘要" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="图纸解析摘要">
              <el-input v-model="form.drawingSummary" type="textarea" :rows="3" placeholder="施工图纸核心摘要" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="目录生成策略（4 选 1）">
          <el-radio-group v-model="form.outlineStrategy" class="strategy-group">
            <el-radio
              v-for="item in STRATEGY_OPTIONS"
              :key="item.value"
              :value="item.value"
              border
            >
              {{ item.label }}
            </el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>

      <div class="step2-footer">
        <el-button @click="emit('prev-step')">
          上一步（返回 Step 1）
        </el-button>
        <div class="footer-right">
          <el-button data-testid="save-step2-btn" :loading="saving" @click="handleSave(false)">
            保存校对结果
          </el-button>
          <el-button type="primary" :loading="saving" @click="handleSave(true)">
            保存并进入 Step 3（生成目录）
          </el-button>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

import {
  getBidTenderPreview,
  parseBidTender,
  updateBidRequirements,
} from '@/api/bid/project'
import { updateBidProposal } from '@/api/bid/proposal'
import type {
  BidOutlineStrategy,
  BidParseStatus,
  BidProposalDetailVO,
  BidScoringCriterion,
  BidTenderPreviewFileVO,
} from '@/api/bid/types'
import { connectSse } from '@/api/sse'

const STRATEGY_OPTIONS: { value: BidOutlineStrategy, label: string }[] = [
  { value: 'merged', label: '融合投标文件组成目录 / 评分标准（推荐）' },
  { value: 'scoring_only', label: '仅按评分标准生成' },
  { value: 'composition_only', label: '仅按投标文件组成目录生成' },
  { value: 'custom', label: '自定义目录' },
]

const props = defineProps<{
  proposal: BidProposalDetailVO
}>()

const emit = defineEmits<{
  'prev-step': []
  saved: []
  'next-step': []
}>()

const saving = ref(false)
const reparsing = ref(false)
const previewFiles = ref<BidTenderPreviewFileVO[]>([])
const activeFileId = ref('')
const previewMode = ref<'markdown' | 'pdf'>('markdown')
const previewMarkdown = ref('')
const searchKeyword = ref('')

const parseStatus = ref<BidParseStatus>('none')
const parseProgress = ref(0)
const parseStageMessage = ref('正在解析招标文件...')
let sseController: AbortController | null = null

const form = reactive({
  title: '',
  bidOpeningAt: null as string | null,
  tenderRequirements: '',
  bidComposition: '',
  scoringCriteria: [] as BidScoringCriterion[],
  boqSummary: '',
  drawingSummary: '',
  outlineStrategy: 'merged' as BidOutlineStrategy,
})

const activeFile = computed(() =>
  previewFiles.value.find(f => f.fileId === activeFileId.value) ?? null,
)

const activeFileIsPdf = computed(() => {
  const f = activeFile.value
  if (!f)
    return false
  return f.mimeType === 'application/pdf' || f.originalName.toLowerCase().endsWith('.pdf')
})

const rawPreviewText = computed(() =>
  previewMarkdown.value || props.proposal.project.parsedTenderMarkdown || '',
)

const highlightedSegments = computed(() => {
  const text = rawPreviewText.value
  const kw = searchKeyword.value.trim()
  if (!text || !kw)
    return [{ text, match: false }]

  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(${escaped})`, 'gi')
  return text
    .split(regex)
    .filter(part => part.length > 0)
    .map(part => ({
      text: part,
      match: part.toLowerCase() === kw.toLowerCase(),
    }))
})

const matchCount = computed(() =>
  highlightedSegments.value.filter(s => s.match).length,
)

const totalScore = computed(() =>
  form.scoringCriteria.reduce((acc, item) => acc + (Number(item.maxScore) || 0), 0),
)

function hydrate(detail: BidProposalDetailVO): void {
  form.title = detail.project.title
  form.bidOpeningAt = detail.project.bidOpeningAt
    ? new Date(detail.project.bidOpeningAt).toISOString()
    : null
  form.tenderRequirements = detail.project.tenderRequirements ?? ''
  form.bidComposition = detail.project.bidComposition ?? ''
  form.scoringCriteria = (detail.project.scoringCriteria ?? []).map(c => ({ ...c }))
  form.boqSummary = detail.project.boqSummary ?? ''
  form.drawingSummary = detail.project.drawingSummary ?? ''
  form.outlineStrategy = detail.outlineStrategy ?? 'merged'
  parseStatus.value = detail.project.parseStatus ?? 'none'
  previewMarkdown.value = detail.project.parsedTenderMarkdown ?? ''

  if (detail.project.parseStatus === 'parsing' && detail.project.parseTaskId) {
    subscribeParseTask(detail.project.parseTaskId)
  }
}

watch(() => props.proposal, hydrate, { immediate: true })

async function loadPreview(): Promise<void> {
  try {
    const res = await getBidTenderPreview(props.proposal.project.id)
    previewFiles.value = res.files
    if (res.parsedTenderMarkdown)
      previewMarkdown.value = res.parsedTenderMarkdown
    if (res.files.length > 0 && !activeFileId.value) {
      activeFileId.value = res.files[0].fileId
      handleSelectFile()
    }
  }
  catch {
    // 预览接口异常时优雅保留已有 Markdown 原文
  }
}

onMounted(() => {
  void loadPreview()
})

onBeforeUnmount(() => {
  sseController?.abort()
})

function handleSelectFile(): void {
  previewMode.value = activeFileIsPdf.value ? 'pdf' : 'markdown'
}

function subscribeParseTask(taskId: string): void {
  sseController?.abort()
  sseController = new AbortController()
  parseProgress.value = 10
  parseStageMessage.value = '正在连接解析任务进度流...'

  void connectSse<{ progress?: number, stageMessage?: string, errorMessage?: string }>({
    path: `/infra/tasks/${taskId}/stream`,
    signal: sseController.signal,
    onMessage(eventType, data) {
      if (typeof data?.progress === 'number')
        parseProgress.value = data.progress
      if (data?.stageMessage)
        parseStageMessage.value = data.stageMessage
      if (eventType === 'completed') {
        parseStatus.value = 'ready'
        parseProgress.value = 100
        ElMessage.success('招标文件 AI 解析完成，已自动填充评分标准与要求')
        emit('saved')
        void loadPreview()
      }
      else if (eventType === 'failed') {
        parseStatus.value = 'failed'
        ElMessage.error(data?.errorMessage ?? '招标文件解析失败')
        emit('saved')
      }
    },
    onError() {
      // 忽略网络中断，由用户按需刷新或重解析
    },
  }).catch(() => undefined)
}

async function handleReparse(): Promise<void> {
  reparsing.value = true
  try {
    const res = await parseBidTender(props.proposal.project.id, {
      proposalId: props.proposal.id,
      extractDarkBidStyle: true,
    })
    parseStatus.value = res.parseStatus
    ElMessage.success('已重新发起招标文件解析')
    subscribeParseTask(res.taskId)
  }
  finally {
    reparsing.value = false
  }
}

function addCriterion(): void {
  form.scoringCriteria.push({
    id: `sc-${Date.now()}-${form.scoringCriteria.length + 1}`,
    category: '技术评分',
    item: '',
    maxScore: 10,
    detail: '',
  })
}

function removeCriterion(index: number): void {
  form.scoringCriteria.splice(index, 1)
}

async function handleSave(advanceToStep3: boolean): Promise<void> {
  saving.value = true
  try {
    await updateBidRequirements(props.proposal.project.id, {
      title: form.title.trim() || props.proposal.project.title,
      bidOpeningAt: form.bidOpeningAt,
      tenderRequirements: form.tenderRequirements,
      bidComposition: form.bidComposition,
      scoringCriteria: form.scoringCriteria
        .filter(item => item.item.trim().length > 0)
        .map((item, idx) => ({
          id: item.id || `sc-${idx + 1}`,
          category: item.category.trim() || '技术评分',
          item: item.item.trim(),
          maxScore: Number(item.maxScore) || 0,
          detail: item.detail.trim(),
        })),
      boqSummary: form.boqSummary,
      drawingSummary: form.drawingSummary,
    })

    await updateBidProposal(props.proposal.id, {
      outlineStrategy: form.outlineStrategy,
      ...(advanceToStep3 ? { stage: 'step3_outline' as const } : {}),
    })

    ElMessage.success(advanceToStep3 ? '校对已保存，进入 Step 3' : '校对结果已保存')
    emit('saved')
    if (advanceToStep3)
      emit('next-step')
  }
  finally {
    saving.value = false
  }
}

function slotLabel(slot: 'tender' | 'boq' | 'drawing'): string {
  if (slot === 'boq')
    return '清单'
  if (slot === 'drawing')
    return '图纸'
  return '招标'
}

defineExpose({ form, removeCriterion })
</script>

<style scoped>
.step2-layout {
  display: grid;
  grid-template-columns: minmax(280px, 40%) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}

.left-preview-card,
.right-editor-card {
  border-radius: var(--n1-radius);
  min-width: 0;
}

.pane-header {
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

.preview-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.pdf-iframe-wrap {
  height: 640px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius-small);
  overflow: hidden;
}

.pdf-iframe {
  width: 100%;
  height: 100%;
  border: 0;
}

.markdown-preview-box {
  height: 640px;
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

.parse-banner {
  margin-bottom: 12px;
}

.sse-progress-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.scoring-section {
  margin-bottom: 14px;
}

.scoring-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.section-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.scoring-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.summary-row {
  margin-top: 8px;
}

.strategy-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.step2-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 12px;
  border-top: 1px solid var(--n1-border);
}

.footer-right {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

@media (max-width: 1120px) {
  .step2-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .pdf-iframe-wrap,
  .markdown-preview-box {
    height: 360px;
  }
}
</style>
