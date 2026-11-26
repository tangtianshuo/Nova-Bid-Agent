/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户共享积分账本服务：月度发放清零、双余额池优先扣减（periodBalance 优先）、预扣失败原路退还与平台手工调整
 */
import { Injectable, Logger, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { randomUUID } from 'node:crypto'
import { In, LessThan } from 'typeorm'
import type { EntityManager, FindOptionsWhere, Repository } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { CreditAccountEntity } from '../entities/credit-account.entity'
import { CreditReservationEntity } from '../entities/credit-reservation.entity'
import { CreditTransactionEntity } from '../entities/credit-transaction.entity'
import { SubscriptionEntity } from '../entities/subscription.entity'
import { TenantErrorCode } from '../error-codes'
import { calcNextCreditPeriodEnd, isSubscriptionActive } from '../subscription/period-calc'
import type {
  CreditAccountVo,
  CreditAdjustDto,
  CreditCancelReservationParams,
  CreditConsumeParams,
  CreditMutationResult,
  CreditRefundParams,
  CreditReservationResult,
  CreditReserveParams,
  CreditSettleParams,
  CreditTransactionPageDto,
  CreditTransactionVo,
  CreditUsageItemVo,
} from './dto/credit.dto'

@Injectable()
export class CreditService {
  private readonly logger = new Logger(CreditService.name)

  constructor(
    @InjectRepository(CreditAccountEntity)
    private readonly accountRepository: Repository<CreditAccountEntity>,
    @InjectRepository(CreditTransactionEntity)
    private readonly txRepository: Repository<CreditTransactionEntity>,
    @InjectRepository(SubscriptionEntity)
    private readonly subscriptionRepository: Repository<SubscriptionEntity>,
    @Optional()
    @InjectRepository(CreditReservationEntity)
    private readonly reservationRepository?: Repository<CreditReservationEntity>,
  ) {}

  /** 查询当前租户双池积分账户（访问时自动触发月度周期滚动与清零） */
  async getAccount(tenantId: string = requestContext.getTenantIdOrPlatform()): Promise<CreditAccountVo> {
    const account = await this.ensurePeriodRolled(tenantId)
    return this.toAccountVo(account)
  }

  /** 分页查询当前租户积分流水 */
  async getTransactions(
    dto: CreditTransactionPageDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<PageResult<CreditTransactionVo>> {
    const where: FindOptionsWhere<CreditTransactionEntity> = { tenantId }
    if (dto.type !== undefined)
      where.type = dto.type
    if (dto.bizType !== undefined && dto.bizType !== '')
      where.bizType = dto.bizType
    const [list, total] = await this.txRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(tx => this.toTxVo(tx)), total }
  }

  /** 按成员与业务类型聚合净消耗统计 */
  async getUsage(tenantId: string = requestContext.getTenantIdOrPlatform()): Promise<CreditUsageItemVo[]> {
    const rows = await this.txRepository
      .createQueryBuilder('tx')
      .select('tx.member_id', 'memberId')
      .addSelect('tx.biz_type', 'bizType')
      .addSelect('COALESCE(SUM(CASE WHEN tx.type = \'consume\' THEN -tx.amount WHEN tx.type = \'refund\' THEN -tx.amount ELSE 0 END), 0)', 'consumed')
      .addSelect('COUNT(CASE WHEN tx.type = \'consume\' THEN 1 END)', 'count')
      .where('tx.tenant_id = :tenantId', { tenantId })
      .andWhere('tx.type IN (:...types)', { types: ['consume', 'refund'] })
      .groupBy('tx.member_id')
      .addGroupBy('tx.biz_type')
      .getRawMany<{ memberId: string | null, bizType: string | null, consumed: string, count: string }>()

    return rows.map(row => ({
      memberId: row.memberId,
      bizType: row.bizType,
      consumed: Math.max(0, Number(row.consumed)),
      count: Number(row.count),
    }))
  }

  /**
   * 懒触发月度周期滚动与清零：
   * - 周期结束时，仅将未用的 periodBalance 记 expire 流水清零，绝不动 bonusBalance；
   * - 若当前订阅仍有效，则按订阅快照的 creditsPerPeriod 发放新一月周期积分；
   * - 若订阅已过期，仅清零不发放。
   */
  async ensurePeriodRolled(
    tenantId: string,
    now: Date = new Date(),
    externalManager?: EntityManager,
  ): Promise<CreditAccountEntity> {
    const run = async (manager: EntityManager): Promise<CreditAccountEntity> => {
      const account = await this.lockAccount(manager, tenantId)
      if (now.getTime() < account.periodEnd.getTime())
        return account

      // 1. 仅清零当期未用周期积分（永久/奖励池 bonusBalance 永不清零）
      if (account.periodBalance > 0) {
        const expired = account.periodBalance
        account.periodBalance = 0
        const expireKey = `expire:${account.periodEnd.toISOString()}`
        const existsExpire = await manager.findOne(CreditTransactionEntity, {
          where: { tenantId, idempotencyKey: expireKey },
        })
        if (!existsExpire) {
          await manager.insert(CreditTransactionEntity, {
            tenantId,
            memberId: null,
            type: 'expire',
            amount: -expired,
            periodDelta: -expired,
            bonusDelta: 0,
            balanceAfter: account.bonusBalance,
            source: 'subscription',
            bizType: 'period_expire',
            bizId: null,
            idempotencyKey: expireKey,
            remark: '月度周期结束，未用周期积分自动清零',
          })
        }
      }

      // 2. 推进至覆盖 now 的新月周期边界
      const nextStart = now
      const nextEnd = calcNextCreditPeriodEnd(nextStart)
      account.periodStart = nextStart
      account.periodEnd = nextEnd

      const subscription = await manager.findOne(SubscriptionEntity, { where: { tenantId } })
      const canGrant = subscription && isSubscriptionActive(subscription.expireAt, now)
      if (canGrant && subscription.quotasSnapshot.creditsPerPeriod > 0) {
        const grantAmount = subscription.quotasSnapshot.creditsPerPeriod
        account.periodBalance = grantAmount
        account.periodGranted = grantAmount
        account.totalGranted = String(BigInt(account.totalGranted) + BigInt(grantAmount))
        const grantKey = `grant:${nextStart.toISOString()}`
        await manager.insert(CreditTransactionEntity, {
          tenantId,
          memberId: null,
          type: 'grant',
          amount: grantAmount,
          periodDelta: grantAmount,
          bonusDelta: 0,
          balanceAfter: account.periodBalance + account.bonusBalance,
          source: 'subscription',
          bizType: 'period_grant',
          bizId: subscription.id,
          idempotencyKey: grantKey,
          remark: `月度周期发放（${subscription.planName}）`,
        })
      }
      else {
        account.periodGranted = 0
      }

      account.version += 1
      return manager.save(CreditAccountEntity, account)
    }

    if (externalManager)
      return run(externalManager)
    return this.accountRepository.manager.transaction(run)
  }

  /**
   * 开通或升级套餐时重置当期月度周期积分（保留永久奖励池 bonusBalance 不动）。
   */
  async resetPeriodCredits(
    manager: EntityManager,
    params: {
      tenantId: string
      creditsPerPeriod: number
      planName: string
      subscriptionId: string
      now: Date
      idempotencyKey: string
    },
  ): Promise<CreditAccountEntity> {
    let account = await manager.findOne(CreditAccountEntity, { where: { tenantId: params.tenantId } })
    const periodStart = params.now
    const periodEnd = calcNextCreditPeriodEnd(periodStart)

    if (!account) {
      account = manager.create(CreditAccountEntity, {
        tenantId: params.tenantId,
        periodBalance: params.creditsPerPeriod,
        bonusBalance: 0,
        periodGranted: params.creditsPerPeriod,
        periodStart,
        periodEnd,
        totalGranted: String(params.creditsPerPeriod),
        totalConsumed: '0',
        version: 1,
      })
      account = await manager.save(CreditAccountEntity, account)
    }
    else {
      account.periodBalance = params.creditsPerPeriod
      account.periodGranted = params.creditsPerPeriod
      account.periodStart = periodStart
      account.periodEnd = periodEnd
      account.totalGranted = String(BigInt(account.totalGranted) + BigInt(params.creditsPerPeriod))
      account.version += 1
      account = await manager.save(CreditAccountEntity, account)
    }

    if (params.creditsPerPeriod > 0) {
      const existed = await manager.findOne(CreditTransactionEntity, {
        where: { tenantId: params.tenantId, idempotencyKey: params.idempotencyKey },
      })
      if (!existed) {
        await manager.insert(CreditTransactionEntity, {
          tenantId: params.tenantId,
          memberId: null,
          type: 'grant',
          amount: params.creditsPerPeriod,
          periodDelta: params.creditsPerPeriod,
          bonusDelta: 0,
          balanceAfter: account.periodBalance + account.bonusBalance,
          source: 'subscription',
          bizType: 'subscription_grant',
          bizId: params.subscriptionId,
          idempotencyKey: params.idempotencyKey,
          remark: `套餐生效发放周期积分（${params.planName}）`,
        })
      }
    }
    return account
  }

  /**
   * 预扣租户共享积分（优先扣周期积分 periodBalance，不足再扣永久余额 bonusBalance）：
   * - 幂等：相同 (tenantId, idempotencyKey) 直接返回已有扣减结果；
   * - 并发安全：事务内对租户账户加行级悲观写锁，杜绝并发超扣。
   */
  async consume(params: CreditConsumeParams, now: Date = new Date()): Promise<CreditMutationResult> {
    if (params.amount <= 0)
      throw businessError('扣减积分必须为正整数')

    return this.accountRepository.manager.transaction(async (manager) => {
      // 1. 幂等校验
      const existed = await manager.findOne(CreditTransactionEntity, {
        where: { tenantId: params.tenantId, idempotencyKey: params.idempotencyKey },
      })
      if (existed) {
        const current = await this.lockAccount(manager, params.tenantId)
        return {
          transactionId: existed.id,
          periodBalance: current.periodBalance,
          bonusBalance: current.bonusBalance,
          totalBalance: current.periodBalance + current.bonusBalance,
          periodDelta: existed.periodDelta,
          bonusDelta: existed.bonusDelta,
        }
      }

      // 2. 确认订阅有效（平台租户豁免）
      if (params.tenantId !== PLATFORM_TENANT_ID) {
        const subscription = await manager.findOne(SubscriptionEntity, { where: { tenantId: params.tenantId } })
        if (!subscription || !isSubscriptionActive(subscription.expireAt, now))
          throw businessError(TenantErrorCode.SUBSCRIPTION_EXPIRED.message, {
            code: TenantErrorCode.SUBSCRIPTION_EXPIRED,
          })
      }

      // 3. 锁账户并滚动周期
      const account = await this.ensurePeriodRolled(params.tenantId, now, manager)
      const totalAvailable = account.periodBalance + account.bonusBalance
      if (totalAvailable < params.amount)
        throw businessError(TenantErrorCode.CREDIT_INSUFFICIENT.message, {
          code: TenantErrorCode.CREDIT_INSUFFICIENT,
        })

      // 4. 优先扣周期积分池，不足部分扣永久余额池
      const periodDeduct = Math.min(account.periodBalance, params.amount)
      const bonusDeduct = params.amount - periodDeduct
      account.periodBalance -= periodDeduct
      account.bonusBalance -= bonusDeduct
      account.totalConsumed = String(BigInt(account.totalConsumed) + BigInt(params.amount))
      account.version += 1
      await manager.save(CreditAccountEntity, account)

      const balanceAfter = account.periodBalance + account.bonusBalance
      const tx = await manager.save(
        CreditTransactionEntity,
        manager.create(CreditTransactionEntity, {
          tenantId: params.tenantId,
          memberId: params.memberId,
          type: 'consume',
          amount: -params.amount,
          periodDelta: -periodDeduct,
          bonusDelta: -bonusDeduct,
          balanceAfter,
          source: 'ai',
          bizType: params.bizType,
          bizId: params.bizId,
          idempotencyKey: params.idempotencyKey,
          remark: params.remark ?? null,
        }),
      )

      return {
        transactionId: tx.id,
        periodBalance: account.periodBalance,
        bonusBalance: account.bonusBalance,
        totalBalance: balanceAfter,
        periodDelta: tx.periodDelta,
        bonusDelta: tx.bonusDelta,
      }
    })
  }

  /**
   * AI 任务异常失败原路退还积分（预扣 + 失败退还闭环）：
   * - 幂等：重复 refundIdempotencyKey 直接返回已有退还结果；
   * - 防重复退还：同一笔 consume 流水只允许退还一次；
   * - 原路退回：若仍在原月度周期内，原路退回 periodBalance / bonusBalance；跨月则全部退回 bonusBalance 避免用户损失。
   */
  async refund(params: CreditRefundParams, now: Date = new Date()): Promise<CreditMutationResult> {
    return this.accountRepository.manager.transaction(async (manager) => {
      // 1. 幂等校验
      const existedRefund = await manager.findOne(CreditTransactionEntity, {
        where: { tenantId: params.tenantId, idempotencyKey: params.refundIdempotencyKey },
      })
      if (existedRefund) {
        const current = await this.lockAccount(manager, params.tenantId)
        return {
          transactionId: existedRefund.id,
          periodBalance: current.periodBalance,
          bonusBalance: current.bonusBalance,
          totalBalance: current.periodBalance + current.bonusBalance,
          periodDelta: existedRefund.periodDelta,
          bonusDelta: existedRefund.bonusDelta,
        }
      }

      // 2. 查原扣减流水并防重复退还
      const origTx = await manager.findOne(CreditTransactionEntity, {
        where: { tenantId: params.tenantId, idempotencyKey: params.origConsumeIdempotencyKey, type: 'consume' },
      })
      if (!origTx)
        throw businessError(TenantErrorCode.CREDIT_REFUND_INVALID.message, {
          code: TenantErrorCode.CREDIT_REFUND_INVALID,
        })

      const alreadyRefunded = await manager.findOne(CreditTransactionEntity, {
        where: { tenantId: params.tenantId, type: 'refund', bizId: origTx.id },
      })
      if (alreadyRefunded)
        throw businessError(TenantErrorCode.CREDIT_REFUND_INVALID.message, {
          code: TenantErrorCode.CREDIT_REFUND_INVALID,
        })

      const account = await this.ensurePeriodRolled(params.tenantId, now, manager)
      const origPeriodSpent = Math.abs(origTx.periodDelta)
      const origBonusSpent = Math.abs(origTx.bonusDelta)
      const totalRefund = origPeriodSpent + origBonusSpent

      // 原路退回：仍在同一月度周期内退回各自余额池；已跨月则退回 bonusBalance 防误清零
      const samePeriod = origTx.createTime.getTime() >= account.periodStart.getTime()
      const periodReturn = samePeriod ? origPeriodSpent : 0
      const bonusReturn = samePeriod ? origBonusSpent : totalRefund

      account.periodBalance += periodReturn
      account.bonusBalance += bonusReturn
      const nextConsumed = BigInt(account.totalConsumed) - BigInt(totalRefund)
      account.totalConsumed = String(nextConsumed > 0n ? nextConsumed : 0n)
      account.version += 1
      await manager.save(CreditAccountEntity, account)

      const balanceAfter = account.periodBalance + account.bonusBalance
      const tx = await manager.save(
        CreditTransactionEntity,
        manager.create(CreditTransactionEntity, {
          tenantId: params.tenantId,
          memberId: params.memberId ?? origTx.memberId,
          type: 'refund',
          amount: totalRefund,
          periodDelta: periodReturn,
          bonusDelta: bonusReturn,
          balanceAfter,
          source: 'ai',
          bizType: origTx.bizType,
          bizId: origTx.id,
          idempotencyKey: params.refundIdempotencyKey,
          remark: params.remark ?? 'AI 任务失败原路退还积分',
        }),
      )

      return {
        transactionId: tx.id,
        periodBalance: account.periodBalance,
        bonusBalance: account.bonusBalance,
        totalBalance: balanceAfter,
        periodDelta: tx.periodDelta,
        bonusDelta: tx.bonusDelta,
      }
    })
  }

  /**
   * 平台手工发放/扣减积分（仅操作永久奖励余额池 bonusBalance，永不清零，全程审计留痕）。
   */
  async adjust(dto: CreditAdjustDto, operatorId: string | null): Promise<CreditMutationResult> {
    const idempotencyKey = dto.idempotencyKey ?? `adjust:${randomUUID()}`
    return this.accountRepository.manager.transaction(async (manager) => {
      const existed = await manager.findOne(CreditTransactionEntity, {
        where: { tenantId: dto.tenantId, idempotencyKey },
      })
      if (existed) {
        const current = await this.lockAccount(manager, dto.tenantId)
        return {
          transactionId: existed.id,
          periodBalance: current.periodBalance,
          bonusBalance: current.bonusBalance,
          totalBalance: current.periodBalance + current.bonusBalance,
          periodDelta: existed.periodDelta,
          bonusDelta: existed.bonusDelta,
        }
      }

      const account = await this.lockAccount(manager, dto.tenantId)
      if (dto.amount < 0 && account.bonusBalance + dto.amount < 0)
        throw businessError(TenantErrorCode.CREDIT_INSUFFICIENT.message, {
          code: TenantErrorCode.CREDIT_INSUFFICIENT,
        })

      account.bonusBalance += dto.amount
      if (dto.amount > 0)
        account.totalGranted = String(BigInt(account.totalGranted) + BigInt(dto.amount))
      account.version += 1
      await manager.save(CreditAccountEntity, account)

      const balanceAfter = account.periodBalance + account.bonusBalance
      const tx = await manager.save(
        CreditTransactionEntity,
        manager.create(CreditTransactionEntity, {
          tenantId: dto.tenantId,
          memberId: operatorId,
          type: 'adjust',
          amount: dto.amount,
          periodDelta: 0,
          bonusDelta: dto.amount,
          balanceAfter,
          source: 'manual',
          bizType: 'platform_adjust',
          bizId: null,
          idempotencyKey,
          remark: dto.remark,
        }),
      )

      return {
        transactionId: tx.id,
        periodBalance: account.periodBalance,
        bonusBalance: account.bonusBalance,
        totalBalance: balanceAfter,
        periodDelta: 0,
        bonusDelta: dto.amount,
      }
    })
  }

  /**
   * 三段式结算（一）预冻结积分：
   * - 幂等：相同 (tenantId, idempotencyKey) 返回已有冻结单；
   * - 优先冻结 periodBalance，不足再冻结 bonusBalance，并转入 frozenPeriodBalance / frozenBonusBalance。
   */
  async reserve(params: CreditReserveParams, now: Date = new Date()): Promise<CreditReservationResult> {
    if (params.estimatedAmount <= 0)
      throw businessError('冻结积分必须为正整数')

    return this.accountRepository.manager.transaction(async (manager) => {
      const existed = await manager.findOne(CreditReservationEntity, {
        where: { tenantId: params.tenantId, idempotencyKey: params.idempotencyKey },
      })
      if (existed) {
        const current = await this.lockAccount(manager, params.tenantId)
        return this.toReservationResult(existed, current)
      }

      if (params.tenantId !== PLATFORM_TENANT_ID) {
        const subscription = await manager.findOne(SubscriptionEntity, { where: { tenantId: params.tenantId } })
        if (!subscription || !isSubscriptionActive(subscription.expireAt, now)) {
          throw businessError(TenantErrorCode.SUBSCRIPTION_EXPIRED.message, {
            code: TenantErrorCode.SUBSCRIPTION_EXPIRED,
          })
        }
      }

      const account = await this.ensurePeriodRolled(params.tenantId, now, manager)
      const available = account.periodBalance + account.bonusBalance
      if (available < params.estimatedAmount) {
        throw businessError(TenantErrorCode.CREDIT_INSUFFICIENT.message, {
          code: TenantErrorCode.CREDIT_INSUFFICIENT,
        })
      }

      const periodFreeze = Math.min(account.periodBalance, params.estimatedAmount)
      const bonusFreeze = params.estimatedAmount - periodFreeze
      account.periodBalance -= periodFreeze
      account.bonusBalance -= bonusFreeze
      account.frozenPeriodBalance = (account.frozenPeriodBalance ?? 0) + periodFreeze
      account.frozenBonusBalance = (account.frozenBonusBalance ?? 0) + bonusFreeze
      account.version += 1
      await manager.save(CreditAccountEntity, account)

      const ttlSec = params.ttlSec ?? 7200
      const reservation = await manager.save(
        CreditReservationEntity,
        manager.create(CreditReservationEntity, {
          tenantId: params.tenantId,
          memberId: params.memberId,
          reservedTotal: params.estimatedAmount,
          reservedPeriod: periodFreeze,
          reservedBonus: bonusFreeze,
          settledTotal: 0,
          settledPeriod: 0,
          settledBonus: 0,
          status: 'reserved',
          bizType: params.bizType,
          bizId: params.bizId,
          idempotencyKey: params.idempotencyKey,
          periodStartSnapshot: account.periodStart,
          expiresAt: new Date(now.getTime() + ttlSec * 1000),
          remark: params.remark ?? null,
        }),
      )

      return this.toReservationResult(reservation, account)
    })
  }

  /**
   * 三段式结算（二）核销实扣（支持单次终态核销与长标书分章阶段核销）：
   * - 优先核销冻结周期池份额，不足再核销冻结永久池份额，写入真实 consume 流水；
   * - finalize=true（默认）时，多余未消耗冻结额原路退回（跨月周期滚动后仅退回 bonus 份额，过期周期池不复活）。
   */
  async settle(params: CreditSettleParams, now: Date = new Date()): Promise<CreditReservationResult> {
    if (params.actualAmount < 0) {
      throw businessError(TenantErrorCode.CREDIT_RESERVATION_INVALID.message, {
        code: TenantErrorCode.CREDIT_RESERVATION_INVALID,
      })
    }
    const finalize = params.finalize ?? true

    return this.accountRepository.manager.transaction(async (manager) => {
      const account = await this.ensurePeriodRolled(params.tenantId, now, manager)
      const reservation = await manager.findOne(CreditReservationEntity, {
        where: { id: params.reservationId, tenantId: params.tenantId },
      })
      if (!reservation) {
        throw businessError(TenantErrorCode.CREDIT_RESERVATION_NOT_EXISTS.message, {
          code: TenantErrorCode.CREDIT_RESERVATION_NOT_EXISTS,
        })
      }

      // 幂等保护：同一核销幂等键重复调用直接返回当前态
      const existedTx = await manager.findOne(CreditTransactionEntity, {
        where: { tenantId: params.tenantId, idempotencyKey: params.idempotencyKey },
      })
      if (existedTx)
        return this.toReservationResult(reservation, account)

      if (reservation.status === 'settled' || reservation.status === 'cancelled') {
        throw businessError(TenantErrorCode.CREDIT_RESERVATION_INVALID.message, {
          code: TenantErrorCode.CREDIT_RESERVATION_INVALID,
        })
      }

      const remPeriod = reservation.reservedPeriod - reservation.settledPeriod
      const remBonus = reservation.reservedBonus - reservation.settledBonus
      const remaining = remPeriod + remBonus
      if (params.actualAmount > remaining) {
        throw businessError(TenantErrorCode.CREDIT_RESERVATION_INVALID.message, {
          code: TenantErrorCode.CREDIT_RESERVATION_INVALID,
        })
      }

      // 1. 优先从冻结周期池核销，再从冻结永久池核销
      const deductPeriod = Math.min(remPeriod, params.actualAmount)
      const deductBonus = params.actualAmount - deductPeriod
      account.frozenPeriodBalance = Math.max(0, (account.frozenPeriodBalance ?? 0) - deductPeriod)
      account.frozenBonusBalance = Math.max(0, (account.frozenBonusBalance ?? 0) - deductBonus)
      account.totalConsumed = String(BigInt(account.totalConsumed) + BigInt(params.actualAmount))

      reservation.settledPeriod += deductPeriod
      reservation.settledBonus += deductBonus
      reservation.settledTotal += params.actualAmount

      // 2. 终态核销时释放未消耗余量
      if (finalize) {
        const leftoverPeriod = reservation.reservedPeriod - reservation.settledPeriod
        const leftoverBonus = reservation.reservedBonus - reservation.settledBonus
        this.releaseLeftoverFrozen(account, reservation, leftoverPeriod, leftoverBonus)
        reservation.status = 'settled'
      }
      else {
        reservation.status = reservation.settledTotal >= reservation.reservedTotal ? 'settled' : 'partial_settled'
      }

      account.version += 1
      await manager.save(CreditAccountEntity, account)
      await manager.save(CreditReservationEntity, reservation)

      if (params.actualAmount > 0) {
        await manager.save(
          CreditTransactionEntity,
          manager.create(CreditTransactionEntity, {
            tenantId: params.tenantId,
            memberId: reservation.memberId,
            type: 'consume',
            amount: -params.actualAmount,
            periodDelta: -deductPeriod,
            bonusDelta: -deductBonus,
            balanceAfter: account.periodBalance + account.bonusBalance,
            source: 'ai',
            bizType: reservation.bizType,
            bizId: reservation.bizId,
            idempotencyKey: params.idempotencyKey,
            remark: params.remark ?? 'AI 任务实扣核销',
          }),
        )
      }

      return this.toReservationResult(reservation, account)
    })
  }

  /**
   * 三段式结算（三）取消冻结并原路退回未核销份额（任务失败、用户取消或僵尸冻结单定时兜底）。
   */
  async cancelReservation(
    params: CreditCancelReservationParams,
    now: Date = new Date(),
  ): Promise<CreditReservationResult> {
    return this.accountRepository.manager.transaction(async (manager) => {
      const account = await this.ensurePeriodRolled(params.tenantId, now, manager)
      const reservation = await manager.findOne(CreditReservationEntity, {
        where: { id: params.reservationId, tenantId: params.tenantId },
      })
      if (!reservation) {
        throw businessError(TenantErrorCode.CREDIT_RESERVATION_NOT_EXISTS.message, {
          code: TenantErrorCode.CREDIT_RESERVATION_NOT_EXISTS,
        })
      }
      if (reservation.status === 'cancelled' || reservation.status === 'settled')
        return this.toReservationResult(reservation, account)

      const leftoverPeriod = reservation.reservedPeriod - reservation.settledPeriod
      const leftoverBonus = reservation.reservedBonus - reservation.settledBonus
      this.releaseLeftoverFrozen(account, reservation, leftoverPeriod, leftoverBonus)

      reservation.status = 'cancelled'
      if (params.reason)
        reservation.remark = params.reason

      account.version += 1
      await manager.save(CreditAccountEntity, account)
      await manager.save(CreditReservationEntity, reservation)

      return this.toReservationResult(reservation, account)
    })
  }

  /** 定时兜底：回收超时未结算的僵尸冻结单，防止异常宕机导致租户积分永久锁死 */
  async reclaimExpiredReservations(now: Date = new Date()): Promise<number> {
    if (!this.reservationRepository)
      return 0
    const expired = await this.reservationRepository.find({
      where: {
        status: In(['reserved', 'partial_settled']),
        expiresAt: LessThan(now),
      },
      take: 100,
    })
    let count = 0
    for (const item of expired) {
      try {
        await this.cancelReservation({
          tenantId: item.tenantId,
          reservationId: item.id,
          reason: '冻结超时自动解冻兜底回收',
        }, now)
        count++
      }
      catch (err) {
        this.logger.warn(`回收超时积分冻结单失败（id=${item.id}）：${(err as Error).message}`)
      }
    }
    return count
  }

  /** 释放剩余冻结额：同周期原路退回各自池；跨月滚动后仅退回永久池，已过期周期池不再复活 */
  private releaseLeftoverFrozen(
    account: CreditAccountEntity,
    reservation: CreditReservationEntity,
    leftoverPeriod: number,
    leftoverBonus: number,
  ): void {
    if (leftoverPeriod > 0) {
      account.frozenPeriodBalance = Math.max(0, (account.frozenPeriodBalance ?? 0) - leftoverPeriod)
      const samePeriod = reservation.periodStartSnapshot.getTime() >= account.periodStart.getTime()
      if (samePeriod)
        account.periodBalance += leftoverPeriod
    }
    if (leftoverBonus > 0) {
      account.frozenBonusBalance = Math.max(0, (account.frozenBonusBalance ?? 0) - leftoverBonus)
      account.bonusBalance += leftoverBonus
    }
  }

  private toReservationResult(
    reservation: CreditReservationEntity,
    account: CreditAccountEntity,
  ): CreditReservationResult {
    const remainingFrozen = reservation.status === 'settled' || reservation.status === 'cancelled'
      ? 0
      : Math.max(0, reservation.reservedTotal - reservation.settledTotal)
    return {
      reservationId: reservation.id,
      status: reservation.status,
      reservedTotal: reservation.reservedTotal,
      settledTotal: reservation.settledTotal,
      remainingFrozen,
      periodBalance: account.periodBalance,
      bonusBalance: account.bonusBalance,
      frozenPeriodBalance: account.frozenPeriodBalance ?? 0,
      frozenBonusBalance: account.frozenBonusBalance ?? 0,
    }
  }

  /** 对租户积分账户加行级写锁（不存在抛 CREDIT_ACCOUNT_NOT_EXISTS） */
  private async lockAccount(manager: EntityManager, tenantId: string): Promise<CreditAccountEntity> {
    const account = await manager
      .createQueryBuilder(CreditAccountEntity, 'account')
      .setLock('pessimistic_write')
      .where('account.tenantId = :tenantId', { tenantId })
      .getOne()
    if (!account)
      throw businessError(TenantErrorCode.CREDIT_ACCOUNT_NOT_EXISTS.message, {
        code: TenantErrorCode.CREDIT_ACCOUNT_NOT_EXISTS,
      })
    return account
  }

  private toAccountVo(account: CreditAccountEntity): CreditAccountVo {
    return {
      tenantId: account.tenantId,
      periodBalance: account.periodBalance,
      bonusBalance: account.bonusBalance,
      totalBalance: account.periodBalance + account.bonusBalance,
      frozenPeriodBalance: account.frozenPeriodBalance ?? 0,
      frozenBonusBalance: account.frozenBonusBalance ?? 0,
      periodGranted: account.periodGranted,
      periodStart: account.periodStart,
      periodEnd: account.periodEnd,
      totalGranted: Number(account.totalGranted),
      totalConsumed: Number(account.totalConsumed),
    }
  }

  private toTxVo(tx: CreditTransactionEntity): CreditTransactionVo {
    return {
      id: tx.id,
      tenantId: tx.tenantId,
      memberId: tx.memberId,
      type: tx.type,
      amount: tx.amount,
      periodDelta: tx.periodDelta,
      bonusDelta: tx.bonusDelta,
      balanceAfter: tx.balanceAfter,
      source: tx.source,
      bizType: tx.bizType,
      bizId: tx.bizId,
      idempotencyKey: tx.idempotencyKey,
      remark: tx.remark,
      createTime: tx.createTime,
    }
  }
}
