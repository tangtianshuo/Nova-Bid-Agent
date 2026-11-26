import { afterEach, describe, expect, it } from '@jest/globals'
import type { ConfigService } from '@nestjs/config'

import { AuthCacheService } from './auth-cache.service'
import { RedisService } from './redis.service'

function createConfig(authCacheEnabled: boolean): ConfigService {
  const map: Record<string, unknown> = {
    env: 'test',
    'redis.enabled': false,
    'redis.keyPrefix': 'nb:',
    'authCache.enabled': authCacheEnabled,
    'authCache.ttlSec': 300,
  }
  return {
    get: <T>(key: string) => map[key] as T,
  } as unknown as ConfigService
}

describe('AuthCacheService', () => {
  let redis: RedisService
  let cache: AuthCacheService

  afterEach(async () => {
    await redis?.onModuleDestroy()
  })

  it('启用时支持用户/租户/权限缓存写入与按租户精准失效', async () => {
    const config = createConfig(true)
    redis = new RedisService(config)
    redis.onModuleInit()
    cache = new AuthCacheService(config, redis)

    await cache.setActiveUser('u1', {
      id: 'u1',
      username: 'alice',
      nickname: 'Alice',
      status: true,
      tenantId: 't1',
      deptId: null,
    })
    await cache.setUserPermissions('u1', 't1', ['bid:project:query'])
    await cache.setUserPermissions('u2', 't2', ['bid:project:create'])
    await cache.setTenant('t1', {
      id: 't1',
      code: 'acme',
      name: 'Acme',
      tenantType: 'enterprise',
      status: true,
      isPlatform: false,
    })

    expect((await cache.getActiveUser('u1'))?.username).toBe('alice')
    expect(await cache.getUserPermissions('u1', 't1')).toEqual(['bid:project:query'])
    expect((await cache.getTenant('t1'))?.code).toBe('acme')

    // 失效 t1 权限缓存，不应误伤 t2
    await cache.invalidateTenantPermissions('t1')
    expect(await cache.getUserPermissions('u1', 't1')).toBeUndefined()
    expect(await cache.getUserPermissions('u2', 't2')).toEqual(['bid:project:create'])

    // 失效用户缓存
    await cache.invalidateUser('u1', 't1')
    expect(await cache.getActiveUser('u1')).toBeUndefined()
  })

  it('禁用时读写均为安全空操作', async () => {
    const config = createConfig(false)
    redis = new RedisService(config)
    redis.onModuleInit()
    cache = new AuthCacheService(config, redis)

    await cache.setUserPermissions('u1', 't1', ['bid:project:query'])
    expect(await cache.getUserPermissions('u1', 't1')).toBeUndefined()
  })
})
