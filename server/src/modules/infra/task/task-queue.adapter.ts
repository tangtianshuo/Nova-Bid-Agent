/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: BullMQ 分级任务队列适配器：Redis 启用时走真实 BullMQ Queue/Worker（支持套餐优先级），无 Redis 时平滑回退进程内执行
 */

import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq'

import type { TenantJobContext } from './task.types'
import { RedisService } from '../../../common/redis/redis.service'

export const NOVA_BID_TASK_QUEUE = 'nova-bid-tasks'

export type QueueJobProcessor = (ctx: TenantJobContext) => Promise<void>

@Injectable()
export class TaskQueueAdapter implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TaskQueueAdapter.name)
  private queue: Queue<TenantJobContext> | null = null
  private worker: Worker<TenantJobContext> | null = null
  private processor: QueueJobProcessor | null = null

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {}

  onModuleInit(): void {
    if (!this.redisService.isRedisEnabled())
      return
    const connection = this.buildBullConnection()
    this.queue = new Queue<TenantJobContext>(NOVA_BID_TASK_QUEUE, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: { age: 24 * 3600, count: 1000 },
        removeOnFail: { age: 7 * 24 * 3600, count: 2000 },
      },
    })
    this.logger.log(`BullMQ 持久化任务队列已初始化（queue=${NOVA_BID_TASK_QUEUE}）`)
  }

  /** 注册统一任务消费入口（仅 APP_ROLE=worker 或 all 时启动 BullMQ Worker） */
  startConsumer(processor: QueueJobProcessor): void {
    this.processor = processor
    const appRole = this.configService.get<'api' | 'worker' | 'all'>('appRole') ?? 'all'
    if (!this.redisService.isRedisEnabled())
      return
    if (appRole === 'api') {
      this.logger.log('当前进程角色 APP_ROLE=api，仅作为 BullMQ Producer，不启动重任务消费者')
      return
    }
    if (this.worker)
      return
    const concurrency = this.configService.get<number>('worker.concurrency') ?? 4
    this.worker = new Worker<TenantJobContext>(
      NOVA_BID_TASK_QUEUE,
      async (job: Job<TenantJobContext>) => {
        if (this.processor)
          await this.processor(job.data)
      },
      {
        connection: this.buildBullConnection(),
        concurrency,
      },
    )
    this.worker.on('failed', (job, err) => {
      this.logger.error(`BullMQ 任务失败（taskId=${job?.data?.taskId ?? 'unknown'}）：${err.message}`, err.stack)
    })
    this.logger.log(`BullMQ Worker 消费者已启动（concurrency=${concurrency}）`)
  }

  /** 按套餐优先级投递持久化任务（priority 数值越小优先级越高） */
  async enqueue(ctx: TenantJobContext, priority: number): Promise<void> {
    if (this.queue) {
      await this.queue.add(ctx.taskType, ctx, {
        jobId: ctx.taskId,
        priority,
      })
      return
    }
    // 进程内兼容模式：使用宏任务异步触发，不阻塞 HTTP 响应
    if (this.processor) {
      const run = this.processor
      setImmediate(() => {
        void run(ctx).catch((err: unknown) => {
          this.logger.error(`进程内任务执行异常（taskId=${ctx.taskId}）：${(err as Error).message}`)
        })
      })
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close()
      this.worker = null
    }
    if (this.queue) {
      await this.queue.close()
      this.queue = null
    }
  }

  private buildBullConnection(): ConnectionOptions {
    const opts = this.redisService.getBullConnectionOptions()
    return {
      host: opts.host,
      port: opts.port,
      password: opts.password,
      db: opts.db,
      maxRetriesPerRequest: null,
    }
  }
}
