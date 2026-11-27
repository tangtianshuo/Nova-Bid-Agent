import { describe, expect, it, jest } from '@jest/globals'

import { DEFAULT_BID_STYLE_CONFIG } from '../bid.constants'
import { BidTaskHandler } from './bid-task.handler'
import type { BidProjectEntity } from '../entities/bid-project.entity'
import type { BidProposalEntity } from '../entities/bid-proposal.entity'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'

function createHelpers() {
  return {
    reportProgress: jest.fn(() => Promise.resolve()),
    settlePartialCredits: jest.fn(() => Promise.resolve()),
  }
}

describe('BidTaskHandler（bid.tender.parse）', () => {
  it('正常解析招标与清单文件，写回 parsedTenderMarkdown 与 scoringCriteria 并置 parseStatus=ready', async () => {
    const project: Partial<BidProjectEntity> = {
      id: 'proj-1',
      tenantId: TENANT_A,
      title: '高标准农田建设项目',
      tenderFileIds: ['file-t1'],
      boqFileIds: ['file-b1'],
      drawingFileIds: [],
      parseStatus: 'parsing',
    }
    const projectRepo = {
      findOne: jest.fn(() => Promise.resolve(project)),
      save: jest.fn((p: Partial<BidProjectEntity>) => Promise.resolve(p)),
    }
    const proposalRepo = {
      findOne: jest.fn(() => Promise.resolve(null)),
      save: jest.fn((p: Partial<BidProposalEntity>) => Promise.resolve(p)),
    }
    const storageService = {
      readBuffer: jest.fn((fileId: string) => Promise.resolve({
        asset: { id: fileId, originalName: fileId === 'file-t1' ? '招标文件.docx' : '清单.xlsx', mimeType: 'application/octet-stream' },
        buffer: Buffer.from('mock'),
      })),
    }
    const docParser = {
      parse: jest.fn(({ filename }: { filename: string }) => Promise.resolve({
        markdown: filename.includes('招标') ? '# 第一章 招标公告\n必须采用暗标评审' : '## 清单\n| 项目 | 数量 |\n| --- | --- |\n| 土方 | 100 |',
        plainText: 'mock',
        tables: [],
        images: [],
      })),
    }
    const llmService = {
      generateStructuredJson: jest.fn(() => Promise.resolve({
        data: {
          tenderRequirements: '采用暗标评审',
          bidComposition: '第一章 施工组织设计',
          scoringCriteria: [
            { category: '施工方案', item: '总体部署', maxScore: 20, detail: '合理可行' },
          ],
          boqSummary: '含土方 100 方',
          drawingSummary: '',
        },
        usage: { promptTokens: 100, completionTokens: 80, totalTokens: 180 },
        model: 'mock:gpt-4o-mini',
      })),
    }
    const taskService = { registerHandler: jest.fn() }

    const handler = new BidTaskHandler(
      projectRepo as never,
      proposalRepo as never,
      storageService as never,
      docParser as never,
      llmService as never,
      taskService as never,
    )

    const result = await handler.handleTenderParse(
      {
        taskId: 'task-1',
        taskType: 'bid.tender.parse',
        tenantId: TENANT_A,
        operatorId: 'user-1',
        planTier: 'pro',
        creditReservationId: null,
        traceId: 'trace-1',
        payload: { projectId: 'proj-1', extractDarkBidStyle: false },
      },
      createHelpers(),
    )

    expect(project.parseStatus).toBe('ready')
    expect(project.parsedTenderMarkdown).toContain('招标文件.docx')
    expect(project.parsedTenderMarkdown).toContain('清单.xlsx')
    expect(project.scoringCriteria).toHaveLength(1)
    expect(project.scoringCriteria?.[0].id).toBe('sc-1')
    expect(project.tenderRequirements).toBe('采用暗标评审')
    expect(result.resultSummary).toMatchObject({ projectId: 'proj-1', criteriaCount: 1 })
  })

  it('extractDarkBidStyle=true 且传入 proposalId 时将暗标样式建议合并回填至 bid_proposal.styleConfig', async () => {
    const project: Partial<BidProjectEntity> = {
      id: 'proj-1',
      tenantId: TENANT_A,
      title: '暗标项目',
      tenderFileIds: ['file-t1'],
      boqFileIds: [],
      drawingFileIds: [],
      parseStatus: 'parsing',
    }
    const proposal: Partial<BidProposalEntity> = {
      id: 'prop-1',
      tenantId: TENANT_A,
      projectId: 'proj-1',
      styleConfig: { ...DEFAULT_BID_STYLE_CONFIG, darkBidMode: false, bwImages: false },
    }
    const projectRepo = {
      findOne: jest.fn(() => Promise.resolve(project)),
      save: jest.fn((p: Partial<BidProjectEntity>) => Promise.resolve(p)),
    }
    const proposalRepo = {
      findOne: jest.fn(() => Promise.resolve(proposal)),
      save: jest.fn((p: Partial<BidProposalEntity>) => Promise.resolve(p)),
    }
    const storageService = {
      readBuffer: jest.fn(() => Promise.resolve({
        asset: { id: 'file-t1', originalName: '招标.txt', mimeType: 'text/plain' },
        buffer: Buffer.from('暗标'),
      })),
    }
    const docParser = {
      parse: jest.fn(() => Promise.resolve({ markdown: '暗标', plainText: '暗标', tables: [], images: [] })),
    }
    const llmService = {
      generateStructuredJson: jest.fn(() => Promise.resolve({
        data: {
          tenderRequirements: '暗标要求',
          bidComposition: '目录',
          scoringCriteria: [],
          darkBidStyleSuggestion: { darkBidMode: true, bwImages: true, stripSpaces: true },
        },
        usage: { promptTokens: 50, completionTokens: 50, totalTokens: 100 },
        model: 'mock:gpt-4o-mini',
      })),
    }
    const taskService = { registerHandler: jest.fn() }

    const handler = new BidTaskHandler(
      projectRepo as never,
      proposalRepo as never,
      storageService as never,
      docParser as never,
      llmService as never,
      taskService as never,
    )

    const result = await handler.handleTenderParse(
      {
        taskId: 'task-2',
        taskType: 'bid.tender.parse',
        tenantId: TENANT_A,
        operatorId: 'user-1',
        planTier: 'pro',
        creditReservationId: null,
        traceId: 'trace-2',
        payload: { projectId: 'proj-1', proposalId: 'prop-1', extractDarkBidStyle: true },
      },
      createHelpers(),
    )

    expect(proposal.styleConfig?.darkBidMode).toBe(true)
    expect(proposal.styleConfig?.bwImages).toBe(true)
    expect(proposal.styleConfig?.stripSpaces).toBe(true)
    expect(proposalRepo.save).toHaveBeenCalledTimes(1)
    expect(result.resultSummary).toMatchObject({ darkBidStyleApplied: true })
  })

  it('解析或 LLM 调用抛错时将 bid_project.parseStatus 置为 failed 并记录 parseErrorMessage 后向上抛错', async () => {
    const project: Partial<BidProjectEntity> = {
      id: 'proj-1',
      tenantId: TENANT_A,
      title: '异常项目',
      tenderFileIds: ['file-bad'],
      boqFileIds: [],
      drawingFileIds: [],
      parseStatus: 'parsing',
    }
    const projectRepo = {
      findOne: jest.fn(() => Promise.resolve(project)),
      save: jest.fn((p: Partial<BidProjectEntity>) => Promise.resolve(p)),
    }
    const proposalRepo = { findOne: jest.fn(), save: jest.fn() }
    const storageService = {
      readBuffer: jest.fn(() => Promise.reject(new Error('S3 对象读取超时'))),
    }
    const docParser = { parse: jest.fn() }
    const llmService = { generateStructuredJson: jest.fn() }
    const taskService = { registerHandler: jest.fn() }

    const handler = new BidTaskHandler(
      projectRepo as never,
      proposalRepo as never,
      storageService as never,
      docParser as never,
      llmService as never,
      taskService as never,
    )

    await expect(
      handler.handleTenderParse(
        {
          taskId: 'task-3',
          taskType: 'bid.tender.parse',
          tenantId: TENANT_A,
          operatorId: 'user-1',
          planTier: 'pro',
          creditReservationId: null,
          traceId: 'trace-3',
          payload: { projectId: 'proj-1' },
        },
        createHelpers(),
      ),
    ).rejects.toThrow('S3 对象读取超时')

    expect(project.parseStatus).toBe('failed')
    expect(project.parseErrorMessage).toContain('S3 对象读取超时')
  })
})
