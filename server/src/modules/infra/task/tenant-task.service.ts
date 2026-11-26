/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户异步任务中心服务：租户并发任务上限隔离、套餐优先级入队、三段式积分自动联动、Redis Pub/Sub 驱动 SSE 推送
 */

import { Injectable, Logger, type MessageEvent, OnModuleInit } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { randomUUID } from 'node:crypto'
import { Observable } from 'rxjs'
import type { FindOptionsWhere, Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { BusinessError, businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RedisService } from '../../../common/redis/redis.service'
import { CreditService } from '../../tenant/credit/credit.service'
import { EntitlementService } from '../../tenant/entitlement/entitlement.service'
import { TIER_TASK_PRIORITY } from '../../tenant/tenant.constants'
import { AsyncTaskEntity, type AsyncTaskStatus } from '../entities/async-task.entity'
import { InfraErrorCode } from '../error-codes'
import type { AsyncTaskPageDto, AsyncTaskVo } from './dto/task.dto'
import { TaskQueueAdapter } from './task-queue.adapter'
import type { TaskSseEventPayload, TenantJobContext, TenantTaskHandler } from './task.types'

/** 单个任务在并发槽位中的最长占用 TTL（防 Worker 崩溃导致槽位永不释放） */
const CONCURRENCY_SLOT_TTL_SEC = 3600

export interface SubmitTenantTaskParams<TPayload extends Record<string, unknown> = Record<string, unknown>> {
  tenantId?: string
  operatorId?: string | null
  taskType: string
  bizType?: string
  bizId?: string
  payload: TPayload
  payloadSummary?: Record<string, unknown>
  /** 若 > 0，提交前自动三段式预冻结积分，完成实扣、失败原路解冻 */
  estimatedCredits?: number
  idempotencyKey?: string
}

@Injectable()
export class TenantTaskService implements OnModuleInit {
  private readonly logger = new Logger(TenantTaskService.name)
  private readonly handlers = new Map<string, TenantTaskHandler>()

  constructor(
    @InjectRepository(AsyncTaskEntity)
    private readonly taskRepo: Repository<AsyncTaskEntity>,
    private readonly redisService: RedisService,
    private readonly entitlementService: EntitlementService,
    private readonly creditService: CreditService,
    private readonly queueAdapter: TaskQueueAdapter,
  ) {}

  onModuleInit(): void {
    this.queueAdapter.startConsumer(ctx => this.executeJob(ctx))
  }

  /** 注册具体业务任务处理器（供 M4 及后续 AI 编标模块在 onModuleInit 注册） */
  registerHandler<TPayload extends Record<string, unknown>>(
    taskType: string,
    handler: TenantTaskHandler<TPayload>,
  ): void {
    this.handlers.set(taskType, handler)
  }

  /**
   * 提交多租户异步任务：
   * 1. 校验租户并发 AI 任务配额（防吵闹邻居）；
   * 2. 如需计费则预冻结共享积分（失败回滚并发槽位）；
   * 3. 落库持久化任务并按套餐优先级推入 BullMQ。
   */
  async submit<TPayload extends Record<string, unknown>>(
    params: SubmitTenantTaskParams<TPayload>,
  ): Promise<AsyncTaskVo> {
    const tenantId = params.tenantId ?? requestContext.getTenantIdOrPlatform()
    const operatorId = params.operatorId !== undefined ? params.operatorId : (requestContext.userId ?? null)

    const [planTier, maxConcurrent] = await Promise.all([
      this.entitlementService.getPlanTier(tenantId),
      this.entitlementService.getMaxConcurrentAiTasks(tenantId),
    ])

    const preTaskId = randomUUID()
    const slotKey = this.concurrencySlotKey(tenantId)
    const acquired = await this.redisService.acquireConcurrencySlot(
      slotKey,
      maxConcurrent,
      preTaskId,
      CONCURRENCY_SLOT_TTL_SEC,
    )
    if (!acquired) {
      throw businessError(InfraErrorCode.TASK_CONCURRENT_QUOTA_EXCEEDED.message, {
        code: InfraErrorCode.TASK_CONCURRENT_QUOTA_EXCEEDED,
      })
    }

    let creditReservationId: string | null = null
    try {
      if (params.estimatedCredits && params.estimatedCredits > 0) {
        const res = await this.creditService.reserve({
          tenantId,
          memberId: operatorId,
          estimatedAmount: params.estimatedCredits,
          bizType: params.bizType ?? params.taskType,
          bizId: params.bizId ?? preTaskId,
          idempotencyKey: params.idempotencyKey ?? `task:${preTaskId}`,
          remark: `异步任务预冻结（${params.taskType}）`,
        })
        creditReservationId = res.reservationId
      }

      const entity = await this.taskRepo.save(
        this.taskRepo.create({
          id: preTaskId,
          tenantId,
          operatorId,
          taskType: params.taskType,
          bizType: params.bizType ?? null,
          bizId: params.bizId ?? null,
          status: 'pending',
          progress: 0,
          stageMessage: '任务已入队，等待执行',
          payloadSummary: params.payloadSummary ?? null,
          resultSummary: null,
          errorCode: null,
          errorMessage: null,
          creditReservationId,
          startedAt: null,
          finishedAt: null,
        }),
      )

      const ctx: TenantJobContext<TPayload> = {
        taskId: entity.id,
        tenantId,
        operatorId,
        planTier,
        taskType: params.taskType,
        payload: params.payload,
        creditReservationId,
        traceId: randomUUID(),
      }
      await this.queueAdapter.enqueue(ctx, TIER_TASK_PRIORITY[planTier])
      return this.toVo(entity)
    }
    catch (err) {
      await this.redisService.releaseConcurrencySlot(slotKey, preTaskId)
      if (creditReservationId) {
        await this.creditService.cancelReservation({
          tenantId,
          reservationId: creditReservationId,
          reason: '任务入队异常自动解冻',
        }).catch((e: unknown) => this.logger.warn(`入队失败解冻异常：${(e as Error).message}`))
      }
      throw err
    }
  }

  /** Worker 侧统一执行入口：自动重建租户 ALS 上下文、驱动进度上报、完成核销积分与失败自动解冻 */
  async executeJob(ctx: TenantJobContext): Promise<void> {
    const slotKey = this.concurrencySlotKey(ctx.tenantId)
    await requestContext.run(
      {
        tenantId: ctx.tenantId,
        userId: ctx.operatorId ?? undefined,
        userTenantId: ctx.tenantId,
        isPlatformAdmin: false,
      },
      async () => {
        const task = await this.taskRepo.findOne({ where: { id: ctx.taskId, tenantId: ctx.tenantId } })
        if (!task || task.status === 'cancelled') {
          await this.redisService.releaseConcurrencySlot(slotKey, ctx.taskId)
          return
        }

        const handler = this.handlers.get(ctx.taskType)
        if (!handler) {
          await this.markFailed(task, 'HANDLER_NOT_FOUND', `未注册任务处理器：${ctx.taskType}`)
          await this.redisService.releaseConcurrencySlot(slotKey, ctx.taskId)
          return
        }

        task.status = 'running'
        task.startedAt = new Date()
        task.progress = 5
        task.stageMessage = '任务开始执行'
        await this.taskRepo.save(task)
        await this.publishEvent(task, 'progress')

        try {
          const result = await handler(ctx, {
            reportProgress: async (progress, stageMessage, chunk) => {
              const clamped = Math.max(0, Math.min(99, Math.round(progress)))
              task.progress = clamped
              task.stageMessage = stageMessage
              await this.taskRepo.save(task)
              await this.publishEvent(task, chunk ? 'chunk' : 'progress', chunk)
            },
            settlePartialCredits: async (actualAmount, stepKey, remark) => {
              if (!task.creditReservationId || actualAmount <= 0)
                return
              await this.creditService.settle({
                tenantId: ctx.tenantId,
                reservationId: task.creditReservationId,
                actualAmount,
                idempotencyKey: `task:${task.id}:step:${stepKey}`,
                finalize: false,
                remark,
              })
            },
          })

          // 终态结算：按实扣核销并释放余量
          if (task.creditReservationId) {
            await this.creditService.settle({
              tenantId: ctx.tenantId,
              reservationId: task.creditReservationId,
              actualAmount: result?.actualCredits ?? 0,
              idempotencyKey: `task:${task.id}:final`,
              finalize: true,
              remark: `任务完成结算（${task.taskType}）`,
            })
          }

          task.status = 'completed'
          task.progress = 100
          task.stageMessage = '执行完成'
          task.resultSummary = result?.resultSummary ?? null
          task.finishedAt = new Date()
          await this.taskRepo.save(task)
          await this.publishEvent(task, 'completed')
        }
        catch (err) {
          const code = err instanceof BusinessError ? String(err.code) : 'TASK_EXECUTION_ERROR'
          const message = (err as Error)?.message ?? '任务执行失败'
          await this.markFailed(task, code, message)
        }
        finally {
          await this.redisService.releaseConcurrencySlot(slotKey, ctx.taskId)
        }
      },
    )
  }

  /** 主动取消排队中或执行中的任务，并自动解冻未核销积分 */
  async cancel(
    taskId: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<AsyncTaskVo> {
    const task = await this.taskRepo.findOne({ where: { id: taskId, tenantId } })
    if (!task) {
      throw businessError(InfraErrorCode.TASK_NOT_EXISTS.message, {
        code: InfraErrorCode.TASK_NOT_EXISTS,
      })
    }
    if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
      throw businessError(InfraErrorCode.TASK_STATUS_INVALID.message, {
        code: InfraErrorCode.TASK_STATUS_INVALID,
      })
    }
    task.status = 'cancelled'
    task.stageMessage = '任务已取消'
    task.finishedAt = new Date()
    await this.taskRepo.save(task)

    if (task.creditReservationId) {
      await this.creditService.cancelReservation({
        tenantId,
        reservationId: task.creditReservationId,
        reason: '用户主动取消任务解冻',
      }).catch((e: unknown) => this.logger.warn(`取消任务解冻异常：${(e as Error).message}`))
    }
    await this.redisService.releaseConcurrencySlot(this.concurrencySlotKey(tenantId), task.id)
    await this.publishEvent(task, 'cancelled')
    return this.toVo(task)
  }

  /** 查询单条任务详情（严格租户隔离） */
  async getDetail(
    taskId: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<AsyncTaskVo> {
    const task = await this.taskRepo.findOne({ where: { id: taskId, tenantId } })
    if (!task) {
      throw businessError(InfraErrorCode.TASK_NOT_EXISTS.message, {
        code: InfraErrorCode.TASK_NOT_EXISTS,
      })
    }
    return this.toVo(task)
  }

  /** 分页查询当前租户异步任务 */
  async getPage(
    dto: AsyncTaskPageDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<PageResult<AsyncTaskVo>> {
    const where: FindOptionsWhere<AsyncTaskEntity> = { tenantId }
    if (dto.taskType)
      where.taskType = dto.taskType
    if (dto.status)
      where.status = dto.status
    if (dto.bizType)
      where.bizType = dto.bizType
    if (dto.bizId)
      where.bizId = dto.bizId
    const [list, total] = await this.taskRepo.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(item => this.toVo(item)), total }
  }

  /**
   * 订阅任务 SSE 实时流：
   * 1. 强校验 taskId 归属当前 tenantId（防止跨租户窃听）；
   * 2. 立即推送当前快照（若已终态则立刻结束流）；
   * 3. 订阅 Redis Pub/Sub 跨实例转发 Worker 进度与流式内容，25s 心跳保活，终态自动断开。
   */
  async createTaskStream(
    taskId: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<Observable<MessageEvent>> {
    const task = await this.taskRepo.findOne({ where: { id: taskId, tenantId } })
    if (!task) {
      throw businessError(InfraErrorCode.TASK_NOT_EXISTS.message, {
        code: InfraErrorCode.TASK_NOT_EXISTS,
      })
    }

    return new Observable<MessageEvent>((subscriber) => {
      const snapshot: TaskSseEventPayload = {
        taskId: task.id,
        tenantId: task.tenantId,
        eventType: 'snapshot',
        status: task.status,
        progress: task.progress,
        stageMessage: task.stageMessage,
        resultSummary: task.resultSummary,
        errorMessage: task.errorMessage,
        timestamp: Date.now(),
      }
      subscriber.next({ type: 'snapshot', data: snapshot })

      if (this.isTerminalStatus(task.status)) {
        subscriber.complete()
        return
      }

      const channel = this.sseChannel(tenantId, taskId)
      let unsubscribe: (() => Promise<void>) | null = null
      const heartbeat = setInterval(() => {
        subscriber.next({
          type: 'heartbeat',
          data: {
            taskId,
            tenantId,
            eventType: 'heartbeat',
            status: 'running',
            progress: task.progress,
            timestamp: Date.now(),
          },
        })
      }, 25_000)

      void this.redisService
        .subscribe(channel, (raw) => {
          try {
            const payload = JSON.parse(raw) as TaskSseEventPayload
            subscriber.next({ type: payload.eventType, data: payload })
            if (this.isTerminalStatus(payload.status)) {
              clearInterval(heartbeat)
              subscriber.complete()
            }
          }
          catch {
            // 忽略非法载荷
          }
        })
        .then((fn) => {
          unsubscribe = fn
        })

      return () => {
        clearInterval(heartbeat)
        if (unsubscribe)
          void unsubscribe()
      }
    })
  }

  private async markFailed(task: AsyncTaskEntity, errorCode: string, errorMessage: string): Promise<void> {
    task.status = 'failed'
    task.errorCode = errorCode
    task.errorMessage = errorMessage
    task.stageMessage = '执行失败'
    task.finishedAt = new Date()
    await this.taskRepo.save(task)

    if (task.creditReservationId) {
      await this.creditService.cancelReservation({
        tenantId: task.tenantId,
        reservationId: task.creditReservationId,
        reason: `任务失败自动解冻：${errorMessage.slice(0, 200)}`,
      }).catch((e: unknown) => this.logger.warn(`失败任务解冻异常：${(e as Error).message}`))
    }
    await this.publishEvent(task, 'failed')
  }

  private async publishEvent(
    task: AsyncTaskEntity,
    eventType: TaskSseEventPayload['eventType'],
    chunk?: string,
  ): Promise<void> {
    const payload: TaskSseEventPayload = {
      taskId: task.id,
      tenantId: task.tenantId,
      eventType,
      status: task.status,
      progress: task.progress,
      stageMessage: task.stageMessage,
      chunk,
      resultSummary: task.resultSummary,
      errorMessage: task.errorMessage,
      timestamp: Date.now(),
    }
    await this.redisService.publish(this.sseChannel(task.tenantId, task.id), JSON.stringify(payload))
  }

  private concurrencySlotKey(tenantId: string): string {
    return this.redisService.buildTenantKey(tenantId, 'task_concurrency', 'ai')
  }

  private sseChannel(tenantId: string, taskId: string): string {
    return `sse:t:${tenantId}:task:${taskId}`
  }

  private isTerminalStatus(status: AsyncTaskStatus): boolean {
    return status === 'completed' || status === 'failed' || status === 'cancelled'
  }

  private toVo(entity: AsyncTaskEntity): AsyncTaskVo {
    return {
      id: entity.id,
      operatorId: entity.operatorId,
      taskType: entity.taskType,
      bizType: entity.bizType,
      bizId: entity.bizId,
      status: entity.status,
      progress: entity.progress,
      stageMessage: entity.stageMessage,
      resultSummary: entity.resultSummary,
      errorCode: entity.errorCode,
      errorMessage: entity.errorMessage,
      creditReservationId: entity.creditReservationId,
      startedAt: entity.startedAt,
      finishedAt: entity.finishedAt,
      createTime: entity.createTime,
    }
  }
}
