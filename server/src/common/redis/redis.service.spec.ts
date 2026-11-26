import { afterEach, describe, expect, it } from '@jest/globals'
import type { ConfigService } from '@nestjs/config'

import { RedisService } from './redis.service'

function createConfig(overrides: Record<string, unknown> = {}): ConfigService {
  const map: Record<string, unknown> = {
    env: 'test',
    'redis.enabled': false,
    'redis.host': 'localhost',
    'redis.port': 6379,
    'redis.password': '',
    'redis.db': 0,
    'redis.keyPrefix': 'nb:',
    ...overrides,
  }
  return {
    get: <T>(key: string) => map[key] as T,
  } as unknown as ConfigService
}

describe('RedisService（进程内兼容模式）', () => {
  let service: RedisService

  afterEach(async () => {
    await service?.onModuleDestroy()
  })

  it('支持字符串/JSON 读写、TTL 过期与前缀批量清理', async () => {
    service = new RedisService(createConfig())
    service.onModuleInit()

    expect(service.isRedisEnabled()).toBe(false)
    expect(await service.ping()).toBe('MEMORY')

    await service.setJson('auth:perm:t1:u1', ['bid:project:query'], 60)
    await service.setJson('auth:perm:t1:u2', ['bid:project:create'], 60)
    await service.setJson('auth:perm:t2:u3', ['bid:project:query'], 60)

    expect(await service.getJson<string[]>('auth:perm:t1:u1')).toEqual(['bid:project:query'])

    // 按租户前缀批量清除，不影响其他租户
    const deleted = await service.delByPrefix('auth:perm:t1:')
    expect(deleted).toBe(2)
    expect(await service.getJson('auth:perm:t1:u1')).toBeNull()
    expect(await service.getJson('auth:perm:t2:u3')).toEqual(['bid:project:query'])
  })

  it('支持固定时间窗原子计数与租户并发槽位控制', async () => {
    service = new RedisService(createConfig())
    service.onModuleInit()

    const w1 = await service.incrWithWindow('throttle:t1', 1000)
    const w2 = await service.incrWithWindow('throttle:t1', 1000)
    expect(w1.count).toBe(1)
    expect(w2.count).toBe(2)

    const semKey = service.buildTenantKey('tenant-a', 'ai_concurrency', 'default')
    expect(await service.acquireConcurrencySlot(semKey, 2, 'job-1', 60)).toBe(true)
    expect(await service.acquireConcurrencySlot(semKey, 2, 'job-2', 60)).toBe(true)
    expect(await service.acquireConcurrencySlot(semKey, 2, 'job-3', 60)).toBe(false)

    await service.releaseConcurrencySlot(semKey, 'job-1')
    expect(await service.acquireConcurrencySlot(semKey, 2, 'job-3', 60)).toBe(true)
  })

  it('支持频道发布订阅与取消订阅', async () => {
    service = new RedisService(createConfig())
    service.onModuleInit()

    const received: string[] = []
    const unsub = await service.subscribe('sse:task:1', payload => received.push(payload))

    await service.publish('sse:task:1', '{"progress":50}')
    await unsub()
    await service.publish('sse:task:1', '{"progress":100}')

    expect(received).toEqual(['{"progress":50}'])
  })
})
