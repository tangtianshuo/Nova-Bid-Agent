<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标四步向导工作台壳层（/bid/workbench/:proposalId）：管理顶部四步进度条、方案上下文加载与步骤切换
-->
<template>
  <div v-loading="loading" class="workbench-page n1-page-card">
    <section class="workbench-header-card">
      <div class="workbench-top">
        <div class="workbench-title-area">
          <el-button link type="primary" class="back-btn" @click="goBack">
            ← 返回项目列表
          </el-button>
          <span class="divider">|</span>
          <span class="proposal-title">{{ proposal?.name ?? 'AI 编标工作台' }}</span>
          <el-tag v-if="proposal?.isPrimary" size="small" type="warning" effect="dark">
            首
          </el-tag>
          <el-tag
            v-if="proposal"
            size="small"
            type="info"
            effect="plain"
            class="project-pill"
          >
            {{ proposal.project.projectCode }} · {{ proposal.project.title }}
          </el-tag>
        </div>

        <span class="sync-status-pill">
          <span class="sync-dot" />
          <span>{{ savedHint }}</span>
        </span>
      </div>

      <el-steps :active="activeStep - 1" finish-status="success" simple class="workbench-steps">
        <el-step title="Step 1 创建投标方案" @click="activeStep = 1" />
        <el-step title="Step 2 确认招标要求" @click="activeStep = 2" />
        <el-step title="Step 3 生成标书目录" @click="activeStep = 3" />
        <el-step title="Step 4 生成正文与导出" @click="activeStep = 4" />
      </el-steps>
    </section>

    <template v-if="proposal">
      <Step1Setup
        v-if="activeStep === 1"
        :proposal="proposal"
        @saved="handleSaved"
        @next-step="handleStep1Next"
      />

      <Step2Requirements
        v-else-if="activeStep === 2"
        :proposal="proposal"
        @prev-step="activeStep = 1"
        @saved="handleSaved"
        @next-step="activeStep = 3"
      />

      <Step3Outline
        v-else-if="activeStep === 3"
        :proposal="proposal"
        @prev-step="activeStep = 2"
        @saved="handleSaved"
        @next-step="activeStep = 4"
      />

      <Step4Writing
        v-else
        :proposal="proposal"
        @prev-step="activeStep = 3"
        @saved="handleSaved"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { parseBidTender } from '@/api/bid/project'
import { getBidProposal } from '@/api/bid/proposal'
import type { BidProposalDetailVO } from '@/api/bid/types'

import Step1Setup from './components/Step1Setup.vue'
import Step2Requirements from './components/Step2Requirements.vue'
import Step3Outline from './components/Step3Outline.vue'
import Step4Writing from './components/Step4Writing.vue'

defineOptions({ name: 'BidWorkbench' })

const route = useRoute()
const router = useRouter()

const loading = ref(false)
const proposal = ref<BidProposalDetailVO | null>(null)
const activeStep = ref(1)
const savedHint = ref('已同步最新数据')

async function loadProposal(proposalId: string, syncStep = false): Promise<void> {
  if (!proposalId)
    return
  loading.value = true
  try {
    const detail = await getBidProposal(proposalId)
    proposal.value = detail
    if (syncStep) {
      if (detail.stage === 'step2_requirements')
        activeStep.value = 2
      else if (detail.stage === 'step3_outline')
        activeStep.value = 3
      else if (detail.stage === 'step4_writing' || detail.stage === 'exported')
        activeStep.value = 4
      else
        activeStep.value = 1
    }
  }
  finally {
    loading.value = false
  }
}

watch(
  () => String(route.params.proposalId ?? ''),
  (id) => {
    void loadProposal(id, true)
  },
  { immediate: true },
)

async function handleSaved(): Promise<void> {
  savedHint.value = `已保存 ${new Date().toLocaleTimeString()}`
  if (proposal.value)
    await loadProposal(proposal.value.id, false)
}

async function handleStep1Next(payload: { triggerParse: boolean, extractDarkBidStyle: boolean }): Promise<void> {
  if (!proposal.value)
    return
  if (payload.triggerParse) {
    try {
      await parseBidTender(proposal.value.project.id, {
        proposalId: proposal.value.id,
        extractDarkBidStyle: payload.extractDarkBidStyle,
      })
      ElMessage.success('已发起招标文件 AI 异步解析，正在实时同步进度')
    }
    catch {
      // 若已在解析中或失败，由 http 拦截器提示，仍允许进入 Step 2 查看状态
    }
  }
  await loadProposal(proposal.value.id, false)
  savedHint.value = `已保存 ${new Date().toLocaleTimeString()}`
  activeStep.value = 2
}

function goBack(): void {
  void router.push('/bid/project')
}
</script>

<style scoped>
.workbench-page {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.workbench-header-card {
  padding: 16px 18px;
  border-radius: var(--n1-radius);
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  box-shadow: var(--n1-card-shadow);
}

.workbench-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

.workbench-title-area {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.back-btn {
  font-weight: 500;
}

.divider {
  color: var(--n1-border);
}

.proposal-title {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--n1-text-1);
}

.project-pill {
  max-width: min(380px, 100%);
}

.project-pill :deep(.el-tag__content) {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sync-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  color: var(--n1-text-2);
  background: var(--n1-surface-subtle);
  border: 1px solid var(--n1-border);
}

.sync-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--n1-color-success);
}

.workbench-steps {
  border-radius: 9px;
  background: var(--n1-surface-subtle);
  border: 1px solid var(--n1-divider);
  padding: 10px 18px;
}

.workbench-steps :deep(.el-step) {
  cursor: pointer;
}

.workbench-steps :deep(.el-step__title) {
  font-size: 13px;
  font-weight: 500;
}

.workbench-steps :deep(.el-step__title.is-process) {
  font-weight: 700;
  color: var(--n1-color-primary);
}

.placeholder-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 24px;
  color: var(--n1-text-2);
}
</style>
