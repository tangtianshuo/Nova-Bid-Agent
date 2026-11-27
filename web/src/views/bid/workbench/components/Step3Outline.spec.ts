import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { describe, expect, it, vi } from 'vitest'

import { DEFAULT_BID_STYLE_CONFIG, type BidProposalDetailVO } from '@/api/bid/types'

import Step3Outline from './Step3Outline.vue'

const batchSaveMock = vi.fn(() => Promise.resolve({
  proposalId: 'prop-1',
  totalChapters: 2,
  generatedChapters: 0,
  totalTargetPages: 200,
  totalTargetWords: 100000,
  totalActualWords: 0,
  chapters: [],
}))

vi.mock('@/api/bid/chapter', () => ({
  getBidChaptersTree: vi.fn(() => Promise.resolve({
    proposalId: 'prop-1',
    totalChapters: 2,
    generatedChapters: 0,
    totalTargetPages: 100,
    totalTargetWords: 50000,
    totalActualWords: 0,
    chapters: [
      {
        id: 'ch-1',
        proposalId: 'prop-1',
        parentId: null,
        level: 1,
        sortOrder: 1,
        numbering: '1',
        title: '工程概况',
        scoringPointRefs: ['sc-1'],
        writingIdea: null,
        targetPages: 40,
        targetWords: 20000,
        actualWords: 0,
        status: 'pending',
        currentVersion: 0,
        lastTaskId: null,
        children: [
          {
            id: 'ch-1-1',
            proposalId: 'prop-1',
            parentId: 'ch-1',
            level: 2,
            sortOrder: 1,
            numbering: '1.1',
            title: '项目理解',
            scoringPointRefs: [],
            writingIdea: null,
            targetPages: 40,
            targetWords: 20000,
            actualWords: 0,
            status: 'pending',
            currentVersion: 0,
            lastTaskId: null,
            children: [],
          },
        ],
      },
      {
        id: 'ch-2',
        proposalId: 'prop-1',
        parentId: null,
        level: 1,
        sortOrder: 2,
        numbering: '2',
        title: '施工技术方案',
        scoringPointRefs: [],
        writingIdea: null,
        targetPages: 60,
        targetWords: 30000,
        actualWords: 0,
        status: 'pending',
        currentVersion: 0,
        lastTaskId: null,
        children: [],
      },
    ],
  })),
  generateBidOutlineTree: vi.fn(() => Promise.resolve({ taskId: 'task-out-1' })),
  batchSaveBidChapters: (...args: unknown[]) => (batchSaveMock as (...a: unknown[]) => unknown)(...args),
}))

vi.mock('@/api/bid/proposal', () => ({
  updateBidProposal: vi.fn(() => Promise.resolve({})),
}))

vi.mock('@/api/sse', () => ({
  connectSse: vi.fn(() => Promise.resolve()),
}))

function createProposal(): BidProposalDetailVO {
  return {
    id: 'prop-1',
    tenantId: 't-1',
    deptId: null,
    projectId: 'proj-1',
    name: '高标准农田技术标',
    isPrimary: true,
    targetPages: 100,
    targetWords: 50000,
    styleConfig: DEFAULT_BID_STYLE_CONFIG,
    outlineStrategy: 'merged',
    linkedKbDocIds: [],
    linkedKbProductIds: [],
    stage: 'step3_outline',
    progressPercent: 0,
    totalWords: 0,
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
      parsedTenderMarkdown: '# 第一章 招标要求\n暗标评审',
      tenderRequirements: '暗标评审',
      bidComposition: null,
      scoringCriteria: [{ id: 'sc-1', category: '施工', item: '总体部署', maxScore: 20, detail: '细则' }],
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

describe('Step3Outline 量化目录树组件', () => {
  it('渲染多级目录树并实时汇总总页数与总字数', async () => {
    const wrapper = mount(Step3Outline, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="outline-summary"]').text()).toContain('100')
    expect(wrapper.find('[data-testid="outline-summary"]').text()).toContain('50000')
  })

  it('点击新增一级章并自动编序号后生成连续 numbering（1、2、3）', async () => {
    const wrapper = mount(Step3Outline, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    await wrapper.find('[data-testid="add-root-chapter"]').trigger('click')
    await wrapper.find('[data-testid="auto-number-btn"]').trigger('click')

    const vm = wrapper.vm as unknown as {
      treeNodes: { numbering: string }[]
    }
    expect(vm.treeNodes.map(n => n.numbering)).toEqual(['1', '2', '3'])
  })

  it('按比例重设总页数为 200 页后各一级章总页数等于 200', async () => {
    const wrapper = mount(Step3Outline, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      rescalePages: (targetTotal: number) => void
      treeNodes: { targetPages: number }[]
    }
    vm.rescalePages(200)
    const sum = vm.treeNodes.reduce((acc, n) => acc + n.targetPages, 0)
    expect(sum).toBe(200)
  })
})
