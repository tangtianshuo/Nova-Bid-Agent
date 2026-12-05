<!--
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 顶栏工具区默认组件（layout:header-tool 槽位兜底）：主题切换（浅色 / 深色 / 跟随系统）
-->
<template>
  <div class="n1-header-tools">
    <!-- 平台管理员跨租户代管切换器（切换后写入 X-Tenant-Id 并整页刷新清 keep-alive 缓存） -->
    <el-select
      v-if="canSwitchTenant"
      :model-value="currentTenantValue"
      size="small"
      filterable
      placeholder="切换代管租户"
      class="n1-tenant-switcher"
      @visible-change="handleDropdownVisible"
      @change="handleTenantSwitch"
    >
      <el-option
        v-for="item in tenantStore.options"
        :key="item.id"
        :label="item.isPlatform ? `${item.name}（平台）` : item.name"
        :value="item.id"
      />
    </el-select>
    <el-tag v-else-if="auth.tenant" size="small" effect="plain" class="n1-tenant-badge">
      {{ auth.tenant.name }}
    </el-tag>

    <el-dropdown trigger="click" @command="handleCommand">
      <span class="n1-tool-btn" title="主题设置">
        <el-icon :size="16">
          <Brush />
        </el-icon>
      </span>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item command="light" :icon="app.theme === 'light' ? Check : undefined">
            浅色
          </el-dropdown-item>
          <el-dropdown-item command="dark" :icon="app.theme === 'dark' ? Check : undefined">
            深色
          </el-dropdown-item>
          <el-dropdown-item command="auto" :icon="app.theme === 'auto' ? Check : undefined">
            跟随系统
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup lang="ts">
import { Brush, Check } from '@element-plus/icons-vue'
import { computed, onMounted } from 'vue'

import { useAppStore } from '@/stores/app'
import type { ThemeMode } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useTenantStore } from '@/stores/tenant'

const app = useAppStore()
const auth = useAuthStore()
const tenantStore = useTenantStore()

const canSwitchTenant = computed(() => auth.isPlatformAdmin && auth.hasPermission('tenant:tenant:query'))
const currentTenantValue = computed(() => tenantStore.activeTenantId || auth.tenant?.id || '')

onMounted(() => {
  if (canSwitchTenant.value && tenantStore.options.length === 0)
    tenantStore.loadOptions()
})

function handleDropdownVisible(visible: boolean): void {
  if (visible && canSwitchTenant.value && tenantStore.options.length === 0)
    tenantStore.loadOptions()
}

function handleTenantSwitch(tenantId: string): void {
  const target = tenantStore.options.find(item => item.id === tenantId)
  tenantStore.switchTenant(tenantId, target?.isPlatform === true)
}

function handleCommand(command: string | number | object): void {
  app.setTheme(command as ThemeMode)
}
</script>

<style scoped>
.n1-header-tools {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.n1-tenant-switcher {
  width: 180px;
}

.n1-tenant-badge {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.n1-tool-btn {
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  color: var(--n1-text-2);
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease,
    color 0.18s ease;
}

.n1-tool-btn:hover {
  background: var(--n1-color-primary-bg-light);
  border-color: var(--n1-color-primary-border-subtle);
  color: var(--n1-color-primary);
}

.n1-tool-btn:focus-visible {
  outline: none;
  box-shadow: var(--n1-focus-ring);
}
</style>
