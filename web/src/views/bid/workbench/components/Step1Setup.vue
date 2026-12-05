<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标工作台 Step 1（创建投标方案）：项目类型、招标/清单/图纸三槽位直传、目标页数档位、暗标样式方案与全参数排版、企业素材挑选
-->
<template>
  <div class="step1-container">
    <el-card class="step-card">
      <template #header>
        <div class="card-title">
          1. 项目文件导入与基础配置
        </div>
      </template>

      <el-form :model="form" label-width="110px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="方案名称" required>
              <el-input v-model="form.name" placeholder="如：高标准农田技术标首案" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="项目类型" required>
              <el-radio-group v-model="form.projectType">
                <el-radio-button
                  v-for="opt in BID_PROJECT_TYPE_OPTIONS"
                  :key="opt.value"
                  :value="opt.value"
                >
                  {{ opt.label }}
                </el-radio-button>
              </el-radio-group>
            </el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="16">
          <el-col :span="8">
            <div class="upload-slot">
              <div class="slot-header">
                <span class="slot-title">招标文件</span>
                <S3Upload
                  category="tender"
                  biz-type="bid_project"
                  :biz-id="proposal.project.id"
                  button-text="上传招标文件"
                  accept=".pdf,.doc,.docx,.txt,.md,.zf,.cf"
                  @uploaded="handleUploaded('tender', $event)"
                />
              </div>
              <div class="file-list">
                <el-tag
                  v-for="fid in form.tenderFileIds"
                  :key="fid"
                  closable
                  type="info"
                  @close="removeFile('tender', fid)"
                >
                  {{ fileNameMap[fid] ?? `招标文件(${fid.slice(0, 8)})` }}
                </el-tag>
                <span v-if="form.tenderFileIds.length === 0" class="empty-hint">
                  支持 PDF / DOCX / DOC / TXT / MD
                </span>
              </div>
            </div>
          </el-col>

          <el-col :span="8">
            <div class="upload-slot">
              <div class="slot-header">
                <span class="slot-title">工程量清单</span>
                <S3Upload
                  category="boq"
                  biz-type="bid_project"
                  :biz-id="proposal.project.id"
                  button-text="上传清单"
                  accept=".xlsx,.xls,.csv,.pdf,.docx"
                  @uploaded="handleUploaded('boq', $event)"
                />
              </div>
              <div class="file-list">
                <el-tag
                  v-for="fid in form.boqFileIds"
                  :key="fid"
                  closable
                  type="info"
                  @close="removeFile('boq', fid)"
                >
                  {{ fileNameMap[fid] ?? `清单(${fid.slice(0, 8)})` }}
                </el-tag>
                <span v-if="form.boqFileIds.length === 0" class="empty-hint">
                  可选：支持 XLSX / CSV 清单文件
                </span>
              </div>
            </div>
          </el-col>

          <el-col :span="8">
            <div class="upload-slot">
              <div class="slot-header">
                <span class="slot-title">图纸文件</span>
                <S3Upload
                  category="drawing"
                  biz-type="bid_project"
                  :biz-id="proposal.project.id"
                  button-text="上传图纸"
                  accept=".pdf,.png,.jpg,.jpeg,.dwg,.dxf,.zip"
                  @uploaded="handleUploaded('drawing', $event)"
                />
              </div>
              <div class="file-list">
                <el-tag
                  v-for="fid in form.drawingFileIds"
                  :key="fid"
                  closable
                  type="info"
                  @close="removeFile('drawing', fid)"
                >
                  {{ fileNameMap[fid] ?? `图纸(${fid.slice(0, 8)})` }}
                </el-tag>
                <span v-if="form.drawingFileIds.length === 0" class="empty-hint">
                  可选：支持 PDF / 图片 / DWG / DXF
                </span>
              </div>
            </div>
          </el-col>
        </el-row>
      </el-form>
    </el-card>

    <el-card class="step-card">
      <template #header>
        <div class="card-title">
          2. 方案规模设定
        </div>
      </template>

      <div class="page-scale-row">
        <span class="field-label">快捷档位：</span>
        <el-button
          v-for="preset in PAGE_PRESETS"
          :key="preset"
          :data-testid="`page-preset-${preset}`"
          :type="form.targetPages === preset ? 'primary' : 'default'"
          size="small"
          @click="selectPagePreset(preset)"
        >
          {{ preset }} 页
        </el-button>
        <el-input-number
          v-model="form.targetPages"
          :min="1"
          :max="5000"
          :step="10"
          size="small"
          style="width: 130px"
          @change="syncTargetWords"
        />
        <span data-testid="target-words-summary" class="words-summary">
          预计目标总字数：约 <strong>{{ form.targetWords }}</strong> 字（按 500 字/页估算）
        </span>
      </div>
    </el-card>

    <el-card class="step-card">
      <template #header>
        <div class="card-header-flex">
          <span class="card-title">3. 文件样式与暗标排版设置</span>
          <div class="preset-bar">
            <el-select
              v-model="selectedPresetId"
              placeholder="选择已保存样式方案"
              clearable
              size="small"
              style="width: 200px"
              @change="applyPreset"
            >
              <el-option
                v-for="p in stylePresets"
                :key="p.id"
                :label="p.isDefault ? `${p.name}（默认）` : p.name"
                :value="p.id"
              />
            </el-select>
            <el-button size="small" @click="openSavePreset">
              保存为新样式方案
            </el-button>
            <el-checkbox v-model="extractDarkBidStyle">
              解析时 AI 自动提取暗标格式
            </el-checkbox>
          </div>
        </div>
      </template>

      <div class="quick-style-switches">
        <el-checkbox v-model="form.styleConfig.darkBidMode">
          启用暗标模式（去标识/去页眉）
        </el-checkbox>
        <el-checkbox v-model="form.styleConfig.bwImages">
          开启黑白图（暗标刚需）
        </el-checkbox>
        <el-checkbox v-model="form.styleConfig.stripSpaces">
          清除全文多余空格
        </el-checkbox>
        <el-checkbox v-model="form.styleConfig.noSubject">
          无主语行文约束
        </el-checkbox>
        <el-checkbox v-model="form.styleConfig.includeFooterPageNo">
          开启页脚页码
        </el-checkbox>
        <el-checkbox v-model="form.styleConfig.includeToc">
          自动生成目录域
        </el-checkbox>
      </div>

      <el-collapse v-model="expandedStylePanels" class="style-collapse">
        <el-collapse-item title="展开更多 Word 级排版设置（纸张、四边距、字体字号、封面与目录层级）" name="more">
          <el-form :model="form.styleConfig" label-width="110px" size="small">
            <el-row :gutter="16">
              <el-col :span="8">
                <el-form-item label="正文类型">
                  <el-select v-model="form.styleConfig.bodyStyle" style="width: 100%">
                    <el-option label="图文并茂" value="rich_media" />
                    <el-option label="规范表格为主" value="table" />
                    <el-option label="纯文字严谨版" value="text" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="8">
                <el-form-item label="封面样式">
                  <el-select v-model="form.styleConfig.coverStyle" style="width: 100%">
                    <el-option label="经典工程封面" value="classic" />
                    <el-option label="现代政企封面" value="modern" />
                    <el-option label="极简线条封面" value="minimal" />
                    <el-option label="施工组织专版" value="engineering" />
                    <el-option label="无标识暗标封面" value="dark_bid" />
                    <el-option label="政府采购专版" value="gov" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="8">
                <el-form-item label="目录导出层级">
                  <el-select v-model="form.styleConfig.tocMaxLevel" style="width: 100%">
                    <el-option label="1 级目录" :value="1" />
                    <el-option label="1~2 级目录" :value="2" />
                    <el-option label="1~3 级目录" :value="3" />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>

            <el-row :gutter="16">
              <el-col :span="6">
                <el-form-item label="纸张大小">
                  <el-select v-model="form.styleConfig.paperSize" style="width: 100%">
                    <el-option label="A4" value="A4" />
                    <el-option label="A3" value="A3" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="纸张方向">
                  <el-select v-model="form.styleConfig.orientation" style="width: 100%">
                    <el-option label="纵向" value="portrait" />
                    <el-option label="横向" value="landscape" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="正文字体">
                  <el-select v-model="form.styleConfig.bodyFont" style="width: 100%">
                    <el-option label="宋体 (SimSun)" value="SimSun" />
                    <el-option label="仿宋 (FangSong)" value="FangSong" />
                    <el-option label="黑体 (SimHei)" value="SimHei" />
                    <el-option label="微软雅黑" value="Microsoft YaHei" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="正文字号(pt)">
                  <el-input-number v-model="form.styleConfig.bodyFontSizePt" :min="9" :max="24" style="width: 100%" />
                </el-form-item>
              </el-col>
            </el-row>

            <el-row :gutter="16">
              <el-col :span="6">
                <el-form-item label="上边距(mm)">
                  <el-input-number
                    v-model="form.styleConfig.marginMm.top"
                    :min="10"
                    :max="60"
                    :precision="1"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="下边距(mm)">
                  <el-input-number
                    v-model="form.styleConfig.marginMm.bottom"
                    :min="10"
                    :max="60"
                    :precision="1"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="左边距(mm)">
                  <el-input-number
                    v-model="form.styleConfig.marginMm.left"
                    :min="10"
                    :max="60"
                    :precision="1"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="右边距(mm)">
                  <el-input-number
                    v-model="form.styleConfig.marginMm.right"
                    :min="10"
                    :max="60"
                    :precision="1"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
            </el-row>
          </el-form>
        </el-collapse-item>
      </el-collapse>
    </el-card>

    <el-card class="step-card">
      <template #header>
        <div class="card-title">
          4. 关联企业知识库素材（供后续 RAG 编标优先召回）
        </div>
      </template>

      <div class="kb-material-row">
        <span data-testid="linked-kb-summary" class="kb-summary">
          已关联：<strong>{{ form.linkedKbDocIds.length }} 篇文档</strong>，<strong>{{ form.linkedKbProductIds.length }} 条产品</strong>
        </span>
        <div class="kb-actions">
          <el-button type="primary" plain @click="pickerVisible = true">
            素材库挑选
          </el-button>
          <el-button data-testid="clear-kb-materials" @click="clearKbMaterials">
            清空全部
          </el-button>
        </div>
      </div>
    </el-card>

    <div class="step-footer">
      <el-button :loading="saving" @click="handleSaveOnly">
        保存配置草稿
      </el-button>
      <el-button
        v-if="hasAnyFiles"
        type="primary"
        :loading="saving"
        @click="handleSaveAndNext(true)"
      >
        保存并 AI 解析招标文件 → 进入 Step 2
      </el-button>
      <el-button
        type="success"
        plain
        :loading="saving"
        @click="handleSaveAndNext(false)"
      >
        保存并直接进入 Step 2
      </el-button>
    </div>

    <KbMaterialPickerDialog
      v-model="pickerVisible"
      :initial-doc-ids="form.linkedKbDocIds"
      :initial-product-ids="form.linkedKbProductIds"
      @confirm="handleKbPicked"
    />
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onMounted, reactive, ref, watch } from 'vue'

import { updateBidProject } from '@/api/bid/project'
import { updateBidProposal } from '@/api/bid/proposal'
import { createBidStylePreset, listBidStylePresets } from '@/api/bid/style-preset'
import {
  BID_PROJECT_TYPE_OPTIONS,
  BID_WORDS_PER_PAGE,
  DEFAULT_BID_STYLE_CONFIG,
  type BidProjectType,
  type BidProposalDetailVO,
  type BidStyleConfig,
  type BidStylePresetVO,
} from '@/api/bid/types'
import type { FileAssetVO } from '@/api/infra/storage'
import S3Upload from '@/components/S3Upload/index.vue'

import KbMaterialPickerDialog from './KbMaterialPickerDialog.vue'

const PAGE_PRESETS = [20, 100, 200, 500, 1000, 2000, 5000]

const props = defineProps<{
  proposal: BidProposalDetailVO
}>()

const emit = defineEmits<{
  saved: []
  'next-step': [payload: { triggerParse: boolean, extractDarkBidStyle: boolean }]
}>()

const saving = ref(false)
const pickerVisible = ref(false)
const expandedStylePanels = ref<string[]>([])
const stylePresets = ref<BidStylePresetVO[]>([])
const selectedPresetId = ref('')
const extractDarkBidStyle = ref(true)
const fileNameMap = reactive<Record<string, string>>({})

const form = reactive({
  name: '',
  projectType: 'engineering' as BidProjectType,
  tenderFileIds: [] as string[],
  boqFileIds: [] as string[],
  drawingFileIds: [] as string[],
  targetPages: 100,
  targetWords: 50000,
  linkedKbDocIds: [] as string[],
  linkedKbProductIds: [] as string[],
  styleConfig: cloneStyle(DEFAULT_BID_STYLE_CONFIG),
})

const hasAnyFiles = computed(() =>
  form.tenderFileIds.length + form.boqFileIds.length + form.drawingFileIds.length > 0,
)

function cloneStyle(src?: BidStyleConfig): BidStyleConfig {
  const base = src ?? DEFAULT_BID_STYLE_CONFIG
  return {
    ...DEFAULT_BID_STYLE_CONFIG,
    ...base,
    marginMm: { ...DEFAULT_BID_STYLE_CONFIG.marginMm, ...(base.marginMm ?? {}) },
    headingStyles: (base.headingStyles?.length ? base.headingStyles : DEFAULT_BID_STYLE_CONFIG.headingStyles).map(h => ({ ...h })),
  }
}

function hydrateFromProp(detail: BidProposalDetailVO): void {
  form.name = detail.name
  form.projectType = detail.project.projectType ?? 'engineering'
  form.tenderFileIds = [...(detail.project.tenderFileIds ?? [])]
  form.boqFileIds = [...(detail.project.boqFileIds ?? [])]
  form.drawingFileIds = [...(detail.project.drawingFileIds ?? [])]
  form.targetPages = detail.targetPages
  form.targetWords = detail.targetWords
  form.linkedKbDocIds = [...(detail.linkedKbDocIds ?? [])]
  form.linkedKbProductIds = [...(detail.linkedKbProductIds ?? [])]
  form.styleConfig = cloneStyle(detail.styleConfig)
}

watch(() => props.proposal, hydrateFromProp, { immediate: true })

onMounted(async () => {
  try {
    stylePresets.value = await listBidStylePresets()
  }
  catch {
    stylePresets.value = []
  }
})

function handleUploaded(slot: 'tender' | 'boq' | 'drawing', asset: FileAssetVO): void {
  fileNameMap[asset.id] = asset.originalName
  const targetList = slot === 'tender'
    ? form.tenderFileIds
    : slot === 'boq'
      ? form.boqFileIds
      : form.drawingFileIds
  if (!targetList.includes(asset.id))
    targetList.push(asset.id)
}

function removeFile(slot: 'tender' | 'boq' | 'drawing', fileId: string): void {
  if (slot === 'tender')
    form.tenderFileIds = form.tenderFileIds.filter(id => id !== fileId)
  else if (slot === 'boq')
    form.boqFileIds = form.boqFileIds.filter(id => id !== fileId)
  else
    form.drawingFileIds = form.drawingFileIds.filter(id => id !== fileId)
}

function selectPagePreset(pages: number): void {
  form.targetPages = pages
  form.targetWords = pages * BID_WORDS_PER_PAGE
}

function syncTargetWords(): void {
  form.targetWords = Math.max(1, form.targetPages) * BID_WORDS_PER_PAGE
}

function applyPreset(presetId: string): void {
  const found = stylePresets.value.find(p => p.id === presetId)
  if (!found)
    return
  form.styleConfig = cloneStyle(found.styleConfig)
  ElMessage.success(`已应用样式方案「${found.name}」`)
}

async function openSavePreset(): Promise<void> {
  const res = await ElMessageBox.prompt('请输入新样式方案名称（同租户唯一）', '保存暗标样式方案', {
    confirmButtonText: '保存',
    cancelButtonText: '取消',
    inputPlaceholder: '如：建工暗标标准版',
  }).catch(() => null)
  if (!res?.value?.trim())
    return
  const created = await createBidStylePreset({
    name: res.value.trim(),
    styleConfig: cloneStyle(form.styleConfig),
  })
  stylePresets.value = [created, ...stylePresets.value]
  selectedPresetId.value = created.id
  ElMessage.success(`样式方案「${created.name}」已保存`)
}

function handleKbPicked(payload: { docIds: string[], productIds: string[] }): void {
  form.linkedKbDocIds = payload.docIds
  form.linkedKbProductIds = payload.productIds
}

function clearKbMaterials(): void {
  form.linkedKbDocIds = []
  form.linkedKbProductIds = []
}

async function persistChanges(advanceToStep2: boolean): Promise<void> {
  saving.value = true
  try {
    await updateBidProject({
      id: props.proposal.project.id,
      projectCode: props.proposal.project.projectCode,
      title: props.proposal.project.title,
      customerName: props.proposal.project.customerName,
      budget: props.proposal.project.budget,
      projectType: form.projectType,
      bidOpeningAt: props.proposal.project.bidOpeningAt
        ? new Date(props.proposal.project.bidOpeningAt).toISOString()
        : null,
      tenderFileIds: form.tenderFileIds,
      boqFileIds: form.boqFileIds,
      drawingFileIds: form.drawingFileIds,
    })

    await updateBidProposal(props.proposal.id, {
      name: form.name.trim() || props.proposal.name,
      targetPages: form.targetPages,
      targetWords: form.targetWords,
      styleConfig: cloneStyle(form.styleConfig),
      linkedKbDocIds: form.linkedKbDocIds,
      linkedKbProductIds: form.linkedKbProductIds,
      ...(advanceToStep2 ? { stage: 'step2_requirements' as const } : {}),
    })
  }
  finally {
    saving.value = false
  }
}

async function handleSaveOnly(): Promise<void> {
  await persistChanges(false)
  ElMessage.success('方案配置已保存')
  emit('saved')
}

async function handleSaveAndNext(triggerParse: boolean): Promise<void> {
  await persistChanges(true)
  emit('next-step', {
    triggerParse,
    extractDarkBidStyle: extractDarkBidStyle.value,
  })
}

defineExpose({ applyPreset, form })
</script>

<style scoped>
.step1-container {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.step-card {
  border-radius: var(--n1-radius);
}

.card-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.card-header-flex {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.preset-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.upload-slot {
  padding: 14px;
  border: 1px dashed var(--n1-border);
  border-radius: var(--n1-radius);
  background: var(--n1-surface-subtle);
  min-height: 112px;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease;
}

.upload-slot:hover {
  border-color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}

.slot-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.slot-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--n1-text-1);
}

.file-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.empty-hint {
  font-size: 12px;
  color: var(--n1-text-3);
}

.page-scale-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.field-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--n1-text-2);
}

.words-summary {
  margin-left: 8px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--n1-text-2);
}

.quick-style-switches {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-bottom: 12px;
}

.style-collapse {
  margin-top: 8px;
}

.kb-material-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.kb-summary {
  font-size: 13px;
  color: var(--n1-text-2);
}

.kb-actions {
  display: flex;
  gap: 8px;
}

.step-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 4px;
}
</style>
