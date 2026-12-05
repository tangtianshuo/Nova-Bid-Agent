<!--
 * 作者: Antigravity
 * 创建: 2026-12-05
 *
 * 描述: 登录 / 注册页共用的左侧品牌价值展示面板（深蓝智标精密渐变 + 网格底纹 + 核心编标能力亮点）
-->
<script setup lang="ts">
import { Checked, EditPen, TrendCharts } from '@element-plus/icons-vue'

import logoUrl from '@/assets/brand/nova-logo.png'
import { BRAND_HIGHLIGHTS, BRAND_NAME, BRAND_SUBTITLE, BRAND_TAGLINE } from '@/config/brand'

withDefaults(defineProps<{
  badge?: string
  headline?: string
  subtitle?: string
}>(), {
  badge: 'AI 招投标智能体平台',
  headline: BRAND_TAGLINE,
  subtitle: BRAND_SUBTITLE,
})
</script>

<template>
  <aside class="auth-showcase">
    <div class="showcase-grid-bg" aria-hidden="true" />
    <div class="showcase-inner">
      <div class="showcase-brand">
        <img
          :src="logoUrl"
          :alt="BRAND_NAME"
          class="showcase-logo"
          width="48"
          height="48"
        >
        <div>
          <span class="showcase-badge">{{ badge }}</span>
          <div class="showcase-brand-name">
            {{ BRAND_NAME }}
          </div>
        </div>
      </div>

      <div class="showcase-copy">
        <h2 class="showcase-headline">
          {{ headline }}
        </h2>
        <p class="showcase-subtitle">
          {{ subtitle }}
        </p>
      </div>

      <ul class="showcase-highlights">
        <li v-for="item in BRAND_HIGHLIGHTS" :key="item.key" class="showcase-item">
          <span class="showcase-item-icon">
            <el-icon :size="17">
              <TrendCharts v-if="item.key === 'parse'" />
              <EditPen v-else-if="item.key === 'write'" />
              <Checked v-else />
            </el-icon>
          </span>
          <div class="showcase-item-body">
            <div class="showcase-item-title">
              {{ item.title }}
            </div>
            <div class="showcase-item-desc">
              {{ item.desc }}
            </div>
          </div>
        </li>
      </ul>

      <footer class="showcase-foot">
        <span>多租户数据严格隔离 · 暗标合规自动校验 · 全流程可追溯</span>
      </footer>
    </div>
  </aside>
</template>

<style scoped>
.auth-showcase {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 40px 38px;
  color: #f8fafc;
  background:
    radial-gradient(circle at 18% 12%, rgba(56, 189, 248, 0.24), transparent 46%),
    radial-gradient(circle at 86% 88%, rgba(37, 99, 235, 0.35), transparent 52%),
    linear-gradient(155deg, #1d4ed8 0%, #1e3a8a 48%, #0f172a 100%);
  overflow: hidden;
}

.showcase-grid-bg {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.06) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.06) 1px, transparent 1px);
  background-size: 32px 32px;
  mask-image: radial-gradient(circle at 30% 30%, #000 30%, transparent 82%);
  pointer-events: none;
}

.showcase-inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 28px;
}

.showcase-brand {
  display: flex;
  align-items: center;
  gap: 14px;
}

.showcase-logo {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  object-fit: cover;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.38);
  border: 1px solid rgba(255, 255, 255, 0.22);
}

.showcase-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: #bae6fd;
  background: rgba(56, 189, 248, 0.16);
  border: 1px solid rgba(186, 230, 253, 0.24);
}

.showcase-brand-name {
  margin-top: 4px;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #ffffff;
}

.showcase-copy {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.showcase-headline {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.32;
  letter-spacing: -0.02em;
  color: #ffffff;
}

.showcase-subtitle {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
  color: rgba(226, 232, 240, 0.86);
}

.showcase-highlights {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.showcase-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 14px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.28);
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.showcase-item-icon {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #93c5fd;
  background: rgba(37, 99, 235, 0.32);
}

.showcase-item-body {
  min-width: 0;
}

.showcase-item-title {
  font-size: 13px;
  font-weight: 600;
  color: #ffffff;
}

.showcase-item-desc {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(226, 232, 240, 0.78);
}

.showcase-foot {
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 12px;
  color: rgba(203, 213, 225, 0.78);
}

@media (max-width: 960px) {
  .auth-showcase {
    padding: 24px;
  }

  .showcase-highlights,
  .showcase-foot {
    display: none;
  }

  .showcase-inner {
    gap: 14px;
  }

  .showcase-headline {
    font-size: 18px;
  }
}
</style>
