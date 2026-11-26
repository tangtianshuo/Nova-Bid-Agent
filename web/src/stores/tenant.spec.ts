import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/tenant/tenant', () => ({
  listEnabledTenants: vi.fn(),
}))

import { listEnabledTenants } from '@/api/tenant/tenant'
import { useTenantStore } from '@/stores/tenant'

const listEnabledTenantsMock = vi.mocked(listEnabledTenants)

describe('租户切换状态机', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it('loadOptions 应加载启用租户列表', async () => {
    listEnabledTenantsMock.mockResolvedValue([
      { id: 't-platform', code: 'platform', name: '平台租户', tenantType: 'enterprise', isPlatform: true },
      { id: 't-a', code: 'tenant_a', name: '甲企业', tenantType: 'enterprise', isPlatform: false },
    ])

    const store = useTenantStore()
    await store.loadOptions()

    expect(store.options).toHaveLength(2)
  })

  it('switchTenant 切入业务租户应写入 N1_ACTIVE_TENANT_ID，切回平台租户应清理该键', () => {
    const reloadSpy = vi.fn()
    vi.stubGlobal('location', { reload: reloadSpy })

    const store = useTenantStore()
    store.switchTenant('t-a', false)
    expect(localStorage.getItem('N1_ACTIVE_TENANT_ID')).toBe('t-a')
    expect(reloadSpy).toHaveBeenCalledTimes(1)

    store.switchTenant('t-platform', true)
    expect(localStorage.getItem('N1_ACTIVE_TENANT_ID')).toBeNull()
    expect(reloadSpy).toHaveBeenCalledTimes(2)

    vi.unstubAllGlobals()
  })
})
