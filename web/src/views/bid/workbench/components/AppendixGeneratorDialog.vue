<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: Step 4 工程专项附表生成器弹窗：支持 5 大高频附表勾选批量生成、实时预览表头与行数据、一键插入当前章节
-->
<template>
  <el-dialog
    :model-value="modelValue"
    title="工程专项附表生成器（5 大高频表）"
    width="min(920px, 92vw)"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="appendix-grid">
      <div class="appendix-left">
        <div class="section-title">
          选择要生成的附表类型（支持批量勾选）
        </div>
        <el-checkbox-group v-model="selectedTypes" class="type-checkboxes">
          <el-checkbox v-for="p in presets" :key="p.type" :value="p.type">
            {{ p.title }}
          </el-checkbox>
        </el-checkbox-group>

        <div class="count-row">
          <span>每表预计条数：</span>
          <el-input-number v-model="rowCount" :min="3" :max="30" size="small" />
        </div>

        <el-button
          type="primary"
          :loading="generating"
          :disabled="selectedTypes.length === 0"
          style="width: 100%; margin-top: 10px"
          @click="handleGenerate"
        >
          一键制作所选附表（{{ selectedTypes.length }} 类）
        </el-button>
      </div>

      <div class="appendix-right">
        <div class="section-title">
          已生成附表列表（{{ appendices.length }}）
        </div>
        <el-empty v-if="appendices.length === 0" description="尚未生成附表，勾选左侧类型点击一键制作" />

        <div v-else class="appendix-list">
          <div v-for="app in appendices" :key="app.id" class="appendix-card">
            <div class="card-head">
              <strong>{{ app.title }}</strong>
              <div class="card-btns">
                <el-button
                  v-if="activeChapterId"
                  size="small"
                  type="primary"
                  plain
                  @click="handleInsert(app)"
                >
                  插入当前章
                </el-button>
                <el-button size="small" type="danger" link @click="handleDelete(app)">
                  删除
                </el-button>
              </div>
            </div>

            <el-table :data="app.rowsData.slice(0, 5)" size="small" border max-height="180">
              <el-table-column
                v-for="col in app.columnsSchema"
                :key="col.key"
                :prop="col.key"
                :label="col.label"
                min-width="90"
                show-overflow-tooltip
              />
            </el-table>

            <div v-if="app.appendixType === 'schedule' && getGanttBars(app).length > 0" class="gantt-preview">
              <div class="gantt-title">
                可视化横道图预览（整份导出时自动渲染高清图写入 Word）
              </div>
              <div v-for="bar in getGanttBars(app)" :key="bar.workName" class="gantt-row">
                <span class="gantt-label" :title="bar.workName">{{ bar.workName }}</span>
                <div class="gantt-track">
                  <div
                    class="gantt-bar"
                    :style="{ left: `${bar.leftPct}%`, width: `${bar.widthPct}%` }"
                  >
                    {{ bar.workTime }}天
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { ref, watch } from 'vue'

import {
  deleteBidAppendix,
  generateBidAppendices,
  getBidAppendixPresets,
  insertBidAppendixToChapter,
  listBidAppendices,
  type BidAppendixPresetVO,
  type BidAppendixTableVO,
  type BidAppendixType,
} from '@/api/bid/appendix'
import { connectSse } from '@/api/sse'

const props = defineProps<{
  modelValue: boolean
  proposalId: string
  activeChapterId: string
}>()

const emit = defineEmits<{
  'update:modelValue': [visible: boolean]
  inserted: []
}>()

const presets = ref<BidAppendixPresetVO[]>([])
const appendices = ref<BidAppendixTableVO[]>([])
const selectedTypes = ref<BidAppendixType[]>(['machinery', 'labor'])
const rowCount = ref(6)
const generating = ref(false)

watch(
  () => props.modelValue,
  async (visible) => {
    if (!visible)
      return
    if (presets.value.length === 0)
      presets.value = await getBidAppendixPresets().catch(() => [])
    await loadAppendices()
  },
)

async function loadAppendices(): Promise<void> {
  appendices.value = await listBidAppendices(props.proposalId).catch(() => [])
}

async function handleGenerate(): Promise<void> {
  generating.value = true
  try {
    const items = selectedTypes.value.map((type) => {
      const preset = presets.value.find(p => p.type === type)
      return {
        appendixType: type,
        title: preset?.title,
        columnsSchema: preset?.columns,
        rowCount: rowCount.value,
      }
    })
    const { taskId } = await generateBidAppendices(props.proposalId, items)
    ElMessage.success('已发起工程附表生成，正在实时制作...')
    void connectSse({
      path: `/infra/tasks/${taskId}/stream`,
      onMessage(eventType) {
        if (eventType === 'completed') {
          generating.value = false
          ElMessage.success('工程附表已生成完毕')
          void loadAppendices()
        }
        else if (eventType === 'failed') {
          generating.value = false
          ElMessage.error('附表生成失败')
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

async function handleInsert(app: BidAppendixTableVO): Promise<void> {
  if (!props.activeChapterId)
    return
  await insertBidAppendixToChapter(app.id, props.activeChapterId)
  ElMessage.success(`已将「${app.title}」插入当前章节正文`)
  emit('inserted')
  emit('update:modelValue', false)
}

async function handleDelete(app: BidAppendixTableVO): Promise<void> {
  await deleteBidAppendix(app.id)
  ElMessage.success('附表已删除')
  await loadAppendices()
}

function getGanttBars(app: BidAppendixTableVO): { workName: string, workTime: number, leftPct: number, widthPct: number }[] {
  const raw = (app.chartConfig as { tableData?: { workName?: string, workTime?: number }[] } | null)?.tableData
  if (!Array.isArray(raw) || raw.length === 0)
    return []
  const total = raw.reduce((sum, item) => sum + Math.max(1, Number(item.workTime) || 10), 0) || 1
  let cursor = 0
  return raw.slice(0, 8).map((item, idx) => {
    const days = Math.max(1, Number(item.workTime) || 10)
    const leftPct = Number(((cursor / total) * 100).toFixed(1))
    const widthPct = Math.max(10, Number(((days / total) * 100).toFixed(1)))
    cursor += days
    return {
      workName: item.workName || `工序 ${idx + 1}`,
      workTime: days,
      leftPct,
      widthPct,
    }
  })
}
</script>

<style scoped>
.appendix-grid {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 16px;
}

.appendix-left,
.appendix-right {
  min-width: 0;
}

.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
  margin-bottom: 10px;
}

.type-checkboxes {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.count-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 14px;
  font-size: 13px;
  color: var(--n1-text-2);
}

.appendix-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 440px;
  overflow-y: auto;
}

.appendix-card {
  padding: 10px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
}

.card-btns {
  display: flex;
  gap: 6px;
}

.gantt-preview {
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: var(--n1-radius);
  background: var(--n1-fill-hover);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.gantt-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--n1-text-2);
}

.gantt-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.gantt-label {
  width: 120px;
  flex-shrink: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--n1-text-1);
}

.gantt-track {
  position: relative;
  flex: 1;
  height: 18px;
  background: var(--n1-surface-subtle);
  border: 1px solid var(--n1-border);
  border-radius: 4px;
  overflow: hidden;
}

.gantt-bar {
  position: absolute;
  top: 0;
  bottom: 0;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 11px;
  line-height: 18px;
  text-align: center;
  border-radius: 2px;
}
</style>
