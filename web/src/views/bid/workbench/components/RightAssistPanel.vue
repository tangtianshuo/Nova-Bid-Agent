<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: Step 4 右侧辅助侧栏（3 Tab）：评分点覆盖、企业知识库 RAG 语义检索一键引用与本节溯源、企业图库插图
-->
<template>
  <el-card class="right-assist-card">
    <el-tabs v-model="activeTab">
      <el-tab-pane label="评分点覆盖" name="scoring">
        <div v-if="matchedCriteria.length === 0" class="empty-tip">
          当前章节未绑定特定评分细则，以下展示项目通用评分标准。
        </div>
        <div class="criteria-list">
          <div v-for="c in displayCriteria" :key="c.id" class="criteria-item">
            <div class="criteria-top">
              <span class="criteria-title">{{ c.item }}</span>
              <el-tag size="small" type="warning">
                {{ c.maxScore }} 分
              </el-tag>
            </div>
            <div class="criteria-detail">
              {{ c.detail || c.category }}
            </div>
          </div>
        </div>
      </el-tab-pane>

      <el-tab-pane label="企业素材" name="rag">
        <div class="search-row">
          <el-input
            v-model="kbQuery"
            size="small"
            placeholder="语义检索文档/产品库"
            clearable
            @keyup.enter="handleSearchKb"
          />
          <el-button size="small" type="primary" :loading="searchingKb" @click="handleSearchKb">
            检索
          </el-button>
        </div>

        <div v-if="citations.length > 0" class="section-block">
          <div class="sub-label">
            本节 AI 已引用溯源（{{ citations.length }}）
          </div>
          <div v-for="cit in citations" :key="cit.chunkId" class="hit-card">
            <div class="hit-title">
              {{ cit.title }}
            </div>
            <div class="hit-excerpt">
              {{ cit.excerpt }}
            </div>
          </div>
        </div>

        <div class="section-block">
          <div class="sub-label">
            检索结果（点击插入光标处）
          </div>
          <div v-for="hit in kbHits" :key="hit.chunkId" class="hit-card">
            <div class="hit-head">
              <span class="hit-title">{{ hit.sourceTitle ?? hit.headingPath ?? '企业素材' }}</span>
              <el-button
                data-testid="insert-kb-hit-btn"
                link
                type="primary"
                size="small"
                @click="emit('insert-text', hit.content)"
              >
                插入正文
              </el-button>
            </div>
            <div class="hit-excerpt">
              {{ hit.content.slice(0, 140) }}
            </div>
          </div>
        </div>
      </el-tab-pane>

      <el-tab-pane label="企业图库" name="images">
        <div class="search-row">
          <el-input
            v-model="imgQuery"
            size="small"
            placeholder="按标题搜索企业图库"
            clearable
            @keyup.enter="handleLoadImages"
          />
          <el-button size="small" type="primary" :loading="loadingImgs" @click="handleLoadImages">
            搜图
          </el-button>
        </div>

        <div class="img-grid">
          <div v-for="img in imageList" :key="img.id" class="img-card">
            <img v-if="img.previewUrl" :src="img.previewUrl" :alt="img.title" class="img-thumb">
            <div class="img-name">
              {{ img.title }}
            </div>
            <el-button size="small" type="primary" plain @click="handleInsertImage(img)">
              插入正文
            </el-button>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import type { BidRagCitationVO } from '@/api/bid/chapter'
import type { BidScoringCriterion } from '@/api/bid/types'
import { presignDownload } from '@/api/infra/storage'
import { getKbImagePage, type KbImageVO } from '@/api/kb/image'
import { searchKb, type KbSearchHitVO } from '@/api/kb/search'

const props = defineProps<{
  scoringCriteria: BidScoringCriterion[]
  scoringPointRefs: string[]
  citations: BidRagCitationVO[]
  linkedKbDocIds: string[]
  linkedKbProductIds: string[]
}>()

const emit = defineEmits<{
  'insert-text': [text: string]
  'insert-image': [payload: { url: string, alt: string }]
}>()

const activeTab = ref<'scoring' | 'rag' | 'images'>('scoring')
const kbQuery = ref('')
const searchingKb = ref(false)
const kbHits = ref<KbSearchHitVO[]>([])

const imgQuery = ref('')
const loadingImgs = ref(false)
const imageList = ref<KbImageVO[]>([])

const matchedCriteria = computed(() =>
  props.scoringCriteria.filter(c => props.scoringPointRefs.includes(c.id)),
)

const displayCriteria = computed(() =>
  matchedCriteria.value.length > 0 ? matchedCriteria.value : props.scoringCriteria,
)

onMounted(() => {
  void handleLoadImages()
})

async function handleSearchKb(): Promise<void> {
  if (!kbQuery.value.trim())
    return
  searchingKb.value = true
  try {
    const docIds = [...props.linkedKbDocIds, ...props.linkedKbProductIds]
    kbHits.value = await searchKb({
      query: kbQuery.value.trim(),
      kbTypes: ['tech_doc', 'product'],
      ...(docIds.length > 0 ? { documentIds: docIds } : {}),
      topK: 6,
    })
  }
  finally {
    searchingKb.value = false
  }
}

async function handleLoadImages(): Promise<void> {
  loadingImgs.value = true
  try {
    const res = await getKbImagePage({
      pageNo: 1,
      pageSize: 12,
      keyword: imgQuery.value.trim() || undefined,
    })
    imageList.value = res.list
  }
  finally {
    loadingImgs.value = false
  }
}

async function handleInsertImage(img: KbImageVO): Promise<void> {
  const url = img.previewUrl || (await presignDownload(img.fileAssetId)).downloadUrl
  emit('insert-image', { url, alt: img.title })
}
</script>

<style scoped>
.right-assist-card {
  border-radius: var(--n1-radius);
}

.empty-tip {
  margin-bottom: 10px;
  font-size: 12px;
  color: var(--n1-text-3);
}

.criteria-list,
.section-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.criteria-item,
.hit-card {
  padding: 10px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius);
  background: var(--n1-fill-hover);
}

.criteria-top,
.hit-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.criteria-title,
.hit-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.criteria-detail,
.hit-excerpt {
  margin-top: 4px;
  font-size: 12px;
  color: var(--n1-text-2);
  line-height: 1.5;
}

.search-row {
  display: flex;
  gap: 6px;
  margin-bottom: 10px;
}

.sub-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--n1-text-2);
}

.img-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.img-card {
  padding: 8px;
  border: 1px solid var(--n1-border);
  border-radius: var(--n1-radius);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.img-thumb {
  width: 100%;
  height: 72px;
  object-fit: cover;
  border-radius: 4px;
}

.img-name {
  font-size: 12px;
  color: var(--n1-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
