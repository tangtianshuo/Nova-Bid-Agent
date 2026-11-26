/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 认证与权限热缓存服务：缓存启用用户快照、租户基础态与用户权限码，变更时精准失效以兼顾性能与即时生效语义
 */

import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { RedisService } from './redis.service'
import type { ResolvedTenant } from '../interfaces/tenant-resolver.interface'

/** 缓存中的活跃用户最小安全快照（严禁缓存口令哈希） */
export interface CachedActiveUser {
  id: string
  username: string
  nickname: string
  status: boolean
  tenantId: string
  deptId: string | null
}

@Injectable()
export class AuthCacheService {
  private readonly logger = new Logger(AuthCacheService.name)
  private readonly enabled: boolean
  private readonly ttlSec: number

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {
    this.enabled = this.configService.get<boolean>('authCache.enabled') ?? false
    this.ttlSec = this.configService.get<number>('authCache.ttlSec') ?? 300
  }

  isEnabled(): boolean {
    return this.enabled
  }

  async getActiveUser(userId: string): Promise<CachedActiveUser | null | undefined> {
    if (!this.enabled)
      return undefined
    try {
      const cached = await this.redisService.getJson<{ exists: boolean, data: CachedActiveUser | null }>(
        this.userKey(userId),
      )
      if (!cached)
        return undefined
      return cached.exists ? cached.data : null
    }
    catch (err) {
      this.logger.warn(`读取用户缓存失败，自动回源数据库：${(err as Error).message}`)
      return undefined
    }
  }

  async setActiveUser(userId: string, user: CachedActiveUser | null): Promise<void> {
    if (!this.enabled)
      return
    try {
      await this.redisService.setJson(
        this.userKey(userId),
        { exists: user !== null, data: user },
        this.ttlSec,
      )
    }
    catch (err) {
      this.logger.warn(`写入用户缓存失败：${(err as Error).message}`)
    }
  }

  async invalidateUser(userId: string, tenantId?: string): Promise<void> {
    if (!this.enabled)
      return
    try {
      await this.redisService.del(this.userKey(userId))
      if (tenantId)
        await this.redisService.del(this.permKey(userId, tenantId))
      else
        await this.redisService.delByPrefix(`auth:perm:`)
    }
    catch (err) {
      this.logger.warn(`失效用户缓存失败：${(err as Error).message}`)
    }
  }

  async getTenant(tenantId: string): Promise<ResolvedTenant | null | undefined> {
    if (!this.enabled)
      return undefined
    try {
      const cached = await this.redisService.getJson<{ exists: boolean, data: ResolvedTenant | null }>(
        this.tenantKey(tenantId),
      )
      if (!cached)
        return undefined
      return cached.exists ? cached.data : null
    }
    catch (err) {
      this.logger.warn(`读取租户缓存失败，自动回源数据库：${(err as Error).message}`)
      return undefined
    }
  }

  async setTenant(tenantId: string, tenant: ResolvedTenant | null): Promise<void> {
    if (!this.enabled)
      return
    try {
      await this.redisService.setJson(
        this.tenantKey(tenantId),
        { exists: tenant !== null, data: tenant },
        this.ttlSec,
      )
    }
    catch (err) {
      this.logger.warn(`写入租户缓存失败：${(err as Error).message}`)
    }
  }

  async invalidateTenant(tenantId: string): Promise<void> {
    if (!this.enabled)
      return
    try {
      await this.redisService.del(this.tenantKey(tenantId))
      await this.invalidateTenantPermissions(tenantId)
    }
    catch (err) {
      this.logger.warn(`失效租户缓存失败：${(err as Error).message}`)
    }
  }

  async getUserPermissions(userId: string, tenantId: string): Promise<string[] | undefined> {
    if (!this.enabled)
      return undefined
    try {
      const cached = await this.redisService.getJson<string[]>(this.permKey(userId, tenantId))
      return cached ?? undefined
    }
    catch (err) {
      this.logger.warn(`读取权限缓存失败，自动回源数据库：${(err as Error).message}`)
      return undefined
    }
  }

  async setUserPermissions(userId: string, tenantId: string, codes: string[]): Promise<void> {
    if (!this.enabled)
      return
    try {
      await this.redisService.setJson(this.permKey(userId, tenantId), codes, this.ttlSec)
    }
    catch (err) {
      this.logger.warn(`写入权限缓存失败：${(err as Error).message}`)
    }
  }

  /** 角色更新/删除/重配权限后批量失效该租户下所有用户的权限缓存（严格按租户隔离，不影响其他租户） */
  async invalidateTenantPermissions(tenantId: string): Promise<void> {
    if (!this.enabled)
      return
    try {
      await this.redisService.delByPrefix(`auth:perm:${tenantId}:`)
    }
    catch (err) {
      this.logger.warn(`失效租户权限缓存失败：${(err as Error).message}`)
    }
  }

  private userKey(userId: string): string {
    return `auth:user:${userId}`
  }

  private tenantKey(tenantId: string): string {
    return `auth:tenant:${tenantId}`
  }

  private permKey(userId: string, tenantId: string): string {
    return `auth:perm:${tenantId}:${userId}`
  }
}
