import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals'
import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm'
import type { Server } from 'node:http'
import request from 'supertest'

import { AppModule } from '../src/app.module'
import { dataSourceStub } from './support/data-source-stub'
import { PLATFORM_TENANT_ID } from '../src/common/constants/tenant.constants'
import type { ApiResponse } from '../src/common/interfaces/api-response.interface'
import type { PageResult } from '../src/common/interfaces/page-result.interface'
import { DEFAULT_BID_STYLE_CONFIG } from '../src/modules/bid/bid.constants'
import { BidAppendixTableEntity } from '../src/modules/bid/entities/bid-appendix-table.entity'
import { BidChapterVersionEntity } from '../src/modules/bid/entities/bid-chapter-version.entity'
import { BidChapterEntity } from '../src/modules/bid/entities/bid-chapter.entity'
import { BidExportApprovalEntity } from '../src/modules/bid/entities/bid-export-approval.entity'
import { BidProjectEntity } from '../src/modules/bid/entities/bid-project.entity'
import { BidProposalEntity } from '../src/modules/bid/entities/bid-proposal.entity'
import { BidErrorCode } from '../src/modules/bid/error-codes'
import type { BidExportApprovalVo } from '../src/modules/bid/export-approval/dto/bid-export-approval.dto'
import { BID_PERMISSION_CODES } from '../src/modules/bid/permissions'
import { TenantTaskService } from '../src/modules/infra/task/tenant-task.service'
import { LoginLogEntity } from '../src/modules/system/entities/login-log.entity'
import { OperateLogEntity } from '../src/modules/system/entities/operate-log.entity'
import { RolePermissionEntity } from '../src/modules/system/entities/role-permission.entity'
import { RoleEntity } from '../src/modules/system/entities/role.entity'
import { UserRoleEntity } from '../src/modules/system/entities/user-role.entity'
import { UserEntity } from '../src/modules/system/entities/user.entity'
import { TenantConfigService } from '../src/modules/tenant/config/tenant-config.service'
import { SubscriptionEntity } from '../src/modules/tenant/entities/subscription.entity'
import { TenantEntity } from '../src/modules/tenant/entities/tenant.entity'

process.env.SIGNATURE_ENABLED = 'false'
process.env.JWT_SECRET = 'e2e-bid-export-approval-secret-32b'

const PASSWORD_HASH = '$2a$10$8yeFDSyUDUfl4SwuLGEah.XGaPS4uQLJb53EwXiCqXjUyxFKFAkLC'
const TENANT_A = '00000000-0000-4000-8000-000000000ea1'
const USER_A = '00000000-0000-4000-8000-000000000ea2'
const ROLE_A = '00000000-0000-4000-8000-000000000ea3'
const PROJ_A = '00000000-0000-4000-8000-000000000e11'
const PROP_A = '00000000-0000-4000-8000-000000000e21'
const CH_A = '00000000-0000-4000-8000-000000000e31'

const tenants: Partial<TenantEntity>[] = [
  { id: PLATFORM_TENANT_ID, code: 'platform', name: '平台租户', tenantType: 'enterprise', status: true, isPlatform: true },
  { id: TENANT_A, code: 'exp_a', name: '甲建筑', tenantType: 'enterprise', status: true, isPlatform: false },
]
const subscriptions: SubscriptionEntity[] = [
  Object.assign(new SubscriptionEntity(), {
    id: 'sub-exp-1',
    tenantId: TENANT_A,
    planId: 'p1',
    planName: '专业版',
    tierCode: 'pro',
    periodType: 'monthly',
    quotasSnapshot: { maxUsers: 20, maxDepts: 20, maxStorageMb: 1024, creditsPerPeriod: 500, featureApi: true, featureSso: false, featureExport: true, featureBranding: false },
    startAt: new Date('2026-01-01T00:00:00.000Z'),
    expireAt: new Date('2099-01-01T00:00:00.000Z'),
  }),
]
const users: Partial<UserEntity>[] = [
  { id: USER_A, tenantId: TENANT_A, username: 'exp_alice', nickname: '甲审批人', password: PASSWORD_HASH, status: true },
]
const roles: Partial<RoleEntity>[] = [
  { id: ROLE_A, tenantId: TENANT_A, code: 'exp_admin', name: '甲管', status: true },
]
const userRoles: Partial<UserRoleEntity>[] = [{ userId: USER_A, roleId: ROLE_A }]
const rolePermissions: Partial<RolePermissionEntity>[] = Object.values(BID_PERMISSION_CODES).map(permission => ({
  roleId: ROLE_A,
  permission,
}))

const projects: Partial<BidProjectEntity>[] = [
  { id: PROJ_A, tenantId: TENANT_A, projectCode: 'EXP-1', title: '农田标段', customerName: '市政', budget: 500, status: 'draft', projectType: 'engineering', aiRunCount: 0 },
]
const proposals: Partial<BidProposalEntity>[] = [
  { id: PROP_A, tenantId: TENANT_A, projectId: PROJ_A, name: '技术标首案', isPrimary: true, targetPages: 100, targetWords: 50000, styleConfig: DEFAULT_BID_STYLE_CONFIG, outlineStrategy: 'merged', linkedKbDocIds: [], linkedKbProductIds: [], stage: 'step4_writing', progressPercent: 100, totalWords: 5000, contentHash: 'hash-initial' },
]
const chapters: Partial<BidChapterEntity>[] = [
  { id: CH_A, tenantId: TENANT_A, proposalId: PROP_A, parentId: null, level: 1, sortOrder: 1, numbering: '1', title: '施工方案', scoringPointRefs: [], targetPages: 10, targetWords: 5000, actualWords: 5000, contentHtml: '<p>初始正文</p>', status: 'generated', currentVersion: 1 },
]
const versions: BidChapterVersionEntity[] = []
const appendices: BidAppendixTableEntity[] = []
const approvals: BidExportApprovalEntity[] = []

let seq = 500
function nextUuid(): string {
  seq += 1
  return `00000000-0000-4000-8999-${String(seq).padStart(12, '0')}`
}

function matches(row: unknown, where: Record<string, unknown> | undefined): boolean {
  if (!where)
    return true
  const rec = row as Record<string, unknown>
  return Object.entries(where).every(([key, value]) => {
    if (value !== null && typeof value === 'object' && 'type' in (value as Record<string, unknown>)) {
      const op = value as { type: string, value: unknown }
      if (op.type === 'in' && Array.isArray(op.value))
        return op.value.includes(rec[key])
      if (op.type === 'not')
        return rec[key] !== op.value
    }
    return rec[key] === value
  })
}

function makeRepo<T extends { id?: string }>(store: T[]) {
  return {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(store.find(r => matches(r, where)) ?? null),
    find: ({ where }: { where?: Record<string, unknown> } = {}) =>
      Promise.resolve(store.filter(r => matches(r, where))),
    findAndCount: ({ where }: { where?: Record<string, unknown> } = {}) => {
      const list = store.filter(r => matches(r, where))
      return Promise.resolve([list, list.length] as [T[], number])
    },
    create: (d: Partial<T>) => ({ ...d }),
    save: (input: T | T[]) => {
      const list = Array.isArray(input) ? input : [input]
      for (const e of list) {
        const rec = e as Record<string, unknown>
        rec.id ??= nextUuid()
        rec.createTime ??= new Date()
        rec.updateTime = new Date()
        const idx = store.findIndex(r => r.id === e.id)
        if (idx >= 0)
          store[idx] = e
        else
          store.push(e)
      }
      return Promise.resolve(Array.isArray(input) ? list : list[0])
    },
    update: (where: Record<string, unknown>, patch: Partial<T>) => {
      for (const row of store) {
        if (matches(row, where))
          Object.assign(row, patch)
      }
      return Promise.resolve({ affected: 1 })
    },
    softRemove: (e: T) => {
      const idx = store.findIndex(r => r.id === e.id)
      if (idx >= 0)
        store.splice(idx, 1)
      return Promise.resolve(e)
    },
  }
}

describe('M8 工程附表与导出审批变更自动失效（e2e）', () => {
  let app: INestApplication
  let httpServer: Server
  let token = ''

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDataSourceToken()).useValue(dataSourceStub)
      .overrideProvider(getRepositoryToken(TenantEntity)).useValue(makeRepo(tenants as TenantEntity[]))
      .overrideProvider(getRepositoryToken(SubscriptionEntity)).useValue(makeRepo(subscriptions))
      .overrideProvider(getRepositoryToken(UserEntity)).useValue(makeRepo(users as UserEntity[]))
      .overrideProvider(getRepositoryToken(RoleEntity)).useValue(makeRepo(roles as RoleEntity[]))
      .overrideProvider(getRepositoryToken(UserRoleEntity)).useValue(makeRepo(userRoles as UserRoleEntity[]))
      .overrideProvider(getRepositoryToken(RolePermissionEntity)).useValue(makeRepo(rolePermissions as RolePermissionEntity[]))
      .overrideProvider(getRepositoryToken(LoginLogEntity)).useValue({ create: (x: unknown) => x, save: () => Promise.resolve({}) })
      .overrideProvider(getRepositoryToken(OperateLogEntity)).useValue({ create: (x: unknown) => x, save: () => Promise.resolve({}) })
      .overrideProvider(getRepositoryToken(BidProjectEntity)).useValue(makeRepo(projects as BidProjectEntity[]))
      .overrideProvider(getRepositoryToken(BidProposalEntity)).useValue(makeRepo(proposals as BidProposalEntity[]))
      .overrideProvider(getRepositoryToken(BidChapterEntity)).useValue(makeRepo(chapters as BidChapterEntity[]))
      .overrideProvider(getRepositoryToken(BidChapterVersionEntity)).useValue(makeRepo(versions))
      .overrideProvider(getRepositoryToken(BidAppendixTableEntity)).useValue(makeRepo(appendices))
      .overrideProvider(getRepositoryToken(BidExportApprovalEntity)).useValue(makeRepo(approvals))
      .overrideProvider(TenantTaskService).useValue({ registerHandler: jest.fn(), submit: jest.fn(() => Promise.resolve({ id: nextUuid(), status: 'pending' })) })
      .overrideProvider(TenantConfigService).useValue({
        list: jest.fn(() => Promise.resolve([{ configKey: 'bid.export.approval_required', configValue: { enabled: true } }])),
      })
      .compile()

    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
    await app.init()
    httpServer = app.getHttpServer() as Server

    const loginRes = await request(httpServer).post('/api/system/auth/login').send({ username: 'exp_alice', password: 'admin123' }).expect(200)
    const data = (loginRes.body as ApiResponse<{ token?: string, accessToken?: string }>).data
    token = data?.token ?? data?.accessToken ?? ''
  })

  afterAll(async () => {
    await app.close()
  })

  it('工程附表预设查询、导出申请待审 → 同意 → 修改章节正文触发原审批单自动失效（expired）', async () => {
    const presetsRes = await request(httpServer)
      .get('/api/bid/appendix/presets')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect((presetsRes.body as ApiResponse<unknown[]>).data).toHaveLength(5)

    // 1. 发起导出申请（租户开启审批 → pending）
    const applyRes = await request(httpServer)
      .post(`/api/bid/proposal/${PROP_A}/export/apply`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    const applied = (applyRes.body as ApiResponse<BidExportApprovalVo>).data!
    expect(applied.status).toBe('pending')

    // 2. 管理员审批通过
    const approveRes = await request(httpServer)
      .post(`/api/bid/export-approval/${applied.id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    expect((approveRes.body as ApiResponse<BidExportApprovalVo>).data?.status).toBe('approved')

    // 3. 修改章节正文触发 contentHash 变更 → 旧审批单自动流转为 expired
    await request(httpServer)
      .put(`/api/bid/chapter/${CH_A}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ contentHtml: '<p>审批后偷偷修改了正文内容，必须触发旧审批失效！</p>' })
      .expect(200)

    const pageRes = await request(httpServer)
      .get('/api/bid/export-approval/page')
      .set('Authorization', `Bearer ${token}`)
      .query({ pageNo: 1, pageSize: 10, tab: 'all' })
      .expect(200)
    const page = (pageRes.body as ApiResponse<PageResult<BidExportApprovalVo>>).data!
    expect(page.list[0].status).toBe('expired')

    // 4. 已失效审批单禁止下载
    const dlRes = await request(httpServer)
      .get(`/api/bid/export-approval/${applied.id}/download`)
      .set('Authorization', `Bearer ${token}`)
      .expect(400)
    expect((dlRes.body as ApiResponse).code).toBe(BidErrorCode.EXPORT_FILE_NOT_READY.code)
  })
})
