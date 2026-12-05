<!--
 * 作者: Antigravity
 * 创建: 2026-12-05
 *
 * 描述: 顶栏品牌组件（经 layout:logo 槽位注册覆盖）：展示 nova-bid-agent 专属 Logo、品牌名与 AI 标识，点击返回首页
-->
<template>
  <button type="button" class="nova-logo" @click="goHome">
    <img
      :src="logoUrl"
      :alt="BRAND_NAME"
      class="nova-logo-img"
      width="30"
      height="30"
    >
    <span class="nova-logo-wordmark">
      <span class="nova-logo-title">{{ BRAND_NAME }}</span>
      <span class="nova-logo-badge">AI</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'

import logoUrl from '@/assets/brand/nova-logo.png'
import { BRAND_NAME } from '@/config/brand'

const router = useRouter()

function goHome(): void {
  void router.push('/home')
}
</script>

<style scoped>
.nova-logo {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 4px 8px 4px 4px;
  border: none;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.2s ease;
}

.nova-logo:hover {
  background: var(--n1-fill-hover);
}

.nova-logo:focus-visible {
  outline: none;
  box-shadow: var(--n1-focus-ring);
}

.nova-logo-img {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
  box-shadow: 0 2px 6px rgba(37, 99, 235, 0.24);
}

.nova-logo-wordmark {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.nova-logo-title {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--n1-text-1);
}

.nova-logo-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 18px;
  padding: 0 5px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--n1-color-primary);
  background: var(--n1-color-primary-bg-light);
}
</style>
