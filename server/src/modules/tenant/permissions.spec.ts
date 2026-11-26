import { describe, expect, it } from '@jest/globals'

import { TENANT_MODULE_NAME, TENANT_PERMISSION_CODES, TENANT_PERMISSIONS } from './permissions'
import { PermissionRegistry } from '../system/permissions'

describe('tenant 模块权限点注册表', () => {
  it('清单自身不得有重复权限串且全部为 tenant: 首段三段小写', () => {
    const codes = TENANT_PERMISSIONS.map(point => point.code)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes.length).toBe(13)
    for (const point of TENANT_PERMISSIONS) {
      expect(point.code).toMatch(/^[a-z][a-z0-9-]*(:[a-z][a-z0-9-]*){2}$/)
      expect(point.code.startsWith(`${TENANT_MODULE_NAME}:`)).toBe(true)
    }
  })

  it('接入注册表后应正确区分 platformOnly 与租户可见权限', () => {
    const registry = new PermissionRegistry()
    registry.registerModule({ module: TENANT_MODULE_NAME, points: TENANT_PERMISSIONS })
    expect(registry.isPlatformOnly(TENANT_PERMISSION_CODES.TENANT_CREATE)).toBe(true)
    expect(registry.isPlatformOnly(TENANT_PERMISSION_CODES.CREDIT_ADJUST)).toBe(true)
    expect(registry.isPlatformOnly(TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF)).toBe(false)
    expect(registry.isPlatformOnly(TENANT_PERMISSION_CODES.CREDIT_QUERY)).toBe(false)
    const tenantCodes = registry.tenantCodes()
    expect(tenantCodes).toContain(TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF)
    expect(tenantCodes).toContain(TENANT_PERMISSION_CODES.CREDIT_QUERY)
    expect(tenantCodes).not.toContain(TENANT_PERMISSION_CODES.TENANT_CREATE)
  })
})
