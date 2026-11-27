import { describe, expect, it } from '@jest/globals'

import { requestContext } from '../../../common/context/request-context'
import type { KbDocumentEntity } from '../../kb/entities/kb-document.entity'
import type { KbProductEntity } from '../../kb/entities/kb-product.entity'
import { DEFAULT_BID_STYLE_CONFIG } from '../bid.constants'
import type { BidProjectEntity } from '../entities/bid-project.entity'
import type { BidProposalEntity } from '../entities/bid-proposal.entity'
import type { BidStylePresetEntity } from '../entities/bid-style-preset.entity'
import { BidErrorCode } from '../error-codes'
import { BidProposalService } from './bid-proposal.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'
const TENANT_B = '00000000-0000-4000-8000-0000000000b1'
const PROJ_A = '00000000-0000-4000-8000-000000000101'
const PRESET_A = '00000000-0000-4000-8000-000000000201'
const DOC_A = '00000000-0000-4000-8000-000000000301'
const DOC_B = '00000000-0000-4000-8000-000000000302'
const PROD_B = '00000000-0000-4000-8000-000000000402'

function matches(row: unknown, where: Record<string, unknown> | undefined): boolean {
  if (!where)
    return true
  const rec = row as Record<string, unknown>
  return Object.entries(where).every(([key, value]) => {
    if (value !== null && typeof value === 'object' && 'type' in (value as Record<string, unknown>)) {
      const op = value as { type: string, value: unknown }
      if (op.type === 'in' && Array.isArray(op.value))
        return op.value.includes(rec[key])
    }
    return rec[key] === value
  })
}

function makeService(options: {
  projects?: Partial<BidProjectEntity>[]
  proposals?: Partial<BidProposalEntity>[]
  presets?: Partial<BidStylePresetEntity>[]
  kbDocs?: Partial<KbDocumentEntity>[]
  kbProducts?: Partial<KbProductEntity>[]
} = {}) {
  const projects = (options.projects ?? [
    { id: PROJ_A, tenantId: TENANT_A, deptId: 'dept-1', projectCode: 'BID-1', title: '高标准农田', customerName: '市政', budget: 500, status: 'draft', aiRunCount: 0 },
  ]).map(r => ({ ...r }))
  const proposals = (options.proposals ?? []).map(r => ({ ...r }))
  const presets = (options.presets ?? []).map(r => ({ ...r }))
  const kbDocs = (options.kbDocs ?? []).map(r => ({ ...r }))
  const kbProducts = (options.kbProducts ?? []).map(r => ({ ...r }))

  let seq = 1
  const projectRepo = {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(projects.find(r => matches(r, where)) ?? null),
  }
  const proposalRepo = {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(proposals.find(r => matches(r, where)) ?? null),
    count: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(proposals.filter(r => matches(r, where)).length),
    create: (data: Partial<BidProposalEntity>) => ({ ...data }),
    save: (entity: Partial<BidProposalEntity>) => {
      entity.id ??= `prop-${seq++}`
      entity.createTime ??= new Date('2026-11-27T00:00:00.000Z')
      entity.updateTime = new Date('2026-11-27T00:00:00.000Z')
      const idx = proposals.findIndex(r => r.id === entity.id)
      if (idx >= 0)
        proposals[idx] = entity
      else
        proposals.push(entity)
      return Promise.resolve(entity)
    },
    softRemove: (entity: Partial<BidProposalEntity>) => {
      const idx = proposals.findIndex(r => r.id === entity.id)
      if (idx >= 0)
        proposals.splice(idx, 1)
      return Promise.resolve(entity)
    },
  }
  const presetRepo = {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(presets.find(r => matches(r, where)) ?? null),
  }
  const kbDocRepo = {
    find: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(kbDocs.filter(r => matches(r, where))),
  }
  const kbProdRepo = {
    find: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(kbProducts.filter(r => matches(r, where))),
  }

  const service = new BidProposalService(
    proposalRepo as never,
    projectRepo as never,
    presetRepo as never,
    kbDocRepo as never,
    kbProdRepo as never,
  )
  return { service, proposals }
}

describe('BidProposalService 投标方案多方案管理', () => {
  it('项目首次创建方案自动标记 isPrimary=true，二次创建或 clone 强制 isPrimary=false', async () => {
    const { service } = makeService()
    const first = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({ projectId: PROJ_A, name: '技术标首案', targetPages: 200 }))
    const second = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({ projectId: PROJ_A, name: '备选方案', targetPages: 100 }))
    const cloned = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.clone(first.id))

    expect(first.isPrimary).toBe(true)
    expect(second.isPrimary).toBe(false)
    expect(cloned.isPrimary).toBe(false)
    expect(cloned.name).toBe('技术标首案-副本')
  })

  it('create/update 传入跨租户 linkedKbDocIds 或 linkedKbProductIds 时抛出 PROPOSAL_KB_ASSET_FORBIDDEN', async () => {
    const { service } = makeService({
      kbDocs: [{ id: DOC_A, tenantId: TENANT_A }, { id: DOC_B, tenantId: TENANT_B }],
      kbProducts: [{ id: PROD_B, tenantId: TENANT_B }],
    })

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.create({ projectId: PROJ_A, name: '非法引用文档', linkedKbDocIds: [DOC_B] })),
    ).rejects.toMatchObject({ code: BidErrorCode.PROPOSAL_KB_ASSET_FORBIDDEN.code })

    const created = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({ projectId: PROJ_A, name: '正常方案', linkedKbDocIds: [DOC_A] }))

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.update(created.id, { linkedKbProductIds: [PROD_B] })),
    ).rejects.toMatchObject({ code: BidErrorCode.PROPOSAL_KB_ASSET_FORBIDDEN.code })
  })

  it('clone 完整复制样式配置与关联素材但重置 stage=step1_setup 与 progressPercent=0', async () => {
    const { service } = makeService({
      kbDocs: [{ id: DOC_A, tenantId: TENANT_A }],
    })
    const src = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({
        projectId: PROJ_A,
        name: '高分暗标',
        targetPages: 500,
        styleConfig: { darkBidMode: true, bwImages: true },
        linkedKbDocIds: [DOC_A],
      }))
    await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.update(src.id, { stage: 'step2_requirements' }))

    const cloned = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.clone(src.id, { name: '再写一份500页' }))

    expect(cloned.name).toBe('再写一份500页')
    expect(cloned.targetPages).toBe(500)
    expect(cloned.styleConfig.darkBidMode).toBe(true)
    expect(cloned.linkedKbDocIds).toEqual([DOC_A])
    expect(cloned.stage).toBe('step1_setup')
    expect(cloned.progressPercent).toBe(0)
    expect(cloned.totalWords).toBe(0)
  })

  it('get 跨租户访问时抛出 PROPOSAL_NOT_EXISTS', async () => {
    const { service } = makeService({
      proposals: [{ id: 'prop-b', tenantId: TENANT_B, projectId: 'proj-b', name: '乙方案', styleConfig: DEFAULT_BID_STYLE_CONFIG }],
    })
    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.get('prop-b')),
    ).rejects.toMatchObject({ code: BidErrorCode.PROPOSAL_NOT_EXISTS.code })
  })

  it('create 未传 targetWords 时按 targetPages * 500 自动推算，传 stylePresetId 时以预设样式为基线合并', async () => {
    const { service } = makeService({
      presets: [{
        id: PRESET_A,
        tenantId: TENANT_A,
        name: '暗标预设',
        isDefault: true,
        styleConfig: { ...DEFAULT_BID_STYLE_CONFIG, darkBidMode: true, stripSpaces: true },
      }],
    })
    const created = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({
        projectId: PROJ_A,
        name: '预设驱动方案',
        targetPages: 120,
        stylePresetId: PRESET_A,
        styleConfig: { bwImages: true },
      }))

    expect(created.targetWords).toBe(60000)
    expect(created.styleConfig.darkBidMode).toBe(true)
    expect(created.styleConfig.stripSpaces).toBe(true)
    expect(created.styleConfig.bwImages).toBe(true)
  })
})
