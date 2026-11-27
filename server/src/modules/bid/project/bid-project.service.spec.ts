import { describe, expect, it, jest } from '@jest/globals'

import { requestContext } from '../../../common/context/request-context'
import type { FileAssetEntity } from '../../infra/entities/file-asset.entity'
import { BID_TASK_TYPES } from '../bid.constants'
import type { BidProjectEntity } from '../entities/bid-project.entity'
import type { BidProposalEntity } from '../entities/bid-proposal.entity'
import { BidErrorCode } from '../error-codes'
import { BID_OUTLINE_CREDIT_COST, BidProjectService } from './bid-project.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'
const TENANT_B = '00000000-0000-4000-8000-0000000000b1'
const FILE_A1 = '00000000-0000-4000-8000-0000000000f1'
const FILE_B1 = '00000000-0000-4000-8000-0000000000f2'

type ProjectRow = Partial<BidProjectEntity> & { id: string, tenantId: string }
type ProposalRow = Partial<BidProposalEntity> & { id: string, tenantId: string, projectId: string }
type FileRow = Partial<FileAssetEntity> & { id: string, tenantId: string, status: string }

function matches(row: unknown, where: Record<string, unknown> | undefined): boolean {
  if (!where)
    return true
  const rec = row as Record<string, unknown>
  return Object.entries(where).every(([key, value]) => {
    if (value !== null && typeof value === 'object' && 'type' in (value as Record<string, unknown>)) {
      const op = value as { type: string, value: unknown }
      if (op.type === 'not')
        return rec[key] !== op.value
      if (op.type === 'in' && Array.isArray(op.value))
        return op.value.includes(rec[key])
    }
    return rec[key] === value
  })
}

function makeService(options: {
  projects?: ProjectRow[]
  proposals?: ProposalRow[]
  files?: FileRow[]
  featureExport?: boolean
} = {}) {
  const projects: ProjectRow[] = (options.projects ?? []).map(row => ({ ...row }))
  const proposals: ProposalRow[] = (options.proposals ?? []).map(row => ({ ...row }))
  const files: FileRow[] = (options.files ?? []).map(row => ({ ...row }))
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
  const proposalRepo = {
    find: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(proposals.filter(item => matches(item, where))),
  }
  const fileAssetRepo = {
    find: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(files.filter(item => matches(item, where))),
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
  const storageService = {
    presignDownload: jest.fn((fileId: string) => Promise.resolve({
      fileId,
      originalName: '招标文件.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      downloadUrl: `https://oss.example/${fileId}`,
      expiresIn: 900,
    })),
  }
  const taskService = {
    submit: jest.fn(() => Promise.resolve({ id: 'task-parse-1', status: 'pending' })),
  }
  const service = new BidProjectService(
    projectRepo as never,
    creditService as never,
    entitlementService as never,
    undefined,
    proposalRepo as never,
    fileAssetRepo as never,
    storageService as never,
    taskService as never,
  )
  return { service, projects, creditService, entitlementService, storageService, taskService }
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

  it('getPage 聚合返回每个项目下属 proposals 列表', async () => {
    const { service } = makeService({
      projects: [{ id: 'p-a', tenantId: TENANT_A, projectCode: 'BID-A', title: '甲标书', customerName: 'A公司', budget: 300, status: 'draft', aiRunCount: 0 }],
      proposals: [
        { id: 'prop-1', tenantId: TENANT_A, projectId: 'p-a', name: '技术标首案', isPrimary: true, targetPages: 200, targetWords: 100000, stage: 'step1_setup', progressPercent: 25, totalWords: 0, updateTime: new Date('2026-11-27T00:00:00.000Z') },
        { id: 'prop-2', tenantId: TENANT_A, projectId: 'p-a', name: '精简版', isPrimary: false, targetPages: 100, targetWords: 50000, stage: 'step2_requirements', progressPercent: 40, totalWords: 0, updateTime: new Date('2026-11-27T01:00:00.000Z') },
      ],
    })
    const page = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.getPage({ pageNo: 1, pageSize: 10 }))

    expect(page.list).toHaveLength(1)
    expect(page.list[0].proposals).toHaveLength(2)
    expect(page.list[0].proposals?.[0].isPrimary).toBe(true)
  })

  it('update 传入跨租户 fileAssetId 时抛出 PROPOSAL_FILE_ASSET_FORBIDDEN', async () => {
    const { service } = makeService({
      projects: [{ id: 'p-a', tenantId: TENANT_A, projectCode: 'BID-A', title: '甲标书', customerName: 'A公司', budget: 300, status: 'draft', aiRunCount: 0 }],
      files: [{ id: FILE_B1, tenantId: TENANT_B, status: 'ready' }],
    })
    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.update({
          id: 'p-a',
          projectCode: 'BID-A',
          title: '甲标书',
          customerName: 'A公司',
          budget: 300,
          tenderFileIds: [FILE_B1],
        })),
    ).rejects.toMatchObject({ code: BidErrorCode.PROPOSAL_FILE_ASSET_FORBIDDEN.code })
  })

  it('parseTender 在项目未上传任何文件时抛出 TENDER_FILES_REQUIRED', async () => {
    const { service } = makeService({
      projects: [{ id: 'p-a', tenantId: TENANT_A, projectCode: 'BID-A', title: '甲标书', customerName: 'A公司', budget: 300, status: 'draft', aiRunCount: 0, tenderFileIds: [], boqFileIds: [], drawingFileIds: [], parseStatus: 'none' }],
    })
    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.parseTender('p-a', 'u-a', {})),
    ).rejects.toMatchObject({ code: BidErrorCode.TENDER_FILES_REQUIRED.code })
  })

  it('parseTender 在 parseStatus 为 parsing 时抛出 TENDER_PARSE_IN_PROGRESS', async () => {
    const { service } = makeService({
      projects: [{ id: 'p-a', tenantId: TENANT_A, projectCode: 'BID-A', title: '甲标书', customerName: 'A公司', budget: 300, status: 'draft', aiRunCount: 0, tenderFileIds: [FILE_A1], parseStatus: 'parsing' }],
    })
    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.parseTender('p-a', 'u-a', {})),
    ).rejects.toMatchObject({ code: BidErrorCode.TENDER_PARSE_IN_PROGRESS.code })
  })

  it('parseTender 正常入队 bid.tender.parse 并写回 parseTaskId，getTenderPreview 返回预签名与 Markdown', async () => {
    const { service, taskService, projects } = makeService({
      projects: [{
        id: 'p-a',
        tenantId: TENANT_A,
        projectCode: 'BID-A',
        title: '甲标书',
        customerName: 'A公司',
        budget: 300,
        status: 'draft',
        aiRunCount: 0,
        tenderFileIds: [FILE_A1],
        boqFileIds: [],
        drawingFileIds: [],
        parseStatus: 'none',
        parsedTenderMarkdown: '# 第一章 招标公告',
      }],
      files: [{ id: FILE_A1, tenantId: TENANT_A, status: 'ready' }],
    })

    const res = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.parseTender('p-a', 'u-a', { extractDarkBidStyle: true }))
    expect(res.taskId).toBe('task-parse-1')
    expect(res.parseStatus).toBe('parsing')
    expect(projects[0].parseTaskId).toBe('task-parse-1')
    expect(taskService.submit).toHaveBeenCalledWith(expect.objectContaining({
      taskType: BID_TASK_TYPES.TENDER_PARSE,
      bizId: 'p-a',
    }))

    const preview = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.getTenderPreview('p-a'))
    expect(preview.parsedTenderMarkdown).toBe('# 第一章 招标公告')
    expect(preview.files).toHaveLength(1)
    expect(preview.files[0].downloadUrl).toContain(FILE_A1)
  })
})
