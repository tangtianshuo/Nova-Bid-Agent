import { describe, expect, it, jest } from '@jest/globals'

import { requestContext } from '../../../common/context/request-context'
import type { BidExportApprovalEntity } from '../entities/bid-export-approval.entity'
import { BidErrorCode } from '../error-codes'
import { BidExportApprovalService } from './bid-export-approval.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'

function makeService(options: { approvalRequired?: boolean, totalWords?: number, contentHash?: string } = {}) {
  const approvals: Partial<BidExportApprovalEntity>[] = []
  let seq = 1
  const approvalRepo = {
    find: jest.fn(() => Promise.resolve(approvals.filter(a => a.status === 'approved' || a.status === 'expired'))),
    findOne: jest.fn(({ where }: { where: { id: string, tenantId: string } }) =>
      Promise.resolve(approvals.find(a => a.id === where.id && a.tenantId === where.tenantId) ?? null)),
    create: (d: Partial<BidExportApprovalEntity>) => ({ ...d }),
    save: jest.fn((e: Partial<BidExportApprovalEntity>) => {
      e.id ??= `apr-${seq++}`
      e.createTime ??= new Date()
      e.updateTime = new Date()
      const idx = approvals.findIndex(a => a.id === e.id)
      if (idx >= 0)
        approvals[idx] = e
      else
        approvals.push(e)
      return Promise.resolve(e)
    }),
    update: jest.fn((where: { status?: string, contentHash?: { value?: string } }, patch: { status: 'expired' }) => {
      for (const a of approvals) {
        if (a.status === where.status && a.contentHash !== where.contentHash?.value)
          a.status = patch.status
      }
      return Promise.resolve({ affected: 1 })
    }),
  }
  const proposal = { id: 'prop-1', tenantId: TENANT_A, projectId: 'proj-1', name: '技术标首案', totalWords: options.totalWords ?? 8000, contentHash: options.contentHash ?? 'hash-v1' }
  const project = { id: 'proj-1', tenantId: TENANT_A, title: '市政道路' }
  const taskService = { submit: jest.fn(() => Promise.resolve({ id: 'task-exp-1' })) }
  const storageService = {
    presignDownload: jest.fn((fid: string) => Promise.resolve({ downloadUrl: `https://oss/${fid}`, originalName: `${fid}.docx` })),
  }
  const tenantConfigService = {
    list: jest.fn(() => Promise.resolve(
      options.approvalRequired
        ? [{ configKey: 'bid.export.approval_required', configValue: { enabled: true } }]
        : [],
    )),
  }

  const service = new BidExportApprovalService(
    approvalRepo as never,
    { findOne: jest.fn(() => Promise.resolve(proposal)) } as never,
    { findOne: jest.fn(() => Promise.resolve(project)) } as never,
    taskService as never,
    storageService as never,
    tenantConfigService as never,
  )
  return { service, approvals, taskService }
}

describe('BidExportApprovalService 导出审批与变更自动失效风控', () => {
  it('未开启审批开关时免审直接 approved 并触发导出任务；开启后创建 pending 待审批单', async () => {
    const auto = makeService({ approvalRequired: false })
    const res1 = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      auto.service.apply('prop-1', 'u-1'))
    expect(res1.status).toBe('approved')
    expect(res1.exportTaskId).toBe('task-exp-1')

    const manual = makeService({ approvalRequired: true, totalWords: 12000 })
    const res2 = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      manual.service.apply('prop-1', 'u-1'))
    expect(res2.status).toBe('pending')
    expect(res2.deltaWords).toBe(12000)
    expect(manual.taskService.submit).not.toHaveBeenCalled()
  })

  it('审批通过后不可重复审批；正文修改导致 contentHash 变化时旧 approved 审批单自动流转为 expired', async () => {
    const { service, approvals } = makeService({ approvalRequired: true, contentHash: 'hash-v1' })
    const created = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.apply('prop-1', 'u-1'))

    const approved = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.approve(created.id, 'admin-1'))
    expect(approved.status).toBe('approved')

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.reject(created.id, 'admin-1', '重复操作')),
    ).rejects.toMatchObject({ code: BidErrorCode.EXPORT_APPROVAL_STATUS_INVALID.code })

    await service.expireOutdatedApprovals('prop-1', TENANT_A, 'hash-v2')
    expect(approvals[0].status).toBe('expired')
  })
})
