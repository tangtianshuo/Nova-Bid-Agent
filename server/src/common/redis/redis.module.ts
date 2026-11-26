/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 全局 Redis 与热缓存基础设施模块：导出 RedisService 与 AuthCacheService 供全应用共享
 */

import { Global, Module } from '@nestjs/common'

import { AuthCacheService } from './auth-cache.service'
import { RedisService } from './redis.service'

@Global()
@Module({
  providers: [RedisService, AuthCacheService],
  exports: [RedisService, AuthCacheService],
})
export class RedisModule {}
