<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: Step 4 整份暗标导出抽屉：发起导出申请、展示审批状态与 SSE 编译进度、精确物理页数回显及 DOCX/PDF 双格式下载
-->
<template>
  <el-drawer
    :model-value="modelValue"
    title="整份暗标导出与审批记录"
    size="520px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="export-drawer">
      <el-alert type="info" :closable="false" show-icon>
        <template #title>
          当前方案累计字数：<strong>{{ proposal.totalWords }}</strong> 字（目标 {{ proposal.targetPages }} 页）。
          可在「租户配置」中设置 <code>bid.export.approval_required</code> 与 <code>bid.export.free_word_threshold</code> 控制审批门槛；审批后修改正文将使旧审批自动失效。
        </template>
      </el-alert>

      <el-button type="primary" :loading="applying" @click="handleApply">
        发起整份导出（编译 DOCX + PDF 算页）
      </el-button>

      <el-progress v-if="exporting" :percentage="exportProgress" :stroke-width="8" />

      <div class="record-list">
        <div v-for="rec in records" :key="rec.id" class="record-card">
          <div class="rec-top">
            <el-tag :type="statusTagType(rec.status)" size="small">
              {{ statusLabel(rec.status) }}
            </el-tag>
            <span class="rec-words">本轮新增 {{ rec.deltaWords }} 字 · 累计 {{ rec.cumulativeWords }} 字</span>
          </div>

          <div class="rec-meta">
            申请时间：{{ new Date(rec.createTime).toLocaleString() }}
            <template v-if="rec.physicalPageCount">
              · 精确物理页数：<strong>{{ rec.physicalPageCount }} 页</strong>
            </template>
          </div>

          <div v-if="rec.rejectReason" class="rec-reject">
            驳回原因：{{ rec.rejectReason }}
          </div>

          <div v-if="rec.status === 'approved' && rec.exportDocxFileId" class="rec-actions">
            <el-button size="small" type="success" @click="handleDownload(rec.id, 'docx')">
              下载暗标 Word (.docx)
            </el-button>
            <el-button
              v-if="rec.exportPdfFileId"
              size="small"
              type="primary"
              plain
              @click="handleDownload(rec.id, 'pdf')"
            >
              下载 PDF 预览版
            </el-button>
          </div>
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { ref, watch } from 'vue'

import {
  applyBidExport,
  getBidExportApprovalPage,
  getBidExportDownload,
  type BidExportApprovalStatus,
  type BidExportApprovalVO,
} from '@/api/bid/export-approval'
import type { BidProposalDetailVO } from '@/api/bid/types'
import { connectSse } from '@/api/sse'

const props = defineProps<{
  modelValue: boolean
  proposal: BidProposalDetailVO
}>()

const emit = defineEmits<{
  'update:modelValue': [visible: boolean]
}>()

const applying = ref(false)
const exporting = ref(false)
const exportProgress = ref(0)
const records = ref<BidExportApprovalVO[]>([])

watch(
  () => props.modelValue,
  (visible) => {
    if (visible)
      void loadRecords()
  },
)

async function loadRecords(): Promise<void> {
  const page = await getBidExportApprovalPage({
    pageNo: 1,
    pageSize: 20,
    tab: 'all',
    proposalId: props.proposal.id,
  }).catch(() => ({ list: [], total: 0 }))
  records.value = page.list
}

async function handleApply(): Promise<void> {
  applying.value = true
  try {
    const res = await applyBidExport(props.proposal.id)
    if (res.status === 'pending') {
      ElMessage.warning('已提交导出审批单，请等待租户管理员审批通过后下载')
      await loadRecords()
      return
    }
    ElMessage.success('免审通过，正在编译整份暗标 Word / PDF...')
    if (res.exportTaskId) {
      exporting.value = true
      exportProgress.value = 15
      void connectSse<{ progress?: number }>({
        path: `/infra/tasks/${res.exportTaskId}/stream`,
        onMessage(eventType, data) {
          if (typeof data?.progress === 'number')
            exportProgress.value = data.progress
          if (eventType === 'completed') {
            exporting.value = false
            ElMessage.success('整份暗标 Word / PDF 已编译完成，可立即下载')
            void loadRecords()
          }
          else if (eventType === 'failed') {
            exporting.value = false
            ElMessage.error('整份导出编译失败')
          }
        },
        onError() {
          exporting.value = false
        },
      }).catch(() => {
        exporting.value = false
      })
    }
    await loadRecords()
  }
  finally {
    applying.value = false
  }
}

async function handleDownload(approvalId: string, fmt: 'docx' | 'pdf'): Promise<void> {
  const dl = await getBidExportDownload(approvalId)
  const url = fmt === 'pdf' ? dl.pdfUrl : dl.docxUrl
  if (!url) {
    ElMessage.warning('该格式文件暂不可用')
    return
  }
  const link = document.createElement('a')
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.download = `${props.proposal.name || 'proposal'}.${fmt}`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

function statusLabel(status: BidExportApprovalStatus): string {
  if (status === 'approved')
    return '已同意'
  if (status === 'rejected')
    return '已驳回'
  if (status === 'expired')
    return '已同意（已失效）'
  return '待审批'
}

function statusTagType(status: BidExportApprovalStatus): 'success' | 'danger' | 'warning' | 'info' {
  if (status === 'approved')
    return 'success'
  if (status === 'rejected')
    return 'danger'
  if (status === 'expired')
    return 'info'
  return 'warning'
}
</script>

<style scoped>
.export-drawer {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.record-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.record-card {
  padding: 12px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rec-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.rec-words,
.rec-meta {
  font-size: 12px;
  color: var(--n1-text-2);
}

.rec-reject {
  font-size: 12px;
  color: var(--el-color-danger);
}

.rec-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}
</style>
