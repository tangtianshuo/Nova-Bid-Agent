/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: Worker 进程周期维护服务：定时回收超时未确认的对象存储占位与僵尸积分冻结单（仅在 WorkerModule 挂载）
 */

import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'

import { TenantStorageService } from './modules/infra/storage/tenant-storage.service'
import { CreditService } from './modules/tenant/credit/credit.service'

/** 定时扫描周期（10 分钟） */
const MAINTENANCE_INTERVAL_MS = 10 * 60 * 1000

@Injectable()
export class WorkerMaintenanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkerMaintenanceService.name)
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly storageService: TenantStorageService,
    private readonly creditService: CreditService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.runSweep()
    }, MAINTENANCE_INTERVAL_MS)
    this.timer.unref()
    this.logger.log(`Worker 定时维护巡检已启动（周期 ${MAINTENANCE_INTERVAL_MS / 1000}s）`)
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  /** 执行单次巡检：回收过期上传占位与超时积分冻结单 */
  async runSweep(): Promise<{ reclaimedUploads: number, reclaimedReservations: number }> {
    let reclaimedUploads = 0
    let reclaimedReservations = 0
    try {
      reclaimedUploads = await this.storageService.reclaimExpiredUploads()
    }
    catch (err) {
      this.logger.warn(`巡检回收过期上传占位失败：${(err as Error).message}`)
    }
    try {
      reclaimedReservations = await this.creditService.reclaimExpiredReservations()
    }
    catch (err) {
      this.logger.warn(`巡检回收超时积分冻结单失败：${(err as Error).message}`)
    }
    if (reclaimedUploads > 0 || reclaimedReservations > 0) {
      this.logger.log(
        `定时巡检完成：回收过期上传占位 ${reclaimedUploads} 条，解冻超时积分单 ${reclaimedReservations} 条`,
      )
    }
    return { reclaimedUploads, reclaimedReservations }
  }
}
