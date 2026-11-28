/**
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: 经营与效能分析看板页（BidDashboard）Vitest 单测
 */
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import BidDashboardPage from './index.vue'

const mockOverview = vi.fn()
const mockStage = vi.fn()
const mockEff = vi.fn()
const mockTracking = vi.fn()
const mockPush = vi.fn()

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mockPush }),
}))

vi.mock('echarts/core', () => ({
  use: vi.fn(),
  init: vi.fn(() => ({
    setOption: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(),
  })),
}))

vi.mock('@/api/bid/dashboard', () => ({
  getBidDashboardOverview: (...args: unknown[]) => (mockOverview as (...a: unknown[]) => unknown)(...args),
  getBidDashboardStageDistribution: (...args: unknown[]) => (mockStage as (...a: unknown[]) => unknown)(...args),
  getBidDashboardEfficiency: (...args: unknown[]) => (mockEff as (...a: unknown[]) => unknown)(...args),
  getBidDashboardTracking: (...args: unknown[]) => (mockTracking as (...a: unknown[]) => unknown)(...args),
}))

describe('BidDashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockOverview.mockResolvedValue({
      activeProposals: 5,
      activeMomPercent: 25,
      monthWords: 48600,
      todayWords: 3200,
      monthCompleted: 3,
      todayCompleted: 1,
      avgDurationDays: 2.4,
      avgDurationMomPercent: -10,
    })
    mockStage.mockResolvedValue([
      { stage: 'creating', label: '创建中', count: 1, ratio: 20 },
      { stage: 'outlining', label: '目录生成中', count: 1, ratio: 20 },
      { stage: 'writing', label: '正文生成中', count: 2, ratio: 40 },
      { stage: 'exported', label: '已导出', count: 1, ratio: 20 },
    ])
    mockEff.mockResolvedValue([
      { id: 'd-1', name: '工程一部', projectCount: 3, proposalCount: 4, totalWords: 32000 },
    ])
    mockTracking.mockResolvedValue({
      list: [
        {
          proposalId: 'prop-1',
          projectId: 'proj-1',
          projectTitle: '市政道路综合改造',
          proposalName: '技术标首案',
          deptName: '工程一部',
          ownerName: '管理员',
          stageGroup: 'writing',
          stageLabel: '正文生成中',
          progressPercent: 60,
          totalWords: 12000,
          targetWords: 20000,
          updateTime: '2026-11-28T08:00:00Z',
        },
      ],
      total: 1,
    })
  })

  it('挂载后渲染 4 张 KPI 卡片与项目追踪表并支持直达工作台', async () => {
    const wrapper = mount(BidDashboardPage, {
      global: {
        plugins: [ElementPlus],
        stubs: {
          N1Table: {
            props: ['data', 'columns', 'loading'],
            template: `
              <div class="n1-table-stub">
                <div v-for="row in data" :key="row.proposalId">
                  <span>{{ row.projectTitle }}</span>
                  <slot name="stageLabel" :row="row" />
                  <slot name="action" :row="row" />
                </div>
              </div>
            `,
          },
        },
      },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('48,600')
    expect(wrapper.text()).toContain('市政道路综合改造')
    expect(wrapper.text()).toContain('正文生成中')

    const btn = wrapper.findAll('button').find(b => b.text().trim() === '进入工作台')
    expect(btn).toBeDefined()
    await btn!.trigger('click')
    expect(mockPush).toHaveBeenCalledWith('/bid/workbench/prop-1')
  })
})
