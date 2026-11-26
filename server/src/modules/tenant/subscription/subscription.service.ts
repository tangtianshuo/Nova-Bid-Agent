/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订阅与订单服务：支持同档顺延、过期复活、免费永久/付费永久区分、即时升级、自助下单与平台线下确认
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { randomBytes } from 'node:crypto'
import { In } from 'typeorm'
import type { EntityManager, FindOptionsWhere, Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { DeptEntity } from '../../system/entities/dept.entity'
import { UserEntity } from '../../system/entities/user.entity'
import { CreditService } from '../credit/credit.service'
import { OrderEntity } from '../entities/order.entity'
import { PlanEntity } from '../entities/plan.entity'
import { SubscriptionEntity } from '../entities/subscription.entity'
import { TenantEntity } from '../entities/tenant.entity'
import { TenantErrorCode } from '../error-codes'
import { PlanService } from '../plan/plan.service'
import { PERMANENT_EXPIRE_AT, PLAN_TIER_RANK } from '../tenant.constants'
import type {
  ConfirmOrderDto,
  CreateOrderDto,
  CurrentSubscriptionVo,
  OrderPageDto,
  OrderVo,
  SubscriptionPageDto,
  SubscriptionVo,
} from './dto/subscription.dto'
import { calcExpireAt, isSubscriptionActive } from './period-calc'

/** 订阅提供者扩展接口（预留：后续可替换为 AppHub 在线支付/订阅控制面客户端） */
export interface TenantSubscriptionProvider {
  getActiveSubscription(tenantId: string): Promise<SubscriptionEntity | null>
  isTenantSubscriptionActive(tenantId: string, now?: Date): Promise<boolean>
}

@Injectable()
export class SubscriptionService implements TenantSubscriptionProvider {
  constructor(
    @InjectRepository(SubscriptionEntity)
    private readonly subscriptionRepository: Repository<SubscriptionEntity>,
    @InjectRepository(OrderEntity)
    private readonly orderRepository: Repository<OrderEntity>,
    @InjectRepository(TenantEntity)
    private readonly tenantRepository: Repository<TenantEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepository: Repository<DeptEntity>,
    private readonly planService: PlanService,
    private readonly creditService: CreditService,
  ) {}

  /** 查询租户订阅实例（内部与守卫调用） */
  async getActiveSubscription(tenantId: string): Promise<SubscriptionEntity | null> {
    return this.subscriptionRepository.findOne({ where: { tenantId } })
  }

  /** 判定租户订阅当前是否有效（expireAt > now） */
  async isTenantSubscriptionActive(tenantId: string, now: Date = new Date()): Promise<boolean> {
    const sub = await this.subscriptionRepository.findOne({ where: { tenantId } })
    return sub !== null && isSubscriptionActive(sub.expireAt, now)
  }

  /** 当前租户订阅、配额用量与双池积分聚合视图 */
  async getCurrent(tenantId: string = requestContext.getTenantIdOrPlatform()): Promise<CurrentSubscriptionVo> {
    const [tenant, sub, users, depts] = await Promise.all([
      this.tenantRepository.findOne({ where: { id: tenantId } }),
      this.subscriptionRepository.findOne({ where: { tenantId } }),
      this.userRepository.count({ where: { tenantId } }),
      this.deptRepository.count({ where: { tenantId } }),
    ])
    let credit = null
    try {
      credit = await this.creditService.getAccount(tenantId)
    }
    catch {
      credit = null
    }
    return {
      subscription: sub ? this.toSubscriptionVo(sub, tenant?.name) : null,
      credit,
      usage: { users, depts },
      tenant: tenant
        ? {
            id: tenant.id,
            code: tenant.code,
            name: tenant.name,
            tenantType: tenant.tenantType,
            isPlatform: tenant.isPlatform,
          }
        : null,
    }
  }

  /** 全量订阅分页（平台管理视角） */
  async getPage(dto: SubscriptionPageDto): Promise<PageResult<SubscriptionVo>> {
    const where: FindOptionsWhere<SubscriptionEntity> = {}
    if (dto.tenantId !== undefined)
      where.tenantId = dto.tenantId
    if (dto.tierCode !== undefined)
      where.tierCode = dto.tierCode
    const [list, total] = await this.subscriptionRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { updateTime: 'DESC' },
    })
    const tenantNameMap = await this.loadTenantNameMap(list.map(item => item.tenantId))
    return {
      list: list.map(item => this.toSubscriptionVo(item, tenantNameMap.get(item.tenantId))),
      total,
    }
  }

  /**
   * 租户自助下单：
   * - 免费套餐（price === 0）：事务内即时开通/生效，订单状态直接为 paid（channel = free）；
   * - 付费套餐（price > 0）：创建 pending 订单（channel = offline），待平台确认线下收款后开通。
   */
  async createOrder(
    dto: CreateOrderDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<OrderVo> {
    const plan = await this.planService.getExistsPlan(dto.planId)
    if (plan.status !== 'on')
      throw businessError(TenantErrorCode.PLAN_OFFLINE.message, { code: TenantErrorCode.PLAN_OFFLINE })

    // 预校验：避免给不允许升级/续费的租户生成垃圾订单
    const existing = await this.subscriptionRepository.findOne({ where: { tenantId } })
    const now = new Date()
    if (existing)
      this.assertTransitionAllowed(existing, plan, now, false)

    const orderNo = this.generateOrderNo()
    const isFree = plan.price === 0

    if (isFree) {
      return this.orderRepository.manager.transaction(async (manager) => {
        const order = await manager.save(
          OrderEntity,
          manager.create(OrderEntity, {
            orderNo,
            tenantId,
            planId: plan.id,
            planName: plan.name,
            periodType: plan.periodType,
            amount: 0,
            channel: 'free',
            status: 'paid',
            transactionId: null,
            paidAt: now,
            remark: dto.remark ?? '租户自助免费开通',
          }),
        )
        await this.activateOrRenewInTransaction(manager, {
          tenantId,
          plan,
          now,
          idempotencyKey: `order:${order.orderNo}`,
          allowDowngrade: false,
        })
        return this.toOrderVo(order)
      })
    }

    const order = await this.orderRepository.save(
      this.orderRepository.create({
        orderNo,
        tenantId,
        planId: plan.id,
        planName: plan.name,
        periodType: plan.periodType,
        amount: plan.price,
        channel: 'offline',
        status: 'pending',
        transactionId: null,
        paidAt: null,
        remark: dto.remark ?? null,
      }),
    )
    return this.toOrderVo(order)
  }

  /**
   * 平台确认线下收款并开通/续费/升级（同一事务内完成订单置 paid + 订阅顺延/升级 + 发放周期积分）。
   * 幂等：若订单已 paid 则直接返回原订单，不重复顺延。
   */
  async confirmOrder(dto: ConfirmOrderDto): Promise<OrderVo> {
    return this.orderRepository.manager.transaction(async (manager) => {
      const order = await manager
        .createQueryBuilder(OrderEntity, 'o')
        .setLock('pessimistic_write')
        .where('o.id = :id', { id: dto.orderId })
        .getOne()
      if (!order)
        throw businessError(TenantErrorCode.ORDER_NOT_EXISTS.message, { code: TenantErrorCode.ORDER_NOT_EXISTS })
      if (order.status === 'paid')
        return this.toOrderVo(order)
      if (order.status !== 'pending')
        throw businessError(TenantErrorCode.ORDER_STATUS_INVALID.message, {
          code: TenantErrorCode.ORDER_STATUS_INVALID,
        })

      const plan = await manager.findOne(PlanEntity, { where: { id: order.planId } })
      if (!plan)
        throw businessError(TenantErrorCode.PLAN_NOT_EXISTS.message, { code: TenantErrorCode.PLAN_NOT_EXISTS })

      const now = new Date()
      order.status = 'paid'
      order.paidAt = now
      order.transactionId = dto.transactionId ?? order.transactionId
      if (dto.remark !== undefined)
        order.remark = dto.remark
      await manager.save(OrderEntity, order)

      await this.activateOrRenewInTransaction(manager, {
        tenantId: order.tenantId,
        plan,
        now,
        idempotencyKey: `order:${order.orderNo}`,
        allowDowngrade: true,
      })

      return this.toOrderVo(order)
    })
  }

  /** 平台关闭待支付订单 */
  async closeOrder(orderId: string): Promise<void> {
    const order = await this.orderRepository.findOne({ where: { id: orderId } })
    if (!order)
      throw businessError(TenantErrorCode.ORDER_NOT_EXISTS.message, { code: TenantErrorCode.ORDER_NOT_EXISTS })
    if (order.status !== 'pending')
      throw businessError(TenantErrorCode.ORDER_STATUS_INVALID.message, {
        code: TenantErrorCode.ORDER_STATUS_INVALID,
      })
    order.status = 'closed'
    await this.orderRepository.save(order)
  }

  /** 订单分页（平台管理视角，支持按租户/状态/渠道筛选） */
  async getOrderPage(dto: OrderPageDto): Promise<PageResult<OrderVo>> {
    const where: FindOptionsWhere<OrderEntity> = {}
    if (dto.tenantId !== undefined)
      where.tenantId = dto.tenantId
    if (dto.status !== undefined)
      where.status = dto.status
    if (dto.channel !== undefined)
      where.channel = dto.channel
    const [list, total] = await this.orderRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    const tenantNameMap = await this.loadTenantNameMap(list.map(item => item.tenantId))
    return {
      list: list.map(item => this.toOrderVo(item, tenantNameMap.get(item.tenantId))),
      total,
    }
  }

  /** 本租户自助订单分页 */
  async getMyOrderPage(
    dto: OrderPageDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<PageResult<OrderVo>> {
    const where: FindOptionsWhere<OrderEntity> = { tenantId }
    if (dto.status !== undefined)
      where.status = dto.status
    const [list, total] = await this.orderRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(item => this.toOrderVo(item)), total }
  }

  /**
   * 事务内执行订阅开通 / 续费 / 即时升级核心状态机：
   * 1. 无实例 → 新建并重置首月周期积分；
   * 2. 付费永久终态 → 拒绝周期续费（免费永久允许随时升级）；
   * 3. 升级（免费→付费 / 低档→高档）→ 立即生效，从当下重算周期，刷新快照并重置当期积分；
   * 4. 同档未过期续费 → 到期时间顺延；
   * 5. 已过期复活 → 从当下重算周期并重置当期积分。
   */
  async activateOrRenewInTransaction(
    manager: EntityManager,
    params: {
      tenantId: string
      plan: PlanEntity
      now: Date
      idempotencyKey: string
      allowDowngrade?: boolean
    },
  ): Promise<SubscriptionEntity> {
    const { tenantId, plan, now, idempotencyKey, allowDowngrade = false } = params
    const snapshot = this.planService.toQuotasSnapshot(plan)
    let sub = await manager.findOne(SubscriptionEntity, { where: { tenantId } })

    if (!sub) {
      const expireAt = plan.periodType === 'permanent'
        ? new Date(PERMANENT_EXPIRE_AT.getTime())
        : calcExpireAt(now, plan.durationMonths)
      sub = await manager.save(
        SubscriptionEntity,
        manager.create(SubscriptionEntity, {
          tenantId,
          planId: plan.id,
          planName: plan.name,
          tierCode: plan.tierCode,
          periodType: plan.periodType,
          quotasSnapshot: snapshot,
          startAt: now,
          expireAt,
          lastRenewAt: now,
        }),
      )
      await this.creditService.resetPeriodCredits(manager, {
        tenantId,
        creditsPerPeriod: snapshot.creditsPerPeriod,
        planName: plan.name,
        subscriptionId: sub.id,
        now,
        idempotencyKey,
      })
      return sub
    }

    this.assertTransitionAllowed(sub, plan, now, allowDowngrade)

    const isActive = isSubscriptionActive(sub.expireAt, now)
    const currentRank = PLAN_TIER_RANK[sub.tierCode]
    const targetRank = PLAN_TIER_RANK[plan.tierCode]
    const isUpgrade = targetRank > currentRank
    const isRevival = !isActive

    if (plan.periodType === 'permanent') {
      if (isUpgrade || isRevival)
        sub.startAt = now
      sub.expireAt = new Date(PERMANENT_EXPIRE_AT.getTime())
    }
    else if (isUpgrade || isRevival || targetRank !== currentRank) {
      // 升级（免费→付费 / 低档→高档）或已过期复活：立即生效，周期从当下重算
      sub.startAt = now
      sub.expireAt = calcExpireAt(now, plan.durationMonths)
    }
    else {
      // 同档未过期续费：到期时间顺延不亏
      sub.expireAt = calcExpireAt(sub.expireAt, plan.durationMonths)
    }

    sub.planId = plan.id
    sub.planName = plan.name
    sub.tierCode = plan.tierCode
    sub.periodType = plan.periodType
    sub.quotasSnapshot = snapshot
    sub.lastRenewAt = now
    sub = await manager.save(SubscriptionEntity, sub)

    // 升级或复活立即刷新当期共享周期积分（保留 bonusBalance 不动）
    if (isUpgrade || isRevival) {
      await this.creditService.resetPeriodCredits(manager, {
        tenantId,
        creditsPerPeriod: snapshot.creditsPerPeriod,
        planName: plan.name,
        subscriptionId: sub.id,
        now,
        idempotencyKey,
      })
    }

    return sub
  }

  /** 校验订阅流转合法性（区分免费永久与付费永久终态、拦截未授权自助降级） */
  private assertTransitionAllowed(
    existing: SubscriptionEntity,
    targetPlan: PlanEntity,
    now: Date,
    allowDowngrade: boolean,
  ): void {
    const isPaidPermanent = existing.periodType === 'permanent' && existing.tierCode !== 'free'
    if (isPaidPermanent && targetPlan.periodType !== 'permanent')
      throw businessError(TenantErrorCode.SUBSCRIPTION_PERMANENT_FINAL.message, {
        code: TenantErrorCode.SUBSCRIPTION_PERMANENT_FINAL,
      })

    const isActive = isSubscriptionActive(existing.expireAt, now)
    if (!allowDowngrade && isActive && PLAN_TIER_RANK[targetPlan.tierCode] < PLAN_TIER_RANK[existing.tierCode])
      throw businessError(TenantErrorCode.SUBSCRIPTION_DOWNGRADE_FORBIDDEN.message, {
        code: TenantErrorCode.SUBSCRIPTION_DOWNGRADE_FORBIDDEN,
      })
  }

  private generateOrderNo(): string {
    const ts = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)
    const rand = randomBytes(3).toString('hex').toUpperCase()
    return `NB${ts}${rand}`
  }

  private async loadTenantNameMap(tenantIds: string[]): Promise<Map<string, string>> {
    const uniqueIds = [...new Set(tenantIds)]
    if (uniqueIds.length === 0)
      return new Map()
    const tenants = await this.tenantRepository.find({ where: { id: In(uniqueIds) } })
    return new Map(tenants.map(tenant => [tenant.id, tenant.name]))
  }

  private toSubscriptionVo(sub: SubscriptionEntity, tenantName?: string): SubscriptionVo {
    return {
      id: sub.id,
      tenantId: sub.tenantId,
      tenantName,
      planId: sub.planId,
      planName: sub.planName,
      tierCode: sub.tierCode,
      periodType: sub.periodType,
      quotasSnapshot: sub.quotasSnapshot,
      startAt: sub.startAt,
      expireAt: sub.expireAt,
      lastRenewAt: sub.lastRenewAt,
      active: isSubscriptionActive(sub.expireAt),
      isPermanent: sub.periodType === 'permanent',
      createTime: sub.createTime,
    }
  }

  private toOrderVo(order: OrderEntity, tenantName?: string): OrderVo {
    return {
      id: order.id,
      orderNo: order.orderNo,
      tenantId: order.tenantId,
      tenantName,
      planId: order.planId,
      planName: order.planName,
      periodType: order.periodType,
      amount: order.amount,
      channel: order.channel,
      status: order.status,
      transactionId: order.transactionId,
      paidAt: order.paidAt,
      remark: order.remark,
      createTime: order.createTime,
    }
  }
}
