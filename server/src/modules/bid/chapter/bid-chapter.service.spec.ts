import { describe, expect, it, jest } from '@jest/globals'

import { requestContext } from '../../../common/context/request-context'
import { DEFAULT_BID_STYLE_CONFIG } from '../bid.constants'
import type { BidChapterVersionEntity } from '../entities/bid-chapter-version.entity'
import type { BidChapterEntity } from '../entities/bid-chapter.entity'
import type { BidProjectEntity } from '../entities/bid-project.entity'
import type { BidProposalEntity } from '../entities/bid-proposal.entity'
import { BidErrorCode } from '../error-codes'
import { BidChapterService } from './bid-chapter.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'
const PROJ_A = '00000000-0000-4000-8000-000000000101'
const PROP_A = '00000000-0000-4000-8000-000000000201'
const CH_1 = '00000000-0000-4000-8000-000000000301'
const CH_2 = '00000000-0000-4000-8000-000000000302'

function matches(row: unknown, where: Record<string, unknown> | undefined): boolean {
  if (!where)
    return true
  const rec = row as Record<string, unknown>
  return Object.entries(where).every(([key, value]) => rec[key] === value)
}

function makeService(options: {
  chapters?: Partial<BidChapterEntity>[]
  versions?: Partial<BidChapterVersionEntity>[]
} = {}) {
  const project: Partial<BidProjectEntity> = {
    id: PROJ_A,
    tenantId: TENANT_A,
    title: '高标准农田项目',
    projectCode: 'BID-1',
    projectType: 'engineering',
  }
  const proposal: Partial<BidProposalEntity> = {
    id: PROP_A,
    tenantId: TENANT_A,
    projectId: PROJ_A,
    name: '技术标首案',
    targetPages: 100,
    targetWords: 50000,
    styleConfig: DEFAULT_BID_STYLE_CONFIG,
    outlineStrategy: 'merged',
    totalWords: 0,
    progressPercent: 0,
    contentHash: null,
  }
  const chapters = (options.chapters ?? []).map(c => ({ ...c }))
  const versions = (options.versions ?? []).map(v => ({ ...v }))
  let seq = 1

  const chapterRepo = {
    find: ({ where }: { where?: Record<string, unknown> } = {}) =>
      Promise.resolve(chapters.filter(c => matches(c, where))),
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(chapters.find(c => matches(c, where)) ?? null),
    create: (data: Partial<BidChapterEntity>) => ({ ...data }),
    save: (entity: Partial<BidChapterEntity> | Partial<BidChapterEntity>[]) => {
      const list = Array.isArray(entity) ? entity : [entity]
      for (const item of list) {
        item.id ??= `00000000-0000-4000-8000-000000009${String(seq++).padStart(3, '0')}`
        item.createTime ??= new Date()
        item.updateTime = new Date()
        const idx = chapters.findIndex(c => c.id === item.id)
        if (idx >= 0)
          chapters[idx] = item
        else
          chapters.push(item)
      }
      return Promise.resolve(Array.isArray(entity) ? list : list[0])
    },
    softRemove: (entity: Partial<BidChapterEntity> | Partial<BidChapterEntity>[]) => {
      const list = Array.isArray(entity) ? entity : [entity]
      for (const item of list) {
        const idx = chapters.findIndex(c => c.id === item.id)
        if (idx >= 0)
          chapters.splice(idx, 1)
      }
      return Promise.resolve(entity)
    },
  }
  const versionRepo = {
    find: ({ where }: { where?: Record<string, unknown> } = {}) =>
      Promise.resolve(versions.filter(v => matches(v, where))),
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(versions.find(v => matches(v, where)) ?? null),
    create: (data: Partial<BidChapterVersionEntity>) => ({ ...data }),
    save: (entity: Partial<BidChapterVersionEntity>) => {
      entity.id ??= `ver-${seq++}`
      entity.createTime ??= new Date()
      versions.push(entity)
      return Promise.resolve(entity)
    },
  }
  const proposalRepo = {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(matches(proposal, where) ? proposal : null),
    save: (entity: Partial<BidProposalEntity>) => {
      Object.assign(proposal, entity)
      return Promise.resolve(proposal)
    },
  }
  const projectRepo = {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(matches(project, where) ? project : null),
  }
  const taskService = {
    submit: jest.fn(() => Promise.resolve({ id: 'task-1', status: 'pending' })),
  }
  const wordRenderService = {
    renderDocx: jest.fn(() => Promise.resolve(Buffer.from('PK-DOCX-BYTES'))),
  }
  const inlineEditAgent = {
    editSelection: jest.fn(() => Promise.resolve({ resultText: '扩写文本', wordCount: 4 })),
  }

  const service = new BidChapterService(
    chapterRepo as never,
    versionRepo as never,
    proposalRepo as never,
    projectRepo as never,
    taskService as never,
    wordRenderService as never,
    inlineEditAgent as never,
  )

  return { service, proposal, chapters, versions, taskService, wordRenderService }
}

describe('BidChapterService 目录编排、正文保存与版本回溯', () => {
  it('batchSaveChapters 检测到环路 parentId 时抛出 CHAPTER_CYCLE_DETECTED', async () => {
    const { service } = makeService()
    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.batchSaveChapters(PROP_A, {
          items: [
            { id: CH_1, parentId: CH_2, title: '章1', sortOrder: 1, targetPages: 10 },
            { id: CH_2, parentId: CH_1, title: '章2', sortOrder: 2, targetPages: 10 },
          ],
        })),
    ).rejects.toMatchObject({ code: BidErrorCode.CHAPTER_CYCLE_DETECTED.code })
  })

  it('batchSaveChapters 按比例重算总页数并自动生成规范层级编号 1 / 1.1', async () => {
    const { service } = makeService()
    const tree = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.batchSaveChapters(PROP_A, {
        rescaleTotalPages: 100,
        items: [
          { id: CH_1, parentId: null, title: '工程概况', sortOrder: 1, targetPages: 10 },
          { id: CH_2, parentId: CH_1, title: '项目背景', sortOrder: 1, targetPages: 10 },
        ],
      }))

    expect(tree.chapters).toHaveLength(1)
    expect(tree.chapters[0].numbering).toBe('1')
    expect(tree.chapters[0].targetPages).toBe(100)
    expect(tree.chapters[0].children[0].numbering).toBe('1.1')
  })

  it('saveChapterContent 落库正文、生成 manual_save 版本并同步更新方案 totalWords、progressPercent 与 contentHash', async () => {
    const { service, proposal, versions } = makeService({
      chapters: [{
        id: CH_1,
        tenantId: TENANT_A,
        proposalId: PROP_A,
        parentId: null,
        level: 1,
        sortOrder: 1,
        numbering: '1',
        title: '工程概况',
        scoringPointRefs: [],
        targetPages: 10,
        targetWords: 5000,
        actualWords: 0,
        status: 'pending',
        currentVersion: 0,
      }],
    })

    const saved = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.saveChapterContent(CH_1, {
        contentHtml: '<p>本工程采用高标准施工工艺，确保质量一次验收合格。</p>',
        contentJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '本工程采用高标准施工工艺，确保质量一次验收合格。' }] }] },
      }))

    expect(saved.status).toBe('edited')
    expect(saved.currentVersion).toBe(1)
    expect(versions).toHaveLength(1)
    expect(versions[0].source).toBe('manual_save')
    expect(proposal.totalWords).toBeGreaterThan(10)
    expect(proposal.progressPercent).toBe(100)
    expect(proposal.contentHash).toBeTruthy()
  })

  it('restoreVersion 恢复指定历史版本内容、新增 restore 版本并刷新 contentHash', async () => {
    const { service, proposal, versions } = makeService({
      chapters: [{
        id: CH_1,
        tenantId: TENANT_A,
        proposalId: PROP_A,
        parentId: null,
        level: 1,
        sortOrder: 1,
        numbering: '1',
        title: '工程概况',
        scoringPointRefs: [],
        targetPages: 10,
        targetWords: 5000,
        actualWords: 5,
        contentHtml: '<p>新版内容</p>',
        status: 'edited',
        currentVersion: 2,
      }],
      versions: [{
        id: 'ver-old',
        tenantId: TENANT_A,
        chapterId: CH_1,
        proposalId: PROP_A,
        versionNo: 1,
        source: 'ai_generate',
        contentHtml: '<p>历史第一版高质量技术方案正文</p>',
        contentJson: { type: 'doc', content: [] },
        wordCount: 14,
        ragCitations: [],
      }],
    })

    const restored = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.restoreVersion(CH_1, 'ver-old'))

    expect(restored.contentHtml).toBe('<p>历史第一版高质量技术方案正文</p>')
    expect(restored.currentVersion).toBe(3)
    expect(versions.some(v => v.source === 'restore' && v.versionNo === 3)).toBe(true)
    expect(proposal.contentHash).toBeTruthy()
  })

  it('enqueueChapterGenerate 在章节处于 generating 状态时抛 CHAPTER_GENERATING；exportChapterDocx 返回 DOCX Buffer', async () => {
    const { service } = makeService({
      chapters: [{
        id: CH_1,
        tenantId: TENANT_A,
        proposalId: PROP_A,
        parentId: null,
        level: 1,
        sortOrder: 1,
        numbering: '1',
        title: '施工方案',
        scoringPointRefs: [],
        targetPages: 10,
        targetWords: 5000,
        actualWords: 100,
        contentHtml: '<p>施工方案正文段落</p>',
        status: 'generating',
        currentVersion: 1,
      }],
    })

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.enqueueChapterGenerate(CH_1, 'user-1', {})),
    ).rejects.toMatchObject({ code: BidErrorCode.CHAPTER_GENERATING.code })

    const exported = await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.exportChapterDocx(CH_1))
    expect(exported.filename).toContain('施工方案')
    expect(exported.buffer.byteLength).toBeGreaterThan(0)
  })
})
