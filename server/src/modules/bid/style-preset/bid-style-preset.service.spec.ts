import { describe, expect, it } from '@jest/globals'

import { requestContext } from '../../../common/context/request-context'
import { DEFAULT_BID_STYLE_CONFIG } from '../bid.constants'
import type { BidStylePresetEntity } from '../entities/bid-style-preset.entity'
import { BidErrorCode } from '../error-codes'
import { BidStylePresetService } from './bid-style-preset.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'
const TENANT_B = '00000000-0000-4000-8000-0000000000b1'

type PresetRow = Partial<BidStylePresetEntity> & { id: string, tenantId: string }

function matches(row: unknown, where: Record<string, unknown> | undefined): boolean {
  if (!where)
    return true
  const rec = row as Record<string, unknown>
  return Object.entries(where).every(([key, value]) => {
    if (value !== null && typeof value === 'object' && 'type' in (value as Record<string, unknown>)) {
      const op = value as { type: string, value: unknown }
      if (op.type === 'not')
        return rec[key] !== op.value
    }
    return rec[key] === value
  })
}

function makeService(initial: PresetRow[] = []) {
  const rows: PresetRow[] = initial.map(r => ({ ...r }))
  let seq = 1
  const repo = {
    find: ({ where }: { where?: Record<string, unknown> } = {}) =>
      Promise.resolve(rows.filter(r => matches(r, where))),
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(rows.find(r => matches(r, where)) ?? null),
    create: (data: Partial<BidStylePresetEntity>) => ({ ...data }),
    save: (entity: PresetRow) => {
      entity.id ??= `preset-${seq++}`
      entity.createTime ??= new Date('2026-11-27T00:00:00.000Z')
      entity.updateTime = new Date('2026-11-27T00:00:00.000Z')
      const idx = rows.findIndex(r => r.id === entity.id)
      if (idx >= 0)
        rows[idx] = entity
      else
        rows.push(entity)
      return Promise.resolve(entity)
    },
    update: (where: Record<string, unknown>, patch: Partial<BidStylePresetEntity>) => {
      for (const row of rows) {
        if (matches(row, where))
          Object.assign(row, patch)
      }
      return Promise.resolve({ affected: 1 })
    },
    softRemove: (entity: PresetRow) => {
      const idx = rows.findIndex(r => r.id === entity.id)
      if (idx >= 0)
        rows.splice(idx, 1)
      return Promise.resolve(entity)
    },
  }
  return { service: new BidStylePresetService(repo as never), rows }
}

describe('BidStylePresetService 暗标样式方案库', () => {
  it('创建同名样式方案时抛出 STYLE_PRESET_NAME_DUPLICATE', async () => {
    const { service } = makeService()
    await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({ name: '国标暗标方案' }))

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.create({ name: '国标暗标方案' })),
    ).rejects.toMatchObject({ code: BidErrorCode.STYLE_PRESET_NAME_DUPLICATE.code })
  })

  it('创建或更新样式方案并设为默认时清除同租户其他方案的 isDefault 标记', async () => {
    const { service, rows } = makeService()
    const first = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({ name: '方案1', isDefault: true }))
    const second = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({ name: '方案2', isDefault: true }))

    expect(rows.find(r => r.id === first.id)?.isDefault).toBe(false)
    expect(rows.find(r => r.id === second.id)?.isDefault).toBe(true)

    await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.update({ id: first.id, name: '方案1', isDefault: true }))

    expect(rows.find(r => r.id === first.id)?.isDefault).toBe(true)
    expect(rows.find(r => r.id === second.id)?.isDefault).toBe(false)
  })

  it('更新或删除跨租户样式方案时抛出 STYLE_PRESET_NOT_EXISTS', async () => {
    const { service } = makeService([
      { id: 'preset-b', tenantId: TENANT_B, name: '乙方案', isDefault: false, styleConfig: DEFAULT_BID_STYLE_CONFIG },
    ])

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.update({ id: 'preset-b', name: '篡改' })),
    ).rejects.toMatchObject({ code: BidErrorCode.STYLE_PRESET_NOT_EXISTS.code })

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.remove('preset-b')),
    ).rejects.toMatchObject({ code: BidErrorCode.STYLE_PRESET_NOT_EXISTS.code })
  })

  it('创建时自动通过 mergeBidStyleConfig 补全缺失排版字段', async () => {
    const { service } = makeService()
    const created = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({ name: '精简暗标', styleConfig: { darkBidMode: true, stripSpaces: true } }))

    expect(created.styleConfig.darkBidMode).toBe(true)
    expect(created.styleConfig.stripSpaces).toBe(true)
    expect(created.styleConfig.bodyFont).toBe(DEFAULT_BID_STYLE_CONFIG.bodyFont)
    expect(created.styleConfig.marginMm).toEqual(DEFAULT_BID_STYLE_CONFIG.marginMm)
  })
})
