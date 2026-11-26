import { afterEach, describe, expect, it, jest } from '@jest/globals'
import type { ConfigService } from '@nestjs/config'
import type { Repository } from 'typeorm'

import { TenantConfigService } from './tenant-config.service'
import { RedisService } from '../../../common/redis/redis.service'
import { TenantConfigEntity } from '../entities/tenant-config.entity'

describe('TenantConfigService（租户级配置覆盖与 AES-256-GCM 敏感加密）', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111'
  const tenantB = '22222222-2222-4222-8222-222222222222'
  let redis: RedisService

  afterEach(async () => {
    await redis?.onModuleDestroy()
  })

  function buildService() {
    const cfg = {
      get: <T>(key: string) => ({
        env: 'test',
        'jwt.secret': 'unit-test-secret-key-32bytes-min',
        'redis.enabled': false,
        'redis.keyPrefix': 'nb:',
      }[key] as T),
    } as unknown as ConfigService

    redis = new RedisService(cfg)
    redis.onModuleInit()

    const store = new Map<string, TenantConfigEntity>()
    const keyOf = (t: string, k: string) => `${t}:${k}`

    const repo = {
      create: jest.fn((partial: Partial<TenantConfigEntity>) => Object.assign(new TenantConfigEntity(), partial)),
      save: jest.fn((entity: TenantConfigEntity) => {
        if (!entity.id)
          entity.id = `cfg-${store.size + 1}`
        entity.updateTime = new Date()
        store.set(keyOf(entity.tenantId, entity.configKey), entity)
        return Promise.resolve(entity)
      }),
      findOne: jest.fn((opts: { where: { tenantId: string, configKey: string } }) => {
        const item = store.get(keyOf(opts.where.tenantId, opts.where.configKey))
        return Promise.resolve(item && !item.deletedAt ? item : null)
      }),
      find: jest.fn((opts: { where: { tenantId: string } }) => {
        return Promise.resolve(
          [...store.values()].filter(i => i.tenantId === opts.where.tenantId && !i.deletedAt),
        )
      }),
      softRemove: jest.fn((entity: TenantConfigEntity) => {
        entity.deletedAt = new Date()
        return Promise.resolve(entity)
      }),
    } as unknown as Repository<TenantConfigEntity>

    const service = new TenantConfigService(repo, cfg, redis)
    return { service, store }
  }

  it('敏感配置以 AES-256-GCM 密文落库、列表出参脱敏，内部可精准解密且租户间完全隔离', async () => {
    const { service, store } = buildService()

    // 写入租户 A 的敏感 Webhook 密钥与普通审批配置
    const secretVo = await service.upsert({
      configKey: 'ai.byok.openai',
      configValue: { apiKey: 'sk-live-secret-abc123' },
      isSecret: true,
      remark: '租户自带模型密钥',
    }, tenantA)

    expect(secretVo.configValue).toEqual({ masked: '******' })

    // 校验底层落库绝无明文
    const rawStored = store.get(`${tenantA}:ai.byok.openai`)!
    expect(JSON.stringify(rawStored.configValue)).not.toContain('sk-live-secret-abc123')
    expect(String(rawStored.configValue.__enc)).toMatch(/^aes-256-gcm:/)

    // 后端内部可无损解密
    const decrypted = await service.getDecryptedValue<{ apiKey: string }>(tenantA, 'ai.byok.openai')
    expect(decrypted).toEqual({ apiKey: 'sk-live-secret-abc123' })

    // 租户 B 读取不到租户 A 的配置
    expect(await service.getDecryptedValue(tenantB, 'ai.byok.openai')).toBeNull()
    expect(await service.list(tenantB)).toEqual([])
  })
})
