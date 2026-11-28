/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: BidDashboardService 单元测试：覆盖 KPI 汇总、4 阶段占比与部门/人员效能聚合
 */
import type { Repository } from 'typeorm'

import { BidDashboardService } from './bid-dashboard.service'
import type { DeptEntity } from '../../system/entities/dept.entity'
import type { UserEntity } from '../../system/entities/user.entity'
import type { BidChapterEntity } from '../entities/bid-chapter.entity'
import type { BidProjectEntity } from '../entities/bid-project.entity'
import type { BidProposalEntity } from '../entities/bid-proposal.entity'

describe('BidDashboardService', () => {
  const now = new Date()
  const mockProposals: Partial<BidProposalEntity>[] = [
    {
      id: 'p-1',
      projectId: 'proj-1',
      name: '技术标 A',
      deptId: 'd-1',
      creator: 'u-1',
      stage: 'step4_writing',
      totalWords: 4500,
      targetPages: 20,
      createTime: new Date(now.getTime() - 2 * 86_400_000),
      updateTime: now,
      exportedAt: null,
    },
    {
      id: 'p-2',
      projectId: 'proj-2',
      name: '技术标 B',
      deptId: 'd-1',
      creator: 'u-1',
      stage: 'exported',
      totalWords: 8000,
      targetPages: 30,
      createTime: new Date(now.getTime() - 3 * 86_400_000),
      updateTime: now,
      exportedAt: now,
    },
  ]

  function createService() {
    const qb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(mockProposals),
    }
    const proposalRepo = { createQueryBuilder: jest.fn().mockReturnValue(qb) } as unknown as Repository<BidProposalEntity>
    const projectRepo = {
      find: jest.fn().mockResolvedValue([
        { id: 'proj-1', title: '市政道路项目' },
        { id: 'proj-2', title: '智慧管廊项目' },
      ]),
    } as unknown as Repository<BidProjectEntity>
    const chapterRepo = {
      find: jest.fn().mockResolvedValue([
        { proposalId: 'p-1', status: 'generated', actualWords: 2000 },
        { proposalId: 'p-1', status: 'pending', actualWords: 0 },
      ]),
    } as unknown as Repository<BidChapterEntity>
    const deptRepo = {
      find: jest.fn().mockResolvedValue([{ id: 'd-1', name: '工程一部' }]),
    } as unknown as Repository<DeptEntity>
    const userRepo = {
      find: jest.fn().mockResolvedValue([{ id: 'u-1', username: 'zhangsan', nickname: '张三' }]),
    } as unknown as Repository<UserEntity>

    return new BidDashboardService(proposalRepo, projectRepo, chapterRepo, deptRepo, userRepo)
  }

  it('正确计算 4 大 KPI、阶段占比、效能排行与追踪进度', async () => {
    const service = createService()

    const overview = await service.getOverview()
    expect(overview.activeProposals).toBe(1)
    expect(overview.monthCompleted).toBe(1)
    expect(overview.monthWords).toBe(12500)
    expect(overview.avgDurationDays).toBeGreaterThanOrEqual(2.9)

    const stages = await service.getStageDistribution('30d')
    expect(stages.find(s => s.stage === 'writing')?.count).toBe(1)
    expect(stages.find(s => s.stage === 'exported')?.count).toBe(1)

    const eff = await service.getEfficiency({ range: '30d', dimension: 'dept' })
    expect(eff[0]).toEqual({
      id: 'd-1',
      name: '工程一部',
      projectCount: 2,
      proposalCount: 2,
      totalWords: 12500,
    })

    const tracking = await service.getTracking({ pageNo: 1, pageSize: 10 })
    expect(tracking.total).toBe(2)
    expect(tracking.list.find(i => i.proposalId === 'p-1')?.progressPercent).toBe(50)
    expect(tracking.list.find(i => i.proposalId === 'p-2')?.progressPercent).toBe(100)
  })
})
