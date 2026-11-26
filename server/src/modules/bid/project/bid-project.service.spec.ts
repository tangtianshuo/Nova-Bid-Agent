import { describe, expect, it, jest } from '@jest/globals'

import { requestContext } from '../../../common/context/request-context'
import type { BidProjectEntity } from '../entities/bid-project.entity'
import { BidErrorCode } from '../error-codes'
import { BID_OUTLINE_CREDIT_COST, BidProjectService } from './bid-project.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'
const TENANT_B = '00000000-0000-4000-8000-0000000000b1'

type ProjectRow = Partial<BidProjectEntity> & { id: string, tenantId: string }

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

function makeService(options: { projects?: ProjectRow[], featureExport?: boolean } = {}) {
  const projects: ProjectRow[] = (options.projects ?? []).map(row => ({ ...row }))
  let seq = 1
  const projectRepo = {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(projects.find(item => matches(item, where)) ?? null),
    findAndCount: ({ where }: { where: Record<string, unknown> }) => {
      const matched = projects.filter(item => matches(item, where))
      return Promise.resolve([matched, matched.length] as [ProjectRow[], number])
    },
    create: (data: Partial<BidProjectEntity>) => ({ ...data }),
    save: (entity: ProjectRow) => {
      entity.id ??= `proj-${seq++}`
      if (!projects.some(p => p.id === entity.id))
        projects.push(entity)
      return Promise.resolve(entity)
    },
    softRemove: (entity: ProjectRow) => {
      const idx = projects.findIndex(p => p.id === entity.id)
      if (idx >= 0)
        projects.splice(idx, 1)
      return Promise.resolve(entity)
    },
  }
  const creditService = {
    consume: jest.fn(() => Promise.resolve({
      transactionId: 'tx-1',
      periodBalance: 90,
      bonusBalance: 0,
      totalBalance: 90,
      periodDelta: -BID_OUTLINE_CREDIT_COST,
      bonusDelta: 0,
    })),
    refund: jest.fn(() => Promise.resolve({
      transactionId: 'tx-2',
      periodBalance: 100,
      bonusBalance: 0,
      totalBalance: 100,
      periodDelta: BID_OUTLINE_CREDIT_COST,
      bonusDelta: 0,
    })),
  }
  const entitlementService = {
    hasFeature: jest.fn(() => Promise.resolve(options.featureExport ?? true)),
  }
  const service = new BidProjectService(projectRepo as never, creditService as never, entitlementService as never)
  return { service, projects, creditService, entitlementService }
}

describe('BidProjectService 多租户隔离与积分闭环', () => {
  it('不同租户可创建相同项目编号，同租户重复编号应抛 PROJECT_CODE_DUPLICATE', async () => {
    const { service } = makeService()
    const idA = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.create({ projectCode: 'BID-2026-001', title: '甲企业标书', customerName: '市政中心', budget: 500 }))
    const idB = await requestContext.run({ tenantId: TENANT_B, userTenantId: TENANT_B, isPlatformAdmin: false }, () =>
      service.create({ projectCode: 'BID-2026-001', title: '乙企业标书', customerName: '能源集团', budget: 800 }))

    expect(idA).not.toBe(idB)

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.create({ projectCode: 'BID-2026-001', title: '甲企业重复编号', customerName: '市政中心', budget: 100 })),
    ).rejects.toMatchObject({ code: BidErrorCode.PROJECT_CODE_DUPLICATE.code })
  })

  it('跨租户单查标书项目应抛 PROJECT_NOT_EXISTS（400100000）', async () => {
    const { service } = makeService({
      projects: [{ id: 'p-b', tenantId: TENANT_B, projectCode: 'BID-B', title: '乙标书', customerName: 'B公司', budget: 200, status: 'draft', aiRunCount: 0 }],
    })
    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.get('p-b')),
    ).rejects.toMatchObject({ code: BidErrorCode.PROJECT_NOT_EXISTS.code })
  })

  it('AI 生成大纲成功应预扣 10 积分，simulateFail=true 时应自动原路退还并抛 AI_GENERATE_FAILED', async () => {
    const { service, creditService } = makeService({
      projects: [{ id: 'p-a', tenantId: TENANT_A, projectCode: 'BID-A', title: '甲标书', customerName: 'A公司', budget: 300, status: 'draft', aiRunCount: 0 }],
    })

    const ok = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.generateOutline('p-a', 'u-a', { simulateFail: false }))
    expect(ok.creditsCharged).toBe(BID_OUTLINE_CREDIT_COST)
    expect(ok.project.status).toBe('completed')
    expect(ok.project.aiRunCount).toBe(1)
    expect(creditService.consume).toHaveBeenCalledTimes(1)
    expect(creditService.refund).not.toHaveBeenCalled()

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.generateOutline('p-a', 'u-a', { simulateFail: true })),
    ).rejects.toMatchObject({ code: BidErrorCode.AI_GENERATE_FAILED.code })
    expect(creditService.refund).toHaveBeenCalledTimes(1)
  })

  it('套餐未开启 featureExport 时导出应抛 FEATURE_EXPORT_DISABLED', async () => {
    const { service } = makeService({
      featureExport: false,
      projects: [{ id: 'p-a', tenantId: TENANT_A, projectCode: 'BID-A', title: '甲标书', customerName: 'A公司', budget: 300, status: 'draft', aiRunCount: 0 }],
    })
    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.exportMarkdown('p-a')),
    ).rejects.toMatchObject({ code: BidErrorCode.FEATURE_EXPORT_DISABLED.code })
  })
})
