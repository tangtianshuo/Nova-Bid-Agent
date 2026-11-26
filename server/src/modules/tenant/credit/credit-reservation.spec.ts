import { describe, expect, it, jest } from '@jest/globals'
import type { EntityManager, Repository } from 'typeorm'

import { CreditAccountEntity } from '../entities/credit-account.entity'
import { CreditReservationEntity } from '../entities/credit-reservation.entity'
import { CreditTransactionEntity } from '../entities/credit-transaction.entity'
import { SubscriptionEntity } from '../entities/subscription.entity'
import { TenantErrorCode } from '../error-codes'
import { CreditService } from './credit.service'

function createCreditReservationHarness(initial: {
  tenantId: string
  periodBalance: number
  bonusBalance: number
  periodStart: Date
  periodEnd: Date
}) {
  const account = Object.assign(new CreditAccountEntity(), {
    id: 'acc-1',
    tenantId: initial.tenantId,
    periodBalance: initial.periodBalance,
    bonusBalance: initial.bonusBalance,
    frozenPeriodBalance: 0,
    frozenBonusBalance: 0,
    periodGranted: initial.periodBalance,
    periodStart: initial.periodStart,
    periodEnd: initial.periodEnd,
    totalGranted: String(initial.periodBalance + initial.bonusBalance),
    totalConsumed: '0',
    version: 1,
  })
  const subscription = Object.assign(new SubscriptionEntity(), {
    id: 'sub-1',
    tenantId: initial.tenantId,
    planName: '专业版',
    tierCode: 'pro',
    periodType: 'monthly',
    startAt: initial.periodStart,
    expireAt: new Date('2099-01-01T00:00:00Z'),
    quotasSnapshot: {
      maxUsers: 20,
      maxDepts: 10,
      maxStorageMb: 10240,
      creditsPerPeriod: 500,
      featureApi: true,
      featureSso: false,
      featureExport: true,
      featureBranding: false,
    },
  })

  const reservations = new Map<string, CreditReservationEntity>()
  const txs: CreditTransactionEntity[] = []
  let seq = 0

  const manager = {
    createQueryBuilder: jest.fn(() => ({
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn(() => Promise.resolve(account)),
    })),
    findOne: jest.fn((EntityCls: unknown, opts: { where: Record<string, unknown> }) => {
      if (EntityCls === SubscriptionEntity)
        return Promise.resolve(subscription)
      if (EntityCls === CreditReservationEntity) {
        if (opts.where.id)
          return Promise.resolve(reservations.get(opts.where.id as string) ?? null)
        if (opts.where.idempotencyKey) {
          return Promise.resolve(
            [...reservations.values()].find(
              r => r.tenantId === opts.where.tenantId && r.idempotencyKey === opts.where.idempotencyKey,
            ) ?? null,
          )
        }
      }
      if (EntityCls === CreditTransactionEntity) {
        return Promise.resolve(
          txs.find(t => t.tenantId === opts.where.tenantId && t.idempotencyKey === opts.where.idempotencyKey) ?? null,
        )
      }
      return Promise.resolve(null)
    }),
    create: jest.fn((EntityCls: unknown, partial: Record<string, unknown>) => {
      if (EntityCls === CreditReservationEntity)
        return Object.assign(new CreditReservationEntity(), partial)
      if (EntityCls === CreditTransactionEntity)
        return Object.assign(new CreditTransactionEntity(), partial)
      return partial
    }),
    save: jest.fn((EntityCls: unknown, entity: unknown) => {
      if (EntityCls === CreditAccountEntity)
        return Promise.resolve(entity)
      if (EntityCls === CreditReservationEntity) {
        const r = entity as CreditReservationEntity
        if (!r.id) {
          seq += 1
          r.id = `res-${seq}`
        }
        reservations.set(r.id, r)
        return Promise.resolve(r)
      }
      if (EntityCls === CreditTransactionEntity) {
        const t = entity as CreditTransactionEntity
        seq += 1
        t.id = `tx-${seq}`
        t.createTime = new Date()
        txs.push(t)
        return Promise.resolve(t)
      }
      return Promise.resolve(entity)
    }),
    insert: jest.fn((EntityCls: unknown, entity: Record<string, unknown>) => {
      if (EntityCls === CreditTransactionEntity) {
        seq += 1
        txs.push(Object.assign(new CreditTransactionEntity(), { id: `tx-${seq}`, ...entity }))
      }
      return Promise.resolve()
    }),
    transaction: <T>(cb: (m: EntityManager) => Promise<T>) => cb(manager as unknown as EntityManager),
  }

  const accountRepo = { manager } as unknown as Repository<CreditAccountEntity>
  const txRepo = {} as unknown as Repository<CreditTransactionEntity>
  const subRepo = {} as unknown as Repository<SubscriptionEntity>
  const resRepo = {
    find: jest.fn(() => Promise.resolve([...reservations.values()])),
  } as unknown as Repository<CreditReservationEntity>

  const service = new CreditService(accountRepo, txRepo, subRepo, resRepo)
  return { service, account, reservations, txs }
}

describe('CreditService 三段式动态积分冻结/核销/解冻', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111'
  const periodStart = new Date('2026-11-01T00:00:00Z')
  const periodEnd = new Date('2026-12-01T00:00:00Z')
  const now = new Date('2026-11-15T10:00:00Z')

  it('预冻结（优先冻周期池再冻永久池）→ 分章核销 → 终态核销余量原路退回', async () => {
    const { service, account, txs } = createCreditReservationHarness({
      tenantId,
      periodBalance: 60,
      bonusBalance: 100,
      periodStart,
      periodEnd,
    })

    // 预冻结 100（应从周期池冻 60、永久池冻 40）
    const res = await service.reserve({
      tenantId,
      memberId: 'u1',
      estimatedAmount: 100,
      bizType: 'bid_generate',
      bizId: 'task-1',
      idempotencyKey: 'reserve:task-1',
    }, now)

    expect(res.status).toBe('reserved')
    expect(account.periodBalance).toBe(0)
    expect(account.bonusBalance).toBe(60)
    expect(account.frozenPeriodBalance).toBe(60)
    expect(account.frozenBonusBalance).toBe(40)

    // 第 1 阶段分章核销 30（从冻结周期池扣 30）
    const p1 = await service.settle({
      tenantId,
      reservationId: res.reservationId,
      actualAmount: 30,
      idempotencyKey: 'settle:task-1:ch1',
      finalize: false,
    }, now)
    expect(p1.status).toBe('partial_settled')
    expect(p1.settledTotal).toBe(30)
    expect(p1.remainingFrozen).toBe(70)

    // 终态核销 20（再从冻结周期池扣 20，剩余周期 10 + 永久 40 原路解冻退回）
    const finalRes = await service.settle({
      tenantId,
      reservationId: res.reservationId,
      actualAmount: 20,
      idempotencyKey: 'settle:task-1:final',
      finalize: true,
    }, now)
    expect(finalRes.status).toBe('settled')
    expect(finalRes.settledTotal).toBe(50)
    expect(finalRes.remainingFrozen).toBe(0)
    expect(account.periodBalance).toBe(10)
    expect(account.bonusBalance).toBe(100)
    expect(account.frozenPeriodBalance).toBe(0)
    expect(account.frozenBonusBalance).toBe(0)
    expect(account.totalConsumed).toBe('50')
    expect(txs.filter(t => t.type === 'consume').length).toBe(2)
  })

  it('跨月取消冻结时：永久池份额原路退回，已过期周期池份额不再复活', async () => {
    const { service, account } = createCreditReservationHarness({
      tenantId,
      periodBalance: 40,
      bonusBalance: 100,
      periodStart,
      periodEnd,
    })

    const res = await service.reserve({
      tenantId,
      memberId: 'u1',
      estimatedAmount: 70, // 周期 40 + 永久 30
      bizType: 'bid_generate',
      bizId: 'task-cross',
      idempotencyKey: 'reserve:task-cross',
    }, now)

    expect(account.periodBalance).toBe(0)
    expect(account.bonusBalance).toBe(70)

    // 跨月到 12 月 2 日取消：月度滚动重新发放 500 周期积分，原冻结周期 40 不复活，永久 30 原路退回
    const nextMonth = new Date('2026-12-02T00:00:00Z')
    const cancelled = await service.cancelReservation({
      tenantId,
      reservationId: res.reservationId,
      reason: '任务失败',
    }, nextMonth)

    expect(cancelled.status).toBe('cancelled')
    expect(account.frozenPeriodBalance).toBe(0)
    expect(account.frozenBonusBalance).toBe(0)
    expect(account.periodBalance).toBe(500) // 仅含新月度发放 500，不含旧月冻结 40
    expect(account.bonusBalance).toBe(100) // 70 + 30 原路退回
  })

  it('余额不足时预冻结抛 CREDIT_INSUFFICIENT', async () => {
    const { service } = createCreditReservationHarness({
      tenantId,
      periodBalance: 10,
      bonusBalance: 5,
      periodStart,
      periodEnd,
    })

    await expect(
      service.reserve({
        tenantId,
        memberId: 'u1',
        estimatedAmount: 20,
        bizType: 'bid_generate',
        bizId: 'task-lack',
        idempotencyKey: 'reserve:task-lack',
      }, now),
    ).rejects.toMatchObject({
      code: TenantErrorCode.CREDIT_INSUFFICIENT.code,
    })
  })
})
