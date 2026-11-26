/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 独立 Worker 进程启动入口（ADR-102）：以 ApplicationContext 模式运行后台异步队列消费者与定时兜底任务
 */

import 'reflect-metadata'

import { Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'

import { WorkerModule } from './worker.module'

async function bootstrapWorker(): Promise<void> {
  const logger = new Logger('WorkerBootstrap')
  const app = await NestFactory.createApplicationContext(WorkerModule)
  app.enableShutdownHooks()

  const configService = app.get(ConfigService)
  const redisEnabled = configService.get<boolean>('redis.enabled') ?? false
  const concurrency = configService.get<number>('worker.concurrency') ?? 4

  if (!redisEnabled) {
    logger.warn('当前 REDIS_ENABLED=false，Worker 仅处于本地空载模式；生产环境请务必启用 Redis')
  }
  logger.log(`Nova-Bid Worker 已启动（concurrency=${concurrency}，redis=${redisEnabled ? 'enabled' : 'memory'}）`)

  const shutdown = async (signal: string) => {
    logger.log(`收到退出信号 ${signal}，正在优雅关闭 Worker...`)
    await app.close()
    process.exit(0)
  }

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM')
  })
  process.on('SIGINT', () => {
    void shutdown('SIGINT')
  })
}

void bootstrapWorker()
