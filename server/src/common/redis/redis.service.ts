/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 全局 Redis 基础设施服务：封装键值缓存、时间窗限流计数、并发信号量与 Pub/Sub；支持无 Redis 环境平滑回退进程内实现
 */

import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import Redis from 'ioredis'
import type { RedisOptions } from 'ioredis'
import { EventEmitter } from 'node:events'

interface MemoryEntry {
  value: string
  expiresAt: number | null
}

interface MemoryWindowEntry {
  count: number
  expiresAt: number
}

export interface WindowIncrementResult {
  count: number
  ttlMs: number
}

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name)
  private readonly enabled: boolean
  private readonly keyPrefix: string
  private readonly host: string
  private readonly port: number
  private readonly password: string
  private readonly db: number

  private client: Redis | null = null
  private subscriber: Redis | null = null
  private readonly emitter = new EventEmitter()
  private readonly memoryStore = new Map<string, MemoryEntry>()
  private readonly memoryWindows = new Map<string, MemoryWindowEntry>()
  private readonly memorySemaphores = new Map<string, Map<string, number>>()
  private readonly subscribedChannels = new Set<string>()

  constructor(private readonly configService: ConfigService) {
    this.enabled = this.configService.get<boolean>('redis.enabled') ?? false
    this.host = this.configService.get<string>('redis.host') ?? 'localhost'
    this.port = this.configService.get<number>('redis.port') ?? 6379
    this.password = this.configService.get<string>('redis.password') ?? ''
    this.db = this.configService.get<number>('redis.db') ?? 0
    this.keyPrefix = this.configService.get<string>('redis.keyPrefix') ?? 'nb:'
    this.emitter.setMaxListeners(200)
  }

  onModuleInit(): void {
    if (!this.enabled) {
      if (this.configService.get<string>('env') === 'production') {
        this.logger.warn('生产环境未开启 REDIS_ENABLED=true，当前运行于进程内兼容模式，不支持多实例共享与持久化队列')
      }
      return
    }
    this.client = new Redis(this.buildConnectionOptions())
    this.client.on('error', (err) => {
      this.logger.error(`Redis 连接异常：${err.message}`, err.stack)
    })
    this.logger.log(`Redis 已启用：${this.host}:${this.port}/${this.db}（前缀 ${this.keyPrefix}）`)
  }

  async onModuleDestroy(): Promise<void> {
    this.emitter.removeAllListeners()
    this.memoryStore.clear()
    this.memoryWindows.clear()
    this.memorySemaphores.clear()
    this.subscribedChannels.clear()
    const clients = [this.subscriber, this.client].filter((c): c is Redis => c !== null)
    this.subscriber = null
    this.client = null
    await Promise.all(
      clients.map(async (conn) => {
        try {
          await conn.quit()
        }
        catch {
          conn.disconnect()
        }
      }),
    )
  }

  /** 当前是否启用真实 Redis */
  isRedisEnabled(): boolean {
    return this.enabled && this.client !== null
  }

  /** 返回底层 ioredis 实例（未启用时为 null） */
  getClient(): Redis | null {
    return this.client
  }

  /** 返回 BullMQ 兼容的 Redis 连接配置（禁用 maxRetriesPerRequest 以满足 BullMQ 要求） */
  getBullConnectionOptions(): RedisOptions {
    return {
      host: this.host,
      port: this.port,
      password: this.password || undefined,
      db: this.db,
      maxRetriesPerRequest: null,
    }
  }

  /** 构造标准租户命名空间 Key（自动拼接配置前缀） */
  buildTenantKey(tenantId: string, domain: string, id: string): string {
    return `t:${tenantId}:${domain}:${id}`
  }

  /** 读取字符串值 */
  async get(key: string): Promise<string | null> {
    const fullKey = this.prefixed(key)
    if (this.client) {
      return this.client.get(fullKey)
    }
    const entry = this.memoryStore.get(fullKey)
    if (!entry)
      return null
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.memoryStore.delete(fullKey)
      return null
    }
    return entry.value
  }

  /** 读取 JSON 对象（反序列化失败安全返回 null） */
  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.get(key)
    if (raw === null)
      return null
    try {
      return JSON.parse(raw) as T
    }
    catch {
      return null
    }
  }

  /** 写入字符串值（ttlSec <= 0 表示永不过期） */
  async set(key: string, value: string, ttlSec?: number): Promise<void> {
    const fullKey = this.prefixed(key)
    if (this.client) {
      if (ttlSec && ttlSec > 0)
        await this.client.set(fullKey, value, 'EX', ttlSec)
      else
        await this.client.set(fullKey, value)
      return
    }
    this.memoryStore.set(fullKey, {
      value,
      expiresAt: ttlSec && ttlSec > 0 ? Date.now() + ttlSec * 1000 : null,
    })
  }

  /** 写入 JSON 对象 */
  async setJson(key: string, value: unknown, ttlSec?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttlSec)
  }

  /** 删除一个或多个 Key */
  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0)
      return
    const fullKeys = keys.map(key => this.prefixed(key))
    if (this.client) {
      await this.client.del(...fullKeys)
      return
    }
    for (const fullKey of fullKeys) {
      this.memoryStore.delete(fullKey)
    }
  }

  /** 按前缀批量删除 Key（Redis 侧采用 SCAN 分批删除避免阻塞主线程） */
  async delByPrefix(prefix: string): Promise<number> {
    const fullPrefix = this.prefixed(prefix)
    if (this.client) {
      let cursor = '0'
      let deleted = 0
      do {
        const [nextCursor, matched] = await this.client.scan(cursor, 'MATCH', `${fullPrefix}*`, 'COUNT', 200)
        cursor = nextCursor
        if (matched.length > 0) {
          deleted += await this.client.del(...matched)
        }
      } while (cursor !== '0')
      return deleted
    }
    let deleted = 0
    for (const key of [...this.memoryStore.keys()]) {
      if (key.startsWith(fullPrefix)) {
        this.memoryStore.delete(key)
        deleted++
      }
    }
    return deleted
  }

  /** 固定时间窗原子自增（用于分布式限流） */
  async incrWithWindow(key: string, ttlMs: number): Promise<WindowIncrementResult> {
    const fullKey = this.prefixed(key)
    if (this.client) {
      const lua = `
        local current = redis.call('INCR', KEYS[1])
        if current == 1 then
          redis.call('PEXPIRE', KEYS[1], ARGV[1])
        end
        local ttl = redis.call('PTTL', KEYS[1])
        return {current, ttl}
      `
      const [count, pttl] = await this.client.eval(lua, 1, fullKey, ttlMs) as [number, number]
      return { count: Number(count), ttlMs: pttl > 0 ? Number(pttl) : ttlMs }
    }
    const now = Date.now()
    const existing = this.memoryWindows.get(fullKey)
    if (!existing || existing.expiresAt <= now) {
      this.memoryWindows.set(fullKey, { count: 1, expiresAt: now + ttlMs })
      return { count: 1, ttlMs }
    }
    existing.count += 1
    return { count: existing.count, ttlMs: Math.max(1, existing.expiresAt - now) }
  }

  /**
   * 尝试获取租户并发槽位（带 TTL 防死锁，用于限制单租户并发 AI 任务数）。
   * 返回 true 表示获取成功，false 表示已达并发上限。
   */
  async acquireConcurrencySlot(key: string, limit: number, slotId: string, ttlSec: number): Promise<boolean> {
    if (limit <= 0)
      return false
    const fullKey = this.prefixed(key)
    const now = Date.now()
    const expireAt = now + ttlSec * 1000
    if (this.client) {
      const lua = `
        redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
        local current = redis.call('ZCARD', KEYS[1])
        if current >= tonumber(ARGV[2]) then
          return 0
        end
        redis.call('ZADD', KEYS[1], ARGV[3], ARGV[4])
        redis.call('EXPIRE', KEYS[1], tonumber(ARGV[5]))
        return 1
      `
      const acquired = await this.client.eval(
        lua,
        1,
        fullKey,
        now,
        limit,
        expireAt,
        slotId,
        ttlSec + 60,
      ) as number
      return Number(acquired) === 1
    }
    const bucket = this.memorySemaphores.get(fullKey) ?? new Map<string, number>()
    for (const [id, exp] of bucket.entries()) {
      if (exp <= now)
        bucket.delete(id)
    }
    if (bucket.size >= limit && !bucket.has(slotId)) {
      this.memorySemaphores.set(fullKey, bucket)
      return false
    }
    bucket.set(slotId, expireAt)
    this.memorySemaphores.set(fullKey, bucket)
    return true
  }

  /** 释放租户并发槽位 */
  async releaseConcurrencySlot(key: string, slotId: string): Promise<void> {
    const fullKey = this.prefixed(key)
    if (this.client) {
      await this.client.zrem(fullKey, slotId)
      return
    }
    const bucket = this.memorySemaphores.get(fullKey)
    if (bucket) {
      bucket.delete(slotId)
      if (bucket.size === 0)
        this.memorySemaphores.delete(fullKey)
    }
  }

  /** 发布频道消息（供 Worker → API 跨实例推送 SSE 事件） */
  async publish(channel: string, payload: string): Promise<void> {
    const fullChannel = this.prefixed(channel)
    if (this.client) {
      await this.client.publish(fullChannel, payload)
      return
    }
    this.emitter.emit(fullChannel, payload)
  }

  /** 订阅频道消息，返回取消订阅函数 */
  async subscribe(channel: string, listener: (payload: string) => void): Promise<() => Promise<void>> {
    const fullChannel = this.prefixed(channel)
    if (this.client) {
      const sub = this.ensureSubscriber()
      if (!this.subscribedChannels.has(fullChannel)) {
        await sub.subscribe(fullChannel)
        this.subscribedChannels.add(fullChannel)
      }
      this.emitter.on(fullChannel, listener)
      return async () => {
        this.emitter.off(fullChannel, listener)
        if (this.emitter.listenerCount(fullChannel) === 0 && this.subscriber && this.subscribedChannels.has(fullChannel)) {
          this.subscribedChannels.delete(fullChannel)
          await this.subscriber.unsubscribe(fullChannel)
        }
      }
    }
    this.emitter.on(fullChannel, listener)
    return () => {
      this.emitter.off(fullChannel, listener)
      return Promise.resolve()
    }
  }

  /** 健康探测 */
  async ping(): Promise<'PONG' | 'MEMORY'> {
    if (!this.client)
      return 'MEMORY'
    const res = await this.client.ping()
    return res === 'PONG' ? 'PONG' : 'MEMORY'
  }

  private ensureSubscriber(): Redis {
    if (this.subscriber)
      return this.subscriber
    this.subscriber = new Redis(this.buildConnectionOptions())
    this.subscriber.on('message', (channel: string, message: string) => {
      this.emitter.emit(channel, message)
    })
    this.subscriber.on('error', (err) => {
      this.logger.error(`Redis 订阅连接异常：${err.message}`, err.stack)
    })
    return this.subscriber
  }

  private buildConnectionOptions(): RedisOptions {
    return {
      host: this.host,
      port: this.port,
      password: this.password || undefined,
      db: this.db,
      lazyConnect: false,
      maxRetriesPerRequest: 3,
    }
  }

  private prefixed(key: string): string {
    return `${this.keyPrefix}${key}`
  }
}
