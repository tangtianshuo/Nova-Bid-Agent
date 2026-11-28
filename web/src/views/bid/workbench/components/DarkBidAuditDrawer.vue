<!--
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: Step 4 工程暗标合规与废标项一键扫描抽屉：支持自定义禁词、合规评分、逐条定位章节及一键智能脱敏修复
-->
<template>
  <el-drawer
    :model-value="modelValue"
    title="工程暗标合规与废标项一键体检"
    size="560px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="audit-drawer">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="自动检测全篇正文中的企业名称、联系方式、人员姓名、模板占位符（[X]/[待补充]）、Markdown 残留及暗标页眉违规。"
      />

      <div class="custom-terms-box">
        <div class="field-label">
          自定义禁词（如本公司全称、简称、项目经理姓名，逗号分隔）：
        </div>
        <div class="terms-row">
          <el-input
            v-model="customTermsText"
            size="small"
            placeholder="例如：星河建工,中建星河,张三"
            clearable
          />
          <el-button type="primary" size="small" :loading="scanning" @click="handleScan">
            开始扫描
          </el-button>
        </div>
      </div>

      <div v-if="report" class="score-panel">
        <div class="score-left">
          <div class="score-num" :class="`level-${report.riskLevel}`">
            {{ report.score }}
          </div>
          <div class="score-caption">
            暗标合规分
          </div>
        </div>
        <div class="score-stats">
          <el-tag type="danger" effect="dark">
            废标高危 {{ report.summary.high }}
          </el-tag>
          <el-tag type="warning">
            中危风险 {{ report.summary.medium }}
          </el-tag>
          <el-tag type="info">
            低危提示 {{ report.summary.low }}
          </el-tag>
        </div>
        <el-button
          v-if="report.summary.autoFixable > 0"
          type="success"
          size="small"
          :loading="fixing"
          @click="handleAutoFix"
        >
          一键脱敏修复（{{ report.summary.autoFixable }} 处）
        </el-button>
      </div>

      <el-empty
        v-if="report && report.issues.length === 0"
        description="恭喜！未检出暗标身份泄露或废标占位符风险，可放心导出。"
      />

      <div v-if="report && report.issues.length > 0" class="issue-list">
        <div v-for="item in report.issues" :key="item.id" class="issue-card">
          <div class="issue-head">
            <div class="issue-tags">
              <el-tag :type="severityTagType(item.severity)" size="small">
                {{ severityLabel(item.severity) }}
              </el-tag>
              <span class="issue-cat">{{ item.categoryLabel }}</span>
            </div>
            <el-button
              v-if="item.chapterId"
              link
              type="primary"
              size="small"
              @click="handleLocate(item.chapterId)"
            >
              定位章节
            </el-button>
          </div>
          <div class="issue-chapter">
            所在位置：{{ item.chapterTitle }} · 命中：<code class="hit-text">{{ item.matchedText }}</code>
          </div>
          <div class="issue-excerpt">
            {{ item.excerpt }}
          </div>
          <div class="issue-suggestion">
            整改建议：{{ item.suggestion }}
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
  autoFixProposalDarkBid,
  scanProposalDarkBid,
  type DarkBidRiskSeverity,
  type DarkBidScanResultVO,
} from '@/api/bid/audit'

const props = defineProps<{
  modelValue: boolean
  proposalId: string
}>()

const emit = defineEmits<{
  'update:modelValue': [visible: boolean]
  'locate-chapter': [chapterId: string]
  fixed: []
}>()

const customTermsText = ref('')
const scanning = ref(false)
const fixing = ref(false)
const report = ref<DarkBidScanResultVO | null>(null)

watch(
  () => props.modelValue,
  (visible) => {
    if (visible)
      void handleScan()
  },
)

function parseCustomTerms(): string[] {
  return customTermsText.value
    .split(/[,，、;\s]+/)
    .map(s => s.trim())
    .filter(s => s.length >= 2)
}

async function handleScan(): Promise<void> {
  scanning.value = true
  try {
    report.value = await scanProposalDarkBid(props.proposalId, parseCustomTerms())
  }
  finally {
    scanning.value = false
  }
}

async function handleAutoFix(): Promise<void> {
  fixing.value = true
  try {
    const res = await autoFixProposalDarkBid(props.proposalId, parseCustomTerms())
    ElMessage.success(`已自动脱敏修复 ${res.fixedChapterCount} 个章节共 ${res.fixedIssueCount} 处风险`)
    await handleScan()
    emit('fixed')
  }
  finally {
    fixing.value = false
  }
}

function handleLocate(chapterId: string): void {
  emit('locate-chapter', chapterId)
  emit('update:modelValue', false)
}

function severityLabel(severity: DarkBidRiskSeverity): string {
  if (severity === 'high')
    return '高危'
  if (severity === 'medium')
    return '中危'
  return '低危'
}

function severityTagType(severity: DarkBidRiskSeverity): 'danger' | 'warning' | 'info' {
  if (severity === 'high')
    return 'danger'
  if (severity === 'medium')
    return 'warning'
  return 'info'
}
</script>

<style scoped>
.audit-drawer {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field-label {
  font-size: 12px;
  color: var(--n1-text-2);
  margin-bottom: 6px;
}

.terms-row {
  display: flex;
  gap: 8px;
}

.score-panel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius);
  background: var(--n1-fill-hover);
  flex-wrap: wrap;
}

.score-left {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.score-num {
  font-size: 28px;
  font-weight: 700;
}

.score-num.level-safe {
  color: var(--el-color-success);
}

.score-num.level-warning {
  color: var(--el-color-warning);
}

.score-num.level-danger {
  color: var(--el-color-danger);
}

.score-caption {
  font-size: 12px;
  color: var(--n1-text-3);
}

.score-stats {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.issue-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.issue-card {
  padding: 10px 12px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.issue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.issue-tags {
  display: flex;
  align-items: center;
  gap: 6px;
}

.issue-cat {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.issue-chapter,
.issue-excerpt,
.issue-suggestion {
  font-size: 12px;
  line-height: 1.5;
  color: var(--n1-text-2);
}

.hit-text {
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
}
</style>
