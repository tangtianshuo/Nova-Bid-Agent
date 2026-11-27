import { describe, expect, it, jest } from '@jest/globals'

import { requestContext } from '../../../common/context/request-context'
import { BID_APPENDIX_PRESETS } from '../bid.constants'
import { BidErrorCode } from '../error-codes'
import { BidAppendixService } from './bid-appendix.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'

describe('BidAppendixService 工程专项附表', () => {
  it('返回 5 类工程附表系统预设表样并支持插入指定章节正文', async () => {
    const appendix = {
      id: 'app-1',
      tenantId: TENANT_A,
      proposalId: 'prop-1',
      chapterId: null as string | null,
      appendixType: 'machinery' as const,
      title: '机械设备表',
      templateSource: 'system' as const,
      columnsSchema: BID_APPENDIX_PRESETS.machinery.columns.slice(0, 2),
      rowsData: [{ seq: '1', name: '挖掘机' }],
      chartConfig: null,
    }
    const chapter = {
      id: 'ch-1',
      tenantId: TENANT_A,
      proposalId: 'prop-1',
      contentHtml: '<p>原正文</p>',
    }
    const saveChapterContent = jest.fn(() => Promise.resolve({}))
    const service = new BidAppendixService(
      {
        findOne: jest.fn(({ where }: { where: { id: string, tenantId: string } }) =>
          Promise.resolve(where.id === 'app-1' && where.tenantId === TENANT_A ? appendix : null)),
        save: jest.fn((e: unknown) => Promise.resolve(e)),
      } as never,
      { findOne: jest.fn(() => Promise.resolve({ id: 'prop-1', tenantId: TENANT_A })) } as never,
      {
        findOne: jest.fn(({ where }: { where: { id: string, proposalId: string } }) =>
          Promise.resolve(where.id === 'ch-1' && where.proposalId === 'prop-1' ? chapter : null)),
      } as never,
      { submit: jest.fn(() => Promise.resolve({ id: 'task-app-1' })) } as never,
      { saveChapterContent } as never,
    )

    expect(service.getPresets()).toHaveLength(5)

    await requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
      service.insertToChapter('app-1', 'ch-1'))

    expect(saveChapterContent).toHaveBeenCalledWith(
      'ch-1',
      expect.objectContaining({ contentHtml: expect.stringContaining('<table>') }),
    )
    expect(appendix.chapterId).toBe('ch-1')

    await expect(
      requestContext.run({ tenantId: TENANT_A, userTenantId: TENANT_A, isPlatformAdmin: false }, () =>
        service.insertToChapter('app-1', 'other-ch')),
    ).rejects.toMatchObject({ code: BidErrorCode.CHAPTER_NOT_EXISTS.code })
  })
})
