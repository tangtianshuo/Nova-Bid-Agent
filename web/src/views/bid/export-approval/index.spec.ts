/**
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 技术标导出审批中心页（BidExportApproval）Vitest 单测
 */
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import BidExportApprovalPage from './index.vue'

const mockGetPage = vi.fn()
const mockApprove = vi.fn()
const mockReject = vi.fn()
const mockGetDownload = vi.fn()

vi.mock('@/api/bid/export-approval', () => ({
  getBidExportApprovalPage: (...args: unknown[]) => (mockGetPage as (...a: unknown[]) => unknown)(...args),
  approveBidExport: (...args: unknown[]) => (mockApprove as (...a: unknown[]) => unknown)(...args),
  rejectBidExport: (...args: unknown[]) => (mockReject as (...a: unknown[]) => unknown)(...args),
  getBidExportDownload: (...args: unknown[]) => (mockGetDownload as (...a: unknown[]) => unknown)(...args),
}))

describe('BidExportApprovalPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetPage.mockResolvedValue({
      list: [
        {
          id: 101,
          projectId: 10,
          projectTitle: '市政道路升级改造工程',
          proposalId: 20,
          proposalName: '技术标方案 A',
          applicantId: 1,
          contentHash: 'hash-1',
          deltaWords: 3200,
          cumulativeWords: 12000,
          physicalPageCount: 24,
          status: 'pending',
          approverId: null,
          approvedAt: null,
          rejectReason: null,
          exportDocxFileId: null,
          exportPdfFileId: null,
          exportTaskId: null,
          createTime: '2026-11-27T10:00:00Z',
        },
        {
          id: 102,
          projectId: 10,
          projectTitle: '市政道路升级改造工程',
          proposalId: 20,
          proposalName: '技术标方案 B',
          applicantId: 1,
          contentHash: 'hash-0',
          deltaWords: 1500,
          cumulativeWords: 8800,
          physicalPageCount: 18,
          status: 'expired',
          approverId: 1,
          approvedAt: '2026-11-27T09:00:00Z',
          rejectReason: null,
          exportDocxFileId: 99,
          exportPdfFileId: null,
          exportTaskId: null,
          createTime: '2026-11-27T08:00:00Z',
        },
      ],
      total: 2,
    })
    mockApprove.mockResolvedValue({ id: 101, status: 'approved', exportTaskId: 88 })
  })

  it('渲染待审批/已处理/审批历史三视图与已失效标签，点击同意调用审批接口', async () => {
    const wrapper = mount(BidExportApprovalPage, {
      global: {
        plugins: [ElementPlus],
        directives: {
          hasPermi: () => undefined,
        },
        stubs: {
          N1Table: {
            props: ['data', 'columns', 'loading'],
            template: `
              <div class="n1-table-stub">
                <div v-for="row in data" :key="row.id" class="row-item">
                  <span class="row-title">{{ row.proposalName }}</span>
                  <slot name="status" :row="row" />
                  <slot name="action" :row="row" />
                </div>
              </div>
            `,
          },
        },
      },
    })

    await flushPromises()

    expect(mockGetPage).toHaveBeenCalledWith({
      pageNo: 1,
      pageSize: 10,
      tab: 'pending',
    })
    expect(wrapper.text()).toContain('待审批')
    expect(wrapper.text()).toContain('已处理')
    expect(wrapper.text()).toContain('审批历史')
    expect(wrapper.text()).toContain('已同意（已失效）')

    const approveBtn = wrapper.findAll('button').find(btn => btn.text().trim() === '同意')
    expect(approveBtn).toBeDefined()
    await approveBtn!.trigger('click')
    await flushPromises()

    expect(mockApprove).toHaveBeenCalledWith(101)
    expect(mockGetPage).toHaveBeenCalledTimes(2)
  })
})
