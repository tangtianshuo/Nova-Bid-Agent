import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { describe, expect, it, vi } from 'vitest'

import { DEFAULT_BID_STYLE_CONFIG, type BidProposalDetailVO } from '@/api/bid/types'

import Step1Setup from './Step1Setup.vue'

vi.mock('@/api/bid/style-preset', () => ({
  listBidStylePresets: vi.fn(() => Promise.resolve([
    {
      id: 'preset-dark',
      name: '暗标国标预设',
      isDefault: true,
      styleConfig: {
        ...DEFAULT_BID_STYLE_CONFIG,
        darkBidMode: true,
        bwImages: true,
        stripSpaces: true,
      },
      createTime: Date.now(),
      updateTime: Date.now(),
    },
  ])),
  createBidStylePreset: vi.fn(() => Promise.resolve({
    id: 'preset-new',
    name: '新方案',
    isDefault: false,
    styleConfig: DEFAULT_BID_STYLE_CONFIG,
    createTime: Date.now(),
    updateTime: Date.now(),
  })),
}))

vi.mock('@/api/bid/project', () => ({
  updateBidProject: vi.fn(() => Promise.resolve()),
}))

vi.mock('@/api/bid/proposal', () => ({
  updateBidProposal: vi.fn(() => Promise.resolve({})),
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
    linkedKbDocIds: ['doc-1', 'doc-2'],
    linkedKbProductIds: ['prod-1'],
    stage: 'step1_setup',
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
      tenderFileIds: [],
      boqFileIds: [],
      drawingFileIds: [],
      parsedTenderMarkdown: null,
      tenderRequirements: null,
      bidComposition: null,
      scoringCriteria: [],
      boqSummary: null,
      drawingSummary: null,
      parseStatus: 'none',
      parseTaskId: null,
      parseErrorMessage: null,
      createTime: Date.now(),
      updateTime: Date.now(),
    },
  }
}

describe('Step1Setup 组件', () => {
  it('点击页数快捷档位 500 页时同步更新 targetPages=500 与 targetWords=250000', async () => {
    const wrapper = mount(Step1Setup, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    const btn500 = wrapper.find('[data-testid="page-preset-500"]')
    expect(btn500.exists()).toBe(true)
    await btn500.trigger('click')

    expect(wrapper.find('[data-testid="target-words-summary"]').text()).toContain('250000')
  })

  it('应用暗标样式方案预设后同步更新当前暗标配置', async () => {
    const wrapper = mount(Step1Setup, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      applyPreset: (id: string) => void
      form: { styleConfig: { darkBidMode: boolean, bwImages: boolean, stripSpaces: boolean } }
    }
    vm.applyPreset('preset-dark')

    expect(vm.form.styleConfig.darkBidMode).toBe(true)
    expect(vm.form.styleConfig.bwImages).toBe(true)
    expect(vm.form.styleConfig.stripSpaces).toBe(true)
  })

  it('点击清空全部素材时将已关联文档与产品计数清零', async () => {
    const wrapper = mount(Step1Setup, {
      props: { proposal: createProposal() },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="linked-kb-summary"]').text()).toContain('2 篇文档')
    expect(wrapper.find('[data-testid="linked-kb-summary"]').text()).toContain('1 条产品')

    await wrapper.find('[data-testid="clear-kb-materials"]').trigger('click')

    expect(wrapper.find('[data-testid="linked-kb-summary"]').text()).toContain('0 篇文档')
    expect(wrapper.find('[data-testid="linked-kb-summary"]').text()).toContain('0 条产品')
  })
})
