import { afterEach, describe, expect, it } from '@jest/globals'
import { type ExecutionContext, HttpException, HttpStatus } from '@nestjs/common'
import type { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'

import { RedisThrottlerStorage } from './redis-throttler.storage'
import { TenantThrottlerGuard } from './tenant-throttler.guard'
import { requestContext } from '../context/request-context'
import { RedisService } from '../redis/redis.service'

function createConfig(throttleEnabled: boolean): ConfigService {
  const map: Record<string, unknown> = {
    env: 'test',
    'redis.enabled': false,
    'redis.keyPrefix': 'nb:',
    'throttle.enabled': throttleEnabled,
  }
  return {
    get: <T>(key: string) => map[key] as T,
  } as unknown as ConfigService
}

function createMockContext(ip = '127.0.0.1'): ExecutionContext {
  const req = {
    headers: { 'x-forwarded-for': ip },
    socket: { remoteAddress: ip },
  }
  const res = {
    header: () => res,
    setHeader: () => res,
  }
  return {
    getHandler: () => () => undefined,
    getClass: () => class DummyController {},
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ExecutionContext
}

describe('TenantThrottlerGuard', () => {
  let redis: RedisService

  afterEach(async () => {
    await redis?.onModuleDestroy()
  })

  it('按租户隔离限流：租户 A 触发 429 时不影响租户 B', async () => {
    const config = createConfig(true)
    redis = new RedisService(config)
    redis.onModuleInit()

    const storage = new RedisThrottlerStorage(redis)
    const guard = new TenantThrottlerGuard(
      { throttlers: [{ name: 'default', ttl: 60_000, limit: 2 }] },
      storage,
      new Reflector(),
      config,
    )
    await guard.onModuleInit()

    const ctx = createMockContext('10.0.0.1')

    await requestContext.run({ tenantId: 'tenant-a' }, async () => {
      expect(await guard.canActivate(ctx)).toBe(true)
      expect(await guard.canActivate(ctx)).toBe(true)
      await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException)
      try {
        await guard.canActivate(ctx)
      }
      catch (err) {
        expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS)
      }
    })

    // 同一 IP 下租户 B 拥有独立配额窗口
    await requestContext.run({ tenantId: 'tenant-b' }, async () => {
      expect(await guard.canActivate(ctx)).toBe(true)
    })
  })

  it('关闭开关时直接放行', async () => {
    const config = createConfig(false)
    redis = new RedisService(config)
    redis.onModuleInit()

    const guard = new TenantThrottlerGuard(
      { throttlers: [{ name: 'default', ttl: 60_000, limit: 1 }] },
      new RedisThrottlerStorage(redis),
      new Reflector(),
      config,
    )
    await guard.onModuleInit()

    const ctx = createMockContext()
    expect(await guard.canActivate(ctx)).toBe(true)
    expect(await guard.canActivate(ctx)).toBe(true)
  })
})
