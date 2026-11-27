import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { describe, expect, it, vi } from 'vitest'

import { DEFAULT_BID_STYLE_CONFIG, type BidProposalDetailVO } from '@/api/bid/types'

import Step4Writing from './Step4Writing.vue'

const saveBidChapterMock = vi.fn(() => Promise.resolve({
  id: 'ch-1',
  proposalId: 'prop-1',
  parentId: null,
  level: 1,
  sortOrder: 1,
  numbering: '1',
  title: '施工准备',
  scoringPointRefs: ['sc-1'],
  writingIdea: '思路',
  targetPages: 10,
  targetWords: 5000,
  actualWords: 20,
  contentHtml: '<p>保存后的正文</p>',
  contentJson: { type: 'doc', content: [] },
  status: 'edited',
  currentVersion: 2,
  lastTaskId: null,
  latestRagCitations: [],
  updateTime: Date.now(),
}))

const sseSignals: AbortSignal[] = []

vi.mock('@/api/bid/chapter', () => ({
  getBidChaptersTree: vi.fn(() => Promise.resolve({
    proposalId: 'prop-1',
    totalChapters: 2,
    generatedChapters: 1,
    totalTargetPages: 20,
    totalTargetWords: 10000,
    totalActualWords: 20,
    chapters: [
      {
        id: 'ch-1',
        proposalId: 'prop-1',
        parentId: null,
        level: 1,
        sortOrder: 1,
        numbering: '1',
        title: '施工准备',
        scoringPointRefs: ['sc-1'],
        writingIdea: '思路1',
        targetPages: 10,
        targetWords: 5000,
        actualWords: 20,
        status: 'generated',
        currentVersion: 1,
        lastTaskId: null,
        children: [],
      },
      {
        id: 'ch-2',
        proposalId: 'prop-1',
        parentId: null,
        level: 1,
        sortOrder: 2,
        numbering: '2',
        title: '核心施工工艺',
        scoringPointRefs: [],
        writingIdea: null,
        targetPages: 10,
        targetWords: 5000,
        actualWords: 0,
        status: 'pending',
        currentVersion: 0,
        lastTaskId: null,
        children: [],
      },
    ],
  })),
  getBidChapter: vi.fn((id: string) => Promise.resolve({
    id,
    proposalId: 'prop-1',
    parentId: null,
    level: 1,
    sortOrder: 1,
    numbering: id === 'ch-1' ? '1' : '2',
    title: id === 'ch-1' ? '施工准备' : '核心施工工艺',
    scoringPointRefs: ['sc-1'],
    writingIdea: '思路',
    targetPages: 10,
    targetWords: 5000,
    actualWords: 12,
    contentHtml: '<p>初始技术方案正文内容</p>',
    contentJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '初始技术方案正文内容' }] }] },
    status: id === 'ch-1' ? 'generated' : 'pending',
    currentVersion: 1,
    lastTaskId: null,
    latestRagCitations: [],
    updateTime: Date.now(),
  })),
  saveBidChapter: (...args: unknown[]) => (saveBidChapterMock as (...a: unknown[]) => unknown)(...args),
  generateBidChapter: vi.fn(() => Promise.resolve({ taskId: 'task-ch-1' })),
  generateAllBidChapters: vi.fn(() => Promise.resolve({ taskId: 'task-all-1', chapterCount: 1 })),
  inlineEditBidChapter: vi.fn(() => Promise.resolve({ resultText: '扩写后文本', wordCount: 5 })),
  listBidChapterVersions: vi.fn(() => Promise.resolve([])),
  restoreBidChapterVersion: vi.fn(() => Promise.resolve({})),
  exportBidChapterDocx: vi.fn(() => Promise.resolve(new Blob(['docx']))),
}))

vi.mock('@/api/kb/search', () => ({
  searchKb: vi.fn(() => Promise.resolve([
    {
      chunkId: 'ck-1',
      documentId: 'doc-1',
      kbType: 'tech_doc',
      chunkIndex: 0,
      headingPath: '施工工法',
      content: '企业成熟施工工艺标准片段',
      metadata: { title: '企业工法库' },
      score: 0.92,
    },
  ])),
}))

vi.mock('@/api/kb/image', () => ({
  getKbImagePage: vi.fn(() => Promise.resolve({ list: [], total: 0 })),
}))

vi.mock('@/api/infra/storage', () => ({
  presignDownload: vi.fn(() => Promise.resolve({ downloadUrl: 'https://oss.local/img.png' })),
}))

vi.mock('@/api/sse', () => ({
  connectSse: vi.fn((opts: { signal?: AbortSignal }) => {
    if (opts.signal)
      sseSignals.push(opts.signal)
    return new Promise(() => undefined)
  }),
}))

function createProposal(): BidProposalDetailVO {
  return {
    id: 'prop-1',
    tenantId: 't-1',
    deptId: null,
    projectId: 'proj-1',
    name: '高标准农田技术标',
    isPrimary: true,
    targetPages: 20,
    targetWords: 10000,
    styleConfig: DEFAULT_BID_STYLE_CONFIG,
    outlineStrategy: 'merged',
    linkedKbDocIds: [],
    linkedKbProductIds: [],
    stage: 'step4_writing',
    progressPercent: 50,
    totalWords: 20,
    contentHash: null,
    exportedAt: null,
    createTime: Date.now(),
    updateTime: Date.now(),
    project: {
      id: 'proj-1',
      tenantId: 't-1',
      projectCode: 'BID-1',
      title: '高标准农田',
      customerName: '农业农村局',
      budget: 500,
      status: 'draft',
      outlineContent: null,
      aiRunCount: 0,
      projectType: 'engineering',
      bidOpeningAt: null,
      tenderFileIds: [],
      boqFileIds: [],
      drawingFileIds: [],
      parsedTenderMarkdown: null,
      tenderRequirements: '暗标',
      bidComposition: null,
      scoringCriteria: [{ id: 'sc-1', category: '施工', item: '总体部署', maxScore: 20, detail: '详细可行' }],
      boqSummary: null,
      drawingSummary: null,
      parseStatus: 'ready',
      parseTaskId: null,
      parseErrorMessage: null,
      createTime: Date.now(),
      updateTime: Date.now(),
    },
  }
}

describe('Step4Writing 三栏流式写作工作台', () => {
  it('加载章节树并默认选中首个章节，展示章节状态与正文标题', async () => {
    const wrapper = mount(Step4Writing, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="active-chapter-title"]').text()).toContain('施工准备')
    expect(wrapper.findAll('[data-testid="chapter-nav-item"]')).toHaveLength(2)
  })

  it('点击保存章节调用 saveBidChapter', async () => {
    saveBidChapterMock.mockClear()
    const wrapper = mount(Step4Writing, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    await wrapper.find('[data-testid="save-chapter-btn"]').trigger('click')
    await flushPromises()

    expect(saveBidChapterMock).toHaveBeenCalledWith(
      'ch-1',
      expect.objectContaining({ contentHtml: expect.any(String) }),
    )
  })

  it('流式生成 A 章节过程中切换到 B 章节时，自动中止前序 SSE 连接防串台', async () => {
    sseSignals.length = 0
    const wrapper = mount(Step4Writing, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    await wrapper.find('[data-testid="generate-chapter-btn"]').trigger('click')
    await flushPromises()
    expect(sseSignals.length).toBeGreaterThanOrEqual(1)
    expect(sseSignals[0].aborted).toBe(false)

    const items = wrapper.findAll('[data-testid="chapter-nav-item"]')
    await items[1].trigger('click')
    await flushPromises()

    expect(sseSignals[0].aborted).toBe(true)
    expect(wrapper.find('[data-testid="active-chapter-title"]').text()).toContain('核心施工工艺')
  })
})
