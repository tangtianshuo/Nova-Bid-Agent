/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户级配置覆盖服务：支持租户内键值覆写、敏感配置 AES-256-GCM 静态加密与出参脱敏、Redis 缓存加速
 */

import { Injectable, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { RedisService } from '../../../common/redis/redis.service'
import { TenantConfigEntity } from '../entities/tenant-config.entity'
import type { TenantConfigUpsertDto, TenantConfigVo } from './dto/tenant-config.dto'

const SECRET_ENVELOPE_PREFIX = 'aes-256-gcm:'
const MASKED_SECRET_VALUE: Record<string, unknown> = { masked: '******' }

@Injectable()
export class TenantConfigService {
  private readonly encryptionKey: Buffer

  constructor(
    @InjectRepository(TenantConfigEntity)
    private readonly configRepo: Repository<TenantConfigEntity>,
    private readonly configService: ConfigService,
    @Optional()
    private readonly redisService?: RedisService,
  ) {
    const rawSecret = this.configService.get<string>('jwt.secret') ?? 'nova-bid-tenant-config-fallback'
    this.encryptionKey = createHash('sha256').update(rawSecret).digest()
  }

  /** 查询当前租户全部配置项（敏感项自动脱敏） */
  async list(tenantId: string = requestContext.getTenantIdOrPlatform()): Promise<TenantConfigVo[]> {
    const rows = await this.configRepo.find({
      where: { tenantId },
      order: { configKey: 'ASC' },
    })
    return rows.map(row => this.toVo(row))
  }

  /** 新增或更新租户配置（isSecret=true 自动 AES-256-GCM 加密落库） */
  async upsert(
    dto: TenantConfigUpsertDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<TenantConfigVo> {
    const isSecret = dto.isSecret ?? false
    const storedValue = isSecret
      ? { __enc: this.encryptJson(dto.configValue) }
      : dto.configValue

    let entity = await this.configRepo.findOne({
      where: { tenantId, configKey: dto.configKey },
    })
    if (entity) {
      entity.configValue = storedValue
      entity.isSecret = isSecret
      entity.remark = dto.remark ?? entity.remark
    }
    else {
      entity = this.configRepo.create({
        tenantId,
        configKey: dto.configKey,
        configValue: storedValue,
        isSecret,
        remark: dto.remark ?? null,
      })
    }

    const saved = await this.configRepo.save(entity)
    await this.redisService?.del(this.cacheKey(tenantId, dto.configKey))
    return this.toVo(saved)
  }

  /** 删除指定租户配置项 */
  async remove(
    configKey: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<void> {
    const entity = await this.configRepo.findOne({ where: { tenantId, configKey } })
    if (!entity)
      return
    await this.configRepo.softRemove(entity)
    await this.redisService?.del(this.cacheKey(tenantId, configKey))
  }

  /**
   * 后端内部读取解密后的租户配置值（不对外暴露；支持 Redis 缓存）
   */
  async getDecryptedValue<T extends Record<string, unknown> = Record<string, unknown>>(
    tenantId: string,
    configKey: string,
  ): Promise<T | null> {
    if (this.redisService) {
      const cached = await this.redisService.getJson<{ exists: boolean, value: T | null }>(
        this.cacheKey(tenantId, configKey),
      )
      if (cached)
        return cached.exists ? cached.value : null
    }

    const entity = await this.configRepo.findOne({ where: { tenantId, configKey } })
    if (!entity) {
      await this.redisService?.setJson(this.cacheKey(tenantId, configKey), { exists: false, value: null }, 300)
      return null
    }

    const encVal = typeof entity.configValue.__enc === 'string' ? entity.configValue.__enc : ''
    const resolved = entity.isSecret
      ? this.decryptJson<T>(encVal)
      : (entity.configValue as T)

    await this.redisService?.setJson(this.cacheKey(tenantId, configKey), { exists: true, value: resolved }, 300)
    return resolved
  }

  private encryptJson(value: Record<string, unknown>): string {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv)
    const plain = Buffer.from(JSON.stringify(value), 'utf8')
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])
    const tag = cipher.getAuthTag()
    return `${SECRET_ENVELOPE_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
  }

  private decryptJson<T>(envelope: string): T {
    if (!envelope.startsWith(SECRET_ENVELOPE_PREFIX))
      throw new Error('非法的加密配置信封格式')
    const parts = envelope.slice(SECRET_ENVELOPE_PREFIX.length).split(':')
    if (parts.length !== 3)
      throw new Error('加密配置格式损坏')
    const [ivB64, tagB64, cipherB64] = parts
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      Buffer.from(ivB64, 'base64'),
    )
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherB64, 'base64')),
      decipher.final(),
    ])
    return JSON.parse(decrypted.toString('utf8')) as T
  }

  private cacheKey(tenantId: string, configKey: string): string {
    return `tcfg:${tenantId}:${configKey}`
  }

  private toVo(entity: TenantConfigEntity): TenantConfigVo {
    return {
      id: entity.id,
      configKey: entity.configKey,
      configValue: entity.isSecret ? MASKED_SECRET_VALUE : entity.configValue,
      isSecret: entity.isSecret,
      remark: entity.remark,
      updateTime: entity.updateTime,
    }
  }
}
