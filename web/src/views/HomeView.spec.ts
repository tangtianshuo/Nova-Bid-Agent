import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'

import HomeView from './HomeView.vue'

const pushMock = vi.fn()
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: pushMock }),
}))

const mockGetOverview = vi.fn()
const mockGetTracking = vi.fn()
vi.mock('@/api/bid/dashboard', () => ({
  getBidDashboardOverview: (...args: unknown[]) => mockGetOverview(...args),
  getBidDashboardTracking: (...args: unknown[]) => mockGetTracking(...args),
}))

const mockGetCredit = vi.fn()
vi.mock('@/api/tenant/credit', () => ({
  getCreditAccount: (...args: unknown[]) => mockGetCredit(...args),
}))

function setupAuth(permissions: string[]) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 'u-1', username: 'alice', nickname: '张工' }
  auth.tenant = { id: 't-1', code: 'acme', name: '中建数科标书中心', tenantType: 'enterprise', isPlatform: false }
  auth.permissions = permissions
  return pinia
}

function mountHome(permissions: string[]) {
  const pinia = setupAuth(permissions)
  return mount(HomeView, {
    global: {
      plugins: [pinia, ElementPlus],
    },
  })
}

describe('HomeView（nova-bid-agent 业务指挥台）', () => {
  beforeEach(() => {
    pushMock.mockReset()
    mockGetOverview.mockReset()
    mockGetTracking.mockReset()
    mockGetCredit.mockReset()
  })

  it('有看板与积分权限时静默加载 KPI、积分与最近方案，并可一键进入工作台', async () => {
    mockGetOverview.mockResolvedValue({
      activeProposals: 6,
      activeMomPercent: 20,
      monthWords: 184500,
      todayWords: 12300,
      monthCompleted: 9,
      todayCompleted: 2,
      avgDurationDays: 2.4,
      avgDurationMomPercent: -15,
    })
    mockGetTracking.mockResolvedValue({
      list: [
        {
          proposalId: 'prop-101',
          projectId: 'proj-1',
          projectTitle: '智慧交通二期机电标',
          proposalName: '技术标主方案',
          deptName: '方案一部',
          ownerName: '张工',
          stageGroup: 'writing',
          stageLabel: '正文生成中',
          progressPercent: 72,
          totalWords: 45200,
          targetWords: 60000,
          updateTime: '2026-12-05T08:00:00.000Z',
        },
      ],
      total: 1,
    })
    mockGetCredit.mockResolvedValue({
      tenantId: 't-1',
      periodBalance: 800,
      bonusBalance: 250,
      totalBalance: 1050,
      periodGranted: 1000,
      periodStart: 0,
      periodEnd: 0,
      totalGranted: 1250,
      totalConsumed: 200,
    })

    const wrapper = mountHome(['bid:dashboard:view', 'tenant:credit:query', 'bid:project:query', 'kb:doc:query'])
    await flushPromises()

    expect(wrapper.find('h1').text()).toBe('nova-bid-agent')
    expect(wrapper.text()).toContain('你好，张工')
    expect(wrapper.text()).toContain('中建数科标书中心')
    expect(wrapper.text()).toContain('1,050')
    expect(wrapper.text()).toContain('184,500')
    expect(wrapper.text()).toContain('智慧交通二期机电标')
    expect(mockGetOverview).toHaveBeenCalledWith({ silentError: true })
    expect(mockGetTracking).toHaveBeenCalledWith({ pageNo: 1, pageSize: 5 }, { silentError: true })
    expect(mockGetCredit).toHaveBeenCalledWith({ silentError: true })

    const enterBtn = wrapper.findAll('button').find(b => b.text().includes('进入工作台'))
    expect(enterBtn).toBeDefined()
    await enterBtn!.trigger('click')
    expect(pushMock).toHaveBeenCalledWith('/bid/workbench/prop-101')
  })

  it('无看板与积分权限时不发起受保护请求，展示品牌导览与降级能力入口', async () => {
    const wrapper = mountHome(['demo:product:query'])
    await flushPromises()

    expect(mockGetOverview).not.toHaveBeenCalled()
    expect(mockGetTracking).not.toHaveBeenCalled()
    expect(mockGetCredit).not.toHaveBeenCalled()
    expect(wrapper.find('h1').text()).toBe('nova-bid-agent')
    expect(wrapper.text()).toContain('AI 驱动的智能招投标编标工作台')
    expect(wrapper.text()).toContain('AI 四步编标流水线')
  })

  it('到期租户遇到 300400002 且有积分权限时展示续费按钮并切换左栏标题为快速开始', async () => {
    mockGetOverview.mockRejectedValue(new ApiError('当前租户订阅已到期或未开通，请续费', 300400002))
    mockGetTracking.mockRejectedValue(new ApiError('当前租户订阅已到期或未开通，请续费', 300400002))
    mockGetCredit.mockResolvedValue({
      tenantId: 't-1',
      periodBalance: 0,
      bonusBalance: 0,
      totalBalance: 0,
      periodGranted: 0,
      periodStart: 0,
      periodEnd: 0,
      totalGranted: 0,
      totalConsumed: 0,
    })

    const wrapper = mountHome(['bid:dashboard:view', 'tenant:credit:query'])
    await flushPromises()

    expect(wrapper.text()).toContain('当前租户订阅已到期')
    expect(wrapper.text()).toContain('快速开始编标')
    expect(wrapper.text()).not.toContain('最近编标方案')
    const renewBtn = wrapper.findAll('button').find(b => b.text().includes('前往续费'))
    expect(renewBtn).toBeDefined()
    await renewBtn!.trigger('click')
    expect(pushMock).toHaveBeenCalledWith('/tenant/workspace')
  })

  it('到期租户无 tenant:credit:query 权限时不渲染前往续费按钮（防跳 404），改为提示联系管理员', async () => {
    mockGetOverview.mockRejectedValue(new ApiError('当前租户订阅已到期或未开通，请续费', 300400002))
    mockGetTracking.mockRejectedValue(new ApiError('当前租户订阅已到期或未开通，请续费', 300400002))

    const wrapper = mountHome(['bid:dashboard:view'])
    await flushPromises()

    expect(wrapper.text()).toContain('当前租户订阅已到期')
    expect(wrapper.text()).toContain('请联系租户管理员续费')
    const renewBtn = wrapper.findAll('button').find(b => b.text().includes('前往续费'))
    expect(renewBtn).toBeUndefined()
  })

  it('仅有看板权限而无 bid:project:query 权限时不渲染进入工作台按钮（防跳 404）', async () => {
    mockGetOverview.mockResolvedValue({
      activeProposals: 1,
      activeMomPercent: 0,
      monthWords: 1000,
      todayWords: 100,
      monthCompleted: 0,
      todayCompleted: 0,
      avgDurationDays: 1,
      avgDurationMomPercent: 0,
    })
    mockGetTracking.mockResolvedValue({
      list: [
        {
          proposalId: 'prop-202',
          projectId: 'proj-2',
          projectTitle: '某市水利枢纽工程',
          proposalName: '技术标方案',
          deptName: '工程部',
          ownerName: '李工',
          stageGroup: 'writing',
          stageLabel: '正文生成中',
          progressPercent: 40,
          totalWords: 8000,
          targetWords: 20000,
          updateTime: '2026-12-05T08:00:00.000Z',
        },
      ],
      total: 1,
    })

    const wrapper = mountHome(['bid:dashboard:view'])
    await flushPromises()

    expect(wrapper.text()).toContain('某市水利枢纽工程')
    const enterBtn = wrapper.findAll('button').find(b => b.text().includes('进入工作台'))
    expect(enterBtn).toBeUndefined()
  })

  it('有权限但尚无进行中方案时展示引导空状态与创建入口', async () => {
    mockGetOverview.mockResolvedValue({
      activeProposals: 0,
      activeMomPercent: 0,
      monthWords: 0,
      todayWords: 0,
      monthCompleted: 0,
      todayCompleted: 0,
      avgDurationDays: 0,
      avgDurationMomPercent: 0,
    })
    mockGetTracking.mockResolvedValue({ list: [], total: 0 })

    const wrapper = mountHome(['bid:dashboard:view', 'bid:project:query'])
    await flushPromises()

    expect(wrapper.text()).toContain('暂无进行中的技术标方案')
    const createBtn = wrapper.findAll('button').find(b => b.text().includes('前往标书项目'))
    expect(createBtn).toBeDefined()
    await createBtn!.trigger('click')
    expect(pushMock).toHaveBeenCalledWith('/bid/project')
  })
})
