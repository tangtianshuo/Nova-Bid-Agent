/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户权益查询服务：供业务模块（AI 编标/导出/SSO）读取订阅快照的功能开关与配额
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { SubscriptionEntity } from '../entities/subscription.entity'
import { isSubscriptionActive } from '../subscription/period-calc'
import {
  TIER_DEFAULT_CONCURRENT_TASKS,
  TIER_TASK_PRIORITY,
  type PlanTierCode,
  type QuotasSnapshot,
} from '../tenant.constants'

export type FeatureKey = 'featureApi' | 'featureSso' | 'featureExport' | 'featureBranding'

@Injectable()
export class EntitlementService {
  constructor(
    @InjectRepository(SubscriptionEntity)
    private readonly subscriptionRepository: Repository<SubscriptionEntity>,
  ) {}

  /** 检查租户是否具备某项套餐功能开关（平台租户默认全开） */
  async hasFeature(tenantId: string, feature: FeatureKey): Promise<boolean> {
    if (tenantId === PLATFORM_TENANT_ID)
      return true
    const sub = await this.subscriptionRepository.findOne({ where: { tenantId } })
    if (!sub || !isSubscriptionActive(sub.expireAt))
      return false
    return sub.quotasSnapshot[feature] === true
  }

  /** 读取租户当前冻结的配额快照 */
  async getQuotas(tenantId: string): Promise<QuotasSnapshot | null> {
    const sub = await this.subscriptionRepository.findOne({ where: { tenantId } })
    return sub?.quotasSnapshot ?? null
  }

  /** 获取租户当前套餐档位（平台租户视为最高 enterprise 档） */
  async getPlanTier(tenantId: string): Promise<PlanTierCode> {
    if (tenantId === PLATFORM_TENANT_ID)
      return 'enterprise'
    const sub = await this.subscriptionRepository.findOne({ where: { tenantId } })
    return sub?.tierCode ?? 'free'
  }

  /** 获取租户并发 AI 任务上限（支持套餐快照覆写，缺省按档位默认值兜底） */
  async getMaxConcurrentAiTasks(tenantId: string): Promise<number> {
    if (tenantId === PLATFORM_TENANT_ID)
      return 50
    const sub = await this.subscriptionRepository.findOne({ where: { tenantId } })
    const tier: PlanTierCode = sub?.tierCode ?? 'free'
    const custom = sub?.quotasSnapshot?.maxConcurrentAiTasks
    if (typeof custom === 'number' && custom > 0)
      return custom
    return TIER_DEFAULT_CONCURRENT_TASKS[tier]
  }

  /** 获取 BullMQ 任务调度优先级（数值越小越优先） */
  async getTaskPriority(tenantId: string): Promise<number> {
    const tier = await this.getPlanTier(tenantId)
    return TIER_TASK_PRIORITY[tier]
  }
}
