/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 基于 RedisService 的分布式限流存储器：实现 @nestjs/throttler 的 ThrottlerStorage 接口，支持多实例共享计数
 */

import { Injectable } from '@nestjs/common'
import type { ThrottlerStorage } from '@nestjs/throttler'
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface'

import { RedisService } from '../redis/redis.service'

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redisService: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const windowKey = `throttle:${throttlerName}:${key}`
    const { count, ttlMs } = await this.redisService.incrWithWindow(windowKey, ttl)
    const isBlocked = count > limit
    return {
      totalHits: count,
      timeToExpire: Math.ceil(ttlMs / 1000),
      isBlocked,
      timeToBlockExpire: isBlocked ? Math.ceil((blockDuration > 0 ? blockDuration : ttlMs) / 1000) : 0,
    }
  }
}
