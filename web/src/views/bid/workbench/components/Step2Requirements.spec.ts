import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { describe, expect, it, vi } from 'vitest'

import { DEFAULT_BID_STYLE_CONFIG, type BidProposalDetailVO } from '@/api/bid/types'

import Step2Requirements from './Step2Requirements.vue'

const updateBidRequirementsMock = vi.fn(() => Promise.resolve({}))
const updateBidProposalMock = vi.fn(() => Promise.resolve({}))
const getBidTenderPreviewMock = vi.fn(() => Promise.resolve({
  projectId: 'proj-1',
  parseStatus: 'ready',
  parsedTenderMarkdown: '# 第一章 招标公告\n本项目采用暗标评审，严禁出现企业名称。\n第二章 评分标准：暗标格式占 20 分。',
  files: [
    {
      fileId: 'file-docx',
      slot: 'tender',
      originalName: '招标文件.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: 10240,
      downloadUrl: 'https://oss.local/file-docx',
      expiresIn: 900,
    },
  ],
}))

vi.mock('@/api/bid/project', () => ({
  getBidTenderPreview: (...args: unknown[]) => (getBidTenderPreviewMock as (...a: unknown[]) => unknown)(...args),
  updateBidRequirements: (...args: unknown[]) => (updateBidRequirementsMock as (...a: unknown[]) => unknown)(...args),
  parseBidTender: vi.fn(() => Promise.resolve({ taskId: 'task-reparse', parseStatus: 'parsing' })),
}))

vi.mock('@/api/bid/proposal', () => ({
  updateBidProposal: (...args: unknown[]) => (updateBidProposalMock as (...a: unknown[]) => unknown)(...args),
}))

vi.mock('@/api/sse', () => ({
  connectSse: vi.fn(() => Promise.resolve()),
}))

function createProposal(): BidProposalDetailVO {
  return {
    id: 'prop-1',
    tenantId: 'tenant-1',
    deptId: null,
    projectId: 'proj-1',
    name: '高标准农田技术标',
    isPrimary: true,
    targetPages: 100,
    targetWords: 50000,
    styleConfig: { ...DEFAULT_BID_STYLE_CONFIG },
    outlineStrategy: 'merged',
    linkedKbDocIds: [],
    linkedKbProductIds: [],
    stage: 'step2_requirements',
    progressPercent: 0,
    totalWords: 0,
    contentHash: null,
    exportedAt: null,
    createTime: Date.now(),
    updateTime: Date.now(),
    project: {
      id: 'proj-1',
      tenantId: 'tenant-1',
      projectCode: 'BID-2026-001',
      title: '高标准农田项目',
      customerName: '农业农村局',
      budget: 500,
      status: 'draft',
      outlineContent: null,
      aiRunCount: 0,
      projectType: 'engineering',
      bidOpeningAt: null,
      tenderFileIds: ['file-docx'],
      boqFileIds: [],
      drawingFileIds: [],
      parsedTenderMarkdown: '# 第一章 招标公告\n本项目采用暗标评审，严禁出现企业名称。\n第二章 评分标准：暗标格式占 20 分。',
      tenderRequirements: '暗标评审',
      bidComposition: '第一章 施工组织设计',
      scoringCriteria: [
        { id: 'sc-1', category: '施工方案', item: '总体部署', maxScore: 20, detail: '合理可行' },
      ],
      boqSummary: '含土方工程',
      drawingSummary: '含总平图',
      parseStatus: 'ready',
      parseTaskId: null,
      parseErrorMessage: null,
      createTime: Date.now(),
      updateTime: Date.now(),
    },
  }
}

describe('Step2Requirements 组件', () => {
  it('非 PDF 招标文件自动回退为 Markdown 解析文本视图，输入检索关键词后高亮匹配片段并统计命中数', async () => {
    const wrapper = mount(Step2Requirements, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    expect(wrapper.find('iframe').exists()).toBe(false)
    expect(wrapper.find('[data-testid="markdown-preview"]').exists()).toBe(true)

    const searchInput = wrapper.find('[data-testid="preview-search-input"]')
    await searchInput.setValue('暗标')

    expect(wrapper.find('[data-testid="preview-match-count"]').text()).toContain('2')
    expect(wrapper.findAll('mark.highlight-match')).toHaveLength(2)
  })

  it('评分标准表格支持新增与删除行，并实时重新计算总分', async () => {
    const wrapper = mount(Step2Requirements, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="scoring-total"]').text()).toContain('20')

    await wrapper.find('[data-testid="add-scoring-row"]').trigger('click')
    const vm = wrapper.vm as unknown as {
      form: { scoringCriteria: { maxScore: number }[] }
      removeCriterion: (idx: number) => void
    }
    expect(vm.form.scoringCriteria).toHaveLength(2)
    vm.form.scoringCriteria[1].maxScore = 15
    await flushPromises()
    expect(wrapper.find('[data-testid="scoring-total"]').text()).toContain('35')

    vm.removeCriterion(0)
    await flushPromises()
    expect(wrapper.find('[data-testid="scoring-total"]').text()).toContain('15')
  })

  it('选择 4 选 1 目录策略并点击保存校对结果时，同时调用 updateBidRequirements 与 updateBidProposal', async () => {
    updateBidRequirementsMock.mockClear()
    updateBidProposalMock.mockClear()

    const wrapper = mount(Step2Requirements, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      form: { outlineStrategy: string }
    }
    vm.form.outlineStrategy = 'scoring_only'
    await wrapper.find('[data-testid="save-step2-btn"]').trigger('click')
    await flushPromises()

    expect(updateBidRequirementsMock).toHaveBeenCalledWith(
      'proj-1',
      expect.objectContaining({ tenderRequirements: '暗标评审' }),
    )
    expect(updateBidProposalMock).toHaveBeenCalledWith(
      'prop-1',
      expect.objectContaining({ outlineStrategy: 'scoring_only' }),
    )
  })
})
