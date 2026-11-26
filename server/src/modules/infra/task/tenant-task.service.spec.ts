import { afterEach, describe, expect, it, jest } from '@jest/globals'
import type { MessageEvent } from '@nestjs/common'
import type { ConfigService } from '@nestjs/config'
import type { Repository } from 'typeorm'

import { RedisService } from '../../../common/redis/redis.service'
import type { CreditService } from '../../tenant/credit/credit.service'
import type { EntitlementService } from '../../tenant/entitlement/entitlement.service'
import { AsyncTaskEntity } from '../entities/async-task.entity'
import { InfraErrorCode } from '../error-codes'
import { TaskQueueAdapter } from './task-queue.adapter'
import type { TaskSseEventPayload } from './task.types'
import { TenantTaskService } from './tenant-task.service'

function createConfig(): ConfigService {
  const map: Record<string, unknown> = {
    env: 'test',
    appRole: 'all',
    'redis.enabled': false,
    'redis.keyPrefix': 'nb:',
    'worker.concurrency': 2,
  }
  return { get: <T>(key: string) => map[key] as T } as unknown as ConfigService
}

describe('TenantTaskService（并发隔离 + SSE 推送 + 积分自动核销/解冻）', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111'
  const tenantB = '22222222-2222-4222-8222-222222222222'
  let redis: RedisService
  let queueAdapter: TaskQueueAdapter

  afterEach(async () => {
    await queueAdapter?.onModuleDestroy()
    await redis?.onModuleDestroy()
  })

  function buildService(maxConcurrentAiTasks = 2) {
    const config = createConfig()
    redis = new RedisService(config)
    redis.onModuleInit()
    queueAdapter = new TaskQueueAdapter(config, redis)
    queueAdapter.onModuleInit()

    const tasks = new Map<string, AsyncTaskEntity>()
    const taskRepo = {
      create: jest.fn((partial: Partial<AsyncTaskEntity>) => Object.assign(new AsyncTaskEntity(), partial)),
      save: jest.fn((entity: AsyncTaskEntity) => {
        if (!entity.createTime)
          entity.createTime = new Date()
        tasks.set(entity.id, entity)
        return Promise.resolve(entity)
      }),
      findOne: jest.fn((opts: { where: { id: string, tenantId: string } }) => {
        const item = tasks.get(opts.where.id)
        if (item?.tenantId !== opts.where.tenantId)
          return Promise.resolve(null)
        return Promise.resolve(item)
      }),
      findAndCount: jest.fn(() => Promise.resolve([[...tasks.values()], tasks.size])),
    } as unknown as Repository<AsyncTaskEntity>

    const entitlementService = {
      getPlanTier: jest.fn(() => Promise.resolve('pro' as const)),
      getMaxConcurrentAiTasks: jest.fn(() => Promise.resolve(maxConcurrentAiTasks)),
    } as unknown as EntitlementService

    const reserveMock = jest.fn(() => Promise.resolve({ reservationId: 'res-001' }))
    const settleMock = jest.fn(() => Promise.resolve({ status: 'settled' }))
    const cancelMock = jest.fn(() => Promise.resolve({ status: 'cancelled' }))
    const creditService = {
      reserve: reserveMock,
      settle: settleMock,
      cancelReservation: cancelMock,
    } as unknown as CreditService

    const service = new TenantTaskService(taskRepo, redis, entitlementService, creditService, queueAdapter)
    service.onModuleInit()
    return { service, reserveMock, settleMock, cancelMock, tasks }
  }

  it('超过租户并发上限时抛出 TASK_CONCURRENT_QUOTA_EXCEEDED，不影响其他租户', async () => {
    const { service } = buildService(1)
    let releaseFirst!: () => void
    const blocker = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    service.registerHandler('slow_job', async () => {
      await blocker
      return { actualCredits: 5 }
    })

    const t1 = await service.submit({
      tenantId: tenantA,
      operatorId: 'u1',
      taskType: 'slow_job',
      payload: {},
    })
    expect(t1.status).toBe('pending')

    // 租户 A 并发上限 = 1，第二个任务应被拒绝
    await expect(
      service.submit({
        tenantId: tenantA,
        operatorId: 'u1',
        taskType: 'slow_job',
        payload: {},
      }),
    ).rejects.toMatchObject({
      code: InfraErrorCode.TASK_CONCURRENT_QUOTA_EXCEEDED.code,
    })

    // 租户 B 拥有独立并发槽位，可正常提交
    const tb = await service.submit({
      tenantId: tenantB,
      operatorId: 'u2',
      taskType: 'slow_job',
      payload: {},
    })
    expect(tb.id).toBeTruthy()

    releaseFirst()
    await new Promise(resolve => setTimeout(resolve, 30))
  })

  it('全链路执行成功时实时推送 SSE 并按实际消耗结算积分；跨租户订阅被拒', async () => {
    const { service, reserveMock, settleMock } = buildService(2)
    service.registerHandler('bid_generate', async (_ctx, helpers) => {
      await new Promise(resolve => setTimeout(resolve, 15))
      await helpers.reportProgress(50, '正在撰写第三章', '正文片段A')
      return {
        resultSummary: { wordCount: 1200 },
        actualCredits: 18,
      }
    })

    const task = await service.submit({
      tenantId: tenantA,
      operatorId: 'u1',
      taskType: 'bid_generate',
      payload: { projectId: 'p1' },
      estimatedCredits: 30,
    })

    // 跨租户订阅必须拒绝
    await expect(service.createTaskStream(task.id, tenantB)).rejects.toMatchObject({
      code: InfraErrorCode.TASK_NOT_EXISTS.code,
    })

    const events: TaskSseEventPayload[] = []
    const stream$ = await service.createTaskStream(task.id, tenantA)
    await new Promise<void>((resolve, reject) => {
      stream$.subscribe({
        next: (ev: MessageEvent) => events.push(ev.data as TaskSseEventPayload),
        complete: () => resolve(),
        error: err => reject(err instanceof Error ? err : new Error(String(err))),
      })
    })

    expect(events[0]?.eventType).toBe('snapshot')
    expect(events.some(e => e.eventType === 'chunk' && e.chunk === '正文片段A')).toBe(true)
    expect(events[events.length - 1]?.eventType).toBe('completed')
    expect(events[events.length - 1]?.progress).toBe(100)
    expect(reserveMock).toHaveBeenCalledTimes(1)
    expect(settleMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenantA,
        reservationId: 'res-001',
        actualAmount: 18,
        finalize: true,
      }),
    )
  })

  it('任务执行失败时自动调用 cancelReservation 原路解冻积分', async () => {
    const { service, cancelMock } = buildService(2)
    service.registerHandler('fail_job', () => Promise.reject(new Error('模型调用超时')))

    const task = await service.submit({
      tenantId: tenantA,
      operatorId: 'u1',
      taskType: 'fail_job',
      payload: {},
      estimatedCredits: 25,
    })

    await new Promise(resolve => setTimeout(resolve, 40))

    const detail = await service.getDetail(task.id, tenantA)
    expect(detail.status).toBe('failed')
    expect(detail.errorMessage).toContain('模型调用超时')
    expect(cancelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenantA,
        reservationId: 'res-001',
      }),
    )
  })
})
