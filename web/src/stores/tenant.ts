/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 多租户切换状态机：供平台管理员顶栏切换器拉取租户列表、写入 X-Tenant-Id 并整页刷新清缓存
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'

import { listEnabledTenants } from '@/api/tenant/tenant'
import type { TenantSimpleVO } from '@/api/tenant/tenant'
import { useTagsViewStore } from '@/stores/tags-view'
import { getActiveTenantId, removeActiveTenantId, setActiveTenantId } from '@/utils/tenant'

export const useTenantStore = defineStore('tenant', () => {
  const options = ref<TenantSimpleVO[]>([])
  const activeTenantId = ref<string>(getActiveTenantId() ?? '')
  const loading = ref(false)

  async function loadOptions(): Promise<void> {
    if (loading.value)
      return
    loading.value = true
    try {
      options.value = await listEnabledTenants()
    }
    finally {
      loading.value = false
    }
  }

  /** 切换当前代管租户：落盘 localStorage、清理多标签缓存并整页刷新（彻底杜绝 keep-alive 串租户数据） */
  function switchTenant(tenantId: string, isPlatformTarget: boolean): void {
    const tagsView = useTagsViewStore()
    tagsView.reset()
    if (!tenantId || isPlatformTarget) {
      activeTenantId.value = ''
      removeActiveTenantId()
    }
    else {
      activeTenantId.value = tenantId
      setActiveTenantId(tenantId)
    }
    window.location.reload()
  }

  return {
    options,
    activeTenantId,
    loading,
    loadOptions,
    switchTenant,
  }
})
