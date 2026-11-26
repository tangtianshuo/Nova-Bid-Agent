<!--
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 通用 S3 预签名直传组件：封装预签名 → 直传对象存储（带实时进度）→ 确认落库，不经后端内存
-->
<template>
  <div class="s3-upload-wrapper">
    <el-upload
      :show-file-list="false"
      :http-request="handleRequest"
      :disabled="uploading"
      :accept="accept"
    >
      <el-button type="primary" :loading="uploading">
        {{ buttonText }}
      </el-button>
    </el-upload>
    <el-progress
      v-if="uploading"
      class="upload-progress"
      :percentage="progress"
      :stroke-width="6"
    />
  </div>
</template>

<script setup lang="ts">
import { ElMessage, type UploadRequestOptions } from 'element-plus'
import { ref } from 'vue'

import {
  uploadFileDirectToS3,
  type FileAssetCategory,
  type FileAssetVO,
} from '@/api/infra/storage'

const props = withDefaults(
  defineProps<{
    category?: FileAssetCategory
    bizType?: string
    bizId?: string
    buttonText?: string
    accept?: string
  }>(),
  {
    category: 'tender',
    bizType: undefined,
    bizId: undefined,
    buttonText: '上传文件',
    accept: '.pdf,.doc,.docx,.xls,.xlsx,.txt,.md,.png,.jpg,.jpeg,.webp,.zip',
  },
)

const emit = defineEmits<{
  uploaded: [asset: FileAssetVO]
}>()

const uploading = ref(false)
const progress = ref(0)

async function handleRequest(options: UploadRequestOptions): Promise<void> {
  uploading.value = true
  progress.value = 0
  try {
    const asset = await uploadFileDirectToS3({
      file: options.file as File,
      category: props.category,
      bizType: props.bizType,
      bizId: props.bizId,
      onProgress(p) {
        progress.value = p
      },
    })
    ElMessage.success(`上传成功：${asset.originalName}`)
    emit('uploaded', asset)
  }
  finally {
    uploading.value = false
  }
}
</script>

<style scoped>
.s3-upload-wrapper {
  display: inline-flex;
  align-items: center;
  gap: 12px;
}

.upload-progress {
  width: 140px;
}
</style>
