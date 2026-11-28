/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: DarkBidAuditSkill 与 BidAuditService 单元测试：验证企业名、手机号、占位符、人名、自定义禁词识别与一键脱敏修复
 */
import type { Repository } from 'typeorm'

import { DarkBidAuditSkill } from '../agent/skills/dark-bid-audit.skill'
import { DEFAULT_BID_STYLE_CONFIG } from '../bid.constants'
import { BidAuditService } from './bid-audit.service'
import type { BidChapterService } from '../chapter/bid-chapter.service'
import type { BidChapterVersionEntity } from '../entities/bid-chapter-version.entity'
import type { BidChapterEntity } from '../entities/bid-chapter.entity'
import type { BidProposalEntity } from '../entities/bid-proposal.entity'

describe('DarkBidAuditSkill & BidAuditService', () => {
  it('DarkBidAuditSkill 应准确检出企业名、手机号、占位符、项目经理姓名与暗标页眉违规', () => {
    const skill = new DarkBidAuditSkill()
    const report = skill.scan({
      darkBidMode: true,
      includeHeader: true,
      headerText: '星河建设有限公司技术标',
      customForbiddenTerms: ['星河建工'],
      chapters: [
        {
          id: 'ch-1',
          numbering: '1.1',
          title: '施工总体部署',
          contentHtml: '<p>本项目由中建星河建设工程有限公司承建，简称星河建工。项目经理：张三，联系电话13800138000，混凝土标号[待补充]。</p>',
        },
      ],
    })

    expect(report.riskLevel).toBe('danger')
    expect(report.score).toBeLessThan(50)
    expect(report.summary.high).toBeGreaterThanOrEqual(4)
    expect(report.issues.some(i => i.matchedText.includes('建设工程有限公司'))).toBe(true)
    expect(report.issues.some(i => i.matchedText === '13800138000')).toBe(true)
    expect(report.issues.some(i => i.matchedText === '[待补充]')).toBe(true)
    expect(report.issues.some(i => i.matchedText === '张三')).toBe(true)
    expect(report.issues.some(i => i.category === 'style_config')).toBe(true)
  })

  it('BidAuditService.autoFixDarkBid 应批量脱敏正文、生成版本快照并刷新方案统计', async () => {
    const skill = new DarkBidAuditSkill()
    const chapterData: Partial<BidChapterEntity> = {
      id: 'ch-1',
      proposalId: 'prop-1',
      numbering: '1.1',
      title: '施工方案',
      contentHtml: '<p>由华泰建筑工程有限公司负责，联系电话13912345678，材料参数[待补充]。</p>',
      contentJson: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: '由华泰建筑工程有限公司负责，联系电话13912345678，材料参数[待补充]。' }],
          },
        ],
      },
      currentVersion: 1,
      actualWords: 36,
    }

    const proposalRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'prop-1',
        styleConfig: { ...DEFAULT_BID_STYLE_CONFIG, darkBidMode: true, includeHeader: false },
      }),
    } as unknown as Repository<BidProposalEntity>

    const chapterRepo = {
      find: jest.fn().mockImplementation(() => Promise.resolve([chapterData])),
      findOne: jest.fn().mockImplementation(() => Promise.resolve(chapterData)),
      save: jest.fn().mockImplementation((entity: Partial<BidChapterEntity>) => {
        Object.assign(chapterData, entity)
        return Promise.resolve(chapterData)
      }),
    } as unknown as Repository<BidChapterEntity>

    const versionRepo = {
      create: jest.fn((v: unknown) => v),
      save: jest.fn().mockResolvedValue({}),
    } as unknown as Repository<BidChapterVersionEntity>

    const recalculateProposalStats = jest.fn().mockResolvedValue(undefined)
    const chapterService = {
      recalculateProposalStats,
    } as unknown as BidChapterService

    const service = new BidAuditService(proposalRepo, chapterRepo, versionRepo, skill, chapterService)
    const result = await service.autoFixDarkBid('prop-1')

    expect(result.fixedChapterCount).toBe(1)
    expect(result.fixedIssueCount).toBe(3)
    expect(result.remainingReport.riskLevel).toBe('safe')
    expect(result.remainingReport.score).toBe(100)
    expect(chapterData.contentHtml).not.toContain('华泰建筑工程有限公司')
    expect(chapterData.contentHtml).not.toContain('13912345678')
    expect(chapterData.contentHtml).not.toContain('[待补充]')
    expect(recalculateProposalStats).toHaveBeenCalledTimes(1)
  })
})
