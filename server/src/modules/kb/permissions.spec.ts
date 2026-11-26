import { describe, expect, it } from '@jest/globals'

import { KB_MODULE_NAME, KB_PERMISSION_CODES, KB_PERMISSIONS } from './permissions'
import { PermissionRegistry } from '../system/permissions'

describe('KB 模块权限点注册表', () => {
  it('包含规划书规定的 12 项 kb:* 权限点且可成功注册到 PermissionRegistry', () => {
    const expectedCodes = [
      'kb:category:manage',
      'kb:doc:query',
      'kb:doc:create',
      'kb:doc:delete',
      'kb:image:query',
      'kb:image:create',
      'kb:image:delete',
      'kb:product:query',
      'kb:product:create',
      'kb:product:update',
      'kb:product:delete',
      'kb:search:query',
    ]

    expect(KB_MODULE_NAME).toBe('kb')
    expect(Object.values(KB_PERMISSION_CODES)).toEqual(expectedCodes)
    expect(KB_PERMISSIONS.map(p => p.code)).toEqual(expectedCodes)

    const registry = new PermissionRegistry()
    expect(() => registry.registerModule({ module: KB_MODULE_NAME, points: KB_PERMISSIONS })).not.toThrow()
    expect(registry.allCodes()).toEqual(expect.arrayContaining(expectedCodes))
  })
})
