<!--
 * 作者: Harley-xk
 * 创建: 2026-09-10
 *
 * 描述: 404 兜底视图：路由未匹配时展示（不进主布局），融入 nova-bid-agent 品牌识别并提供返回首页入口
-->
<script setup lang="ts">
import { useRouter } from 'vue-router'

import logoUrl from '@/assets/brand/nova-logo.png'
import { BRAND_NAME } from '@/config/brand'

defineOptions({ name: 'NotFound' })

const router = useRouter()
</script>

<template>
  <div class="not-found">
    <main class="not-found-card">
      <div class="not-found-brand">
        <img
          :src="logoUrl"
          :alt="BRAND_NAME"
          class="not-found-logo"
          width="32"
          height="32"
        >
        <span class="not-found-brand-name">{{ BRAND_NAME }}</span>
      </div>

      <el-result
        icon="warning"
        title="404"
        sub-title="页面不存在或已被移除"
      >
        <template #extra>
          <el-button
            type="primary"
            @click="router.push('/home')"
          >
            返回首页
          </el-button>
        </template>
      </el-result>
    </main>
  </div>
</template>

<style scoped>
.not-found {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 24px 16px;
  background: var(--n1-canvas);
}

.not-found-card {
  width: 440px;
  max-width: 100%;
  padding: 28px 24px 16px;
  border-radius: 16px;
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  box-shadow: var(--n1-card-shadow);
}

.not-found-brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.not-found-logo {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  object-fit: cover;
}

.not-found-brand-name {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--n1-text-1);
}
</style>
