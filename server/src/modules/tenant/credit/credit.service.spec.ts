import { describe, expect, it } from '@jest/globals'

import { CreditAccountEntity } from '../entities/credit-account.entity'
import { CreditTransactionEntity } from '../entities/credit-transaction.entity'
import { SubscriptionEntity } from '../entities/subscription.entity'
import { TenantErrorCode } from '../error-codes'
import { CreditService } from './credit.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'

function makeCreditHarness(options: {
  periodBalance?: number
  bonusBalance?: number
  periodStart?: Date
  periodEnd?: Date
  subExpireAt?: Date
  creditsPerPeriod?: number
} = {}) {
  const now = new Date('2026-06-15T00:00:00.000Z')
  const account: CreditAccountEntity = Object.assign(new CreditAccountEntity(), {
    id: 'acc-1',
    tenantId: TENANT_A,
    periodBalance: options.periodBalance ?? 100,
    bonusBalance: options.bonusBalance ?? 50,
    periodGranted: options.creditsPerPeriod ?? 100,
    periodStart: options.periodStart ?? new Date('2026-06-01T00:00:00.000Z'),
    periodEnd: options.periodEnd ?? new Date('2026-07-01T00:00:00.000Z'),
    totalGranted: '150',
    totalConsumed: '0',
    version: 1,
  })
  const subscription: SubscriptionEntity = Object.assign(new SubscriptionEntity(), {
    id: 'sub-1',
    tenantId: TENANT_A,
    planId: 'plan-1',
    planName: '基础版',
    tierCode: 'basic',
    periodType: 'monthly',
    quotasSnapshot: {
      maxUsers: 10,
      maxDepts: 10,
      maxStorageMb: -1,
      creditsPerPeriod: options.creditsPerPeriod ?? 200,
      featureApi: false,
      featureSso: false,
      featureExport: true,
      featureBranding: false,
    },
    startAt: new Date('2026-06-01T00:00:00.000Z'),
    expireAt: options.subExpireAt ?? new Date('2026-12-31T00:00:00.000Z'),
  })
  const txs: CreditTransactionEntity[] = []
  let txSeq = 1

  const manager = {
    createQueryBuilder: () => ({
      setLock: () => ({
        where: (_sql: string, params: { tenantId: string }) => ({
          getOne: () => Promise.resolve(params.tenantId === account.tenantId ? account : null),
        }),
      }),
    }),
    findOne: (entity: unknown, { where }: { where: Record<string, unknown> }) => {
      if (entity === SubscriptionEntity)
        return Promise.resolve(where.tenantId === subscription.tenantId ? subscription : null)
      if (entity === CreditTransactionEntity) {
        return Promise.resolve(
          txs.find(tx =>
            Object.entries(where).every(([k, v]) => (tx as unknown as Record<string, unknown>)[k] === v),
          ) ?? null,
        )
      }
      if (entity === CreditAccountEntity)
        return Promise.resolve(where.tenantId === account.tenantId ? account : null)
      return Promise.resolve(null)
    },
    create: (_entity: unknown, data: Partial<CreditTransactionEntity>) =>
      Object.assign(new CreditTransactionEntity(), { createTime: now }, data),
    save: (_entity: unknown, obj: unknown) => {
      if (obj instanceof CreditTransactionEntity) {
        obj.id ??= `tx-${txSeq++}`
        obj.createTime ??= now
        txs.push(obj)
      }
      return Promise.resolve(obj)
    },
    insert: (_entity: unknown, data: Partial<CreditTransactionEntity>) => {
      const tx = Object.assign(new CreditTransactionEntity(), { id: `tx-${txSeq++}`, createTime: now }, data)
      txs.push(tx)
      return Promise.resolve({})
    },
  }

  const accountRepository = {
    manager: {
      transaction: <T>(cb: (m: typeof manager) => Promise<T>) => cb(manager),
    },
  }
  const service = new CreditService(accountRepository as never, {} as never, {} as never)
  return { service, account, txs, now }
}

describe('CreditService 双余额池共享积分账本', () => {
  it('consume 应优先扣减 periodBalance，不足部分再扣 bonusBalance，且重复幂等键不重复扣减', async () => {
    const { service, account, now } = makeCreditHarness({ periodBalance: 80, bonusBalance: 50 })

    const res1 = await service.consume({
      tenantId: TENANT_A,
      memberId: 'u1',
      amount: 100,
      bizType: 'ai_bid_generate',
      bizId: 'bid-1',
      idempotencyKey: 'consume:bid-1',
    }, now)

    expect(res1.periodDelta).toBe(-80)
    expect(res1.bonusDelta).toBe(-20)
    expect(res1.periodBalance).toBe(0)
    expect(res1.bonusBalance).toBe(30)
    expect(res1.totalBalance).toBe(30)

    // 相同幂等键重复调用应直接返回原结果，不二次扣减
    const res2 = await service.consume({
      tenantId: TENANT_A,
      memberId: 'u1',
      amount: 100,
      bizType: 'ai_bid_generate',
      bizId: 'bid-1',
      idempotencyKey: 'consume:bid-1',
    }, now)
    expect(res2.transactionId).toBe(res1.transactionId)
    expect(account.bonusBalance).toBe(30)
  })

  it('双池总余额不足时应抛 CREDIT_INSUFFICIENT（300500001）', async () => {
    const { service, now } = makeCreditHarness({ periodBalance: 20, bonusBalance: 10 })
    await expect(
      service.consume({
        tenantId: TENANT_A,
        memberId: 'u1',
        amount: 50,
        bizType: 'ai_bid_generate',
        bizId: 'bid-2',
        idempotencyKey: 'consume:bid-2',
      }, now),
    ).rejects.toMatchObject({ code: TenantErrorCode.CREDIT_INSUFFICIENT.code })
  })

  it('预扣后任务失败调用 refund 应原路退回对应余额池，且同一扣减禁止二次退还', async () => {
    const { service, account, now } = makeCreditHarness({ periodBalance: 60, bonusBalance: 50 })
    await service.consume({
      tenantId: TENANT_A,
      memberId: 'u1',
      amount: 80,
      bizType: 'ai_bid_generate',
      bizId: 'bid-3',
      idempotencyKey: 'consume:bid-3',
    }, now)
    expect(account.periodBalance).toBe(0)
    expect(account.bonusBalance).toBe(30)

    const refundRes = await service.refund({
      tenantId: TENANT_A,
      memberId: 'u1',
      origConsumeIdempotencyKey: 'consume:bid-3',
      refundIdempotencyKey: 'refund:bid-3',
    }, now)
    expect(refundRes.periodDelta).toBe(60)
    expect(refundRes.bonusDelta).toBe(20)
    expect(account.periodBalance).toBe(60)
    expect(account.bonusBalance).toBe(50)

    // 使用新退还幂等键试图重复退同一笔扣减 → 拒绝
    await expect(
      service.refund({
        tenantId: TENANT_A,
        memberId: 'u1',
        origConsumeIdempotencyKey: 'consume:bid-3',
        refundIdempotencyKey: 'refund:bid-3-dup',
      }, now),
    ).rejects.toMatchObject({ code: TenantErrorCode.CREDIT_REFUND_INVALID.code })
  })

  it('月末周期滚动应仅清零 periodBalance、保留 bonusBalance 并为有效订阅发放下月周期积分', async () => {
    const { service, account, txs } = makeCreditHarness({
      periodBalance: 45,
      bonusBalance: 120,
      periodStart: new Date('2026-05-01T00:00:00.000Z'),
      periodEnd: new Date('2026-06-01T00:00:00.000Z'),
      creditsPerPeriod: 300,
    })

    const rolled = await service.ensurePeriodRolled(TENANT_A, new Date('2026-06-02T00:00:00.000Z'))
    expect(rolled.bonusBalance).toBe(120)
    expect(rolled.periodBalance).toBe(300)
    expect(account.periodGranted).toBe(300)
    expect(txs.some(t => t.type === 'expire' && t.periodDelta === -45 && t.bonusDelta === 0)).toBe(true)
    expect(txs.some(t => t.type === 'grant' && t.periodDelta === 300)).toBe(true)
  })

  it('平台手工 adjust 仅操作永久奖励余额 bonusBalance', async () => {
    const { service, account } = makeCreditHarness({ periodBalance: 50, bonusBalance: 20 })
    const res = await service.adjust(
      { tenantId: TENANT_A, amount: 100, remark: '大客户补偿' },
      'platform-admin',
    )
    expect(res.periodDelta).toBe(0)
    expect(res.bonusDelta).toBe(100)
    expect(account.periodBalance).toBe(50)
    expect(account.bonusBalance).toBe(120)
  })
})
