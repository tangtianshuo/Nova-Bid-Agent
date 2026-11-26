import { describe, expect, it } from '@jest/globals'

import { PERMANENT_EXPIRE_AT } from '../tenant.constants'
import { addMonthsClamped, calcExpireAt, isSubscriptionActive } from './period-calc'

describe('订阅周期纯函数算法', () => {
  it('addMonthsClamped 在月末应自动截断（1月31日 + 1月 → 2月28日/29日）', () => {
    const jan31NonLeap = new Date('2025-01-31T08:00:00.000Z')
    expect(addMonthsClamped(jan31NonLeap, 1).toISOString()).toBe('2025-02-28T08:00:00.000Z')

    const jan31Leap = new Date('2024-01-31T08:00:00.000Z')
    expect(addMonthsClamped(jan31Leap, 1).toISOString()).toBe('2024-02-29T08:00:00.000Z')
  })

  it('calcExpireAt 应取日历月加法与 N×30 天保底两者较晚值', () => {
    // 2月1日 + 1个月：日历月是3月1日（28天），保底30天是3月3日 → 取较晚值 3月3日
    const feb1 = new Date('2025-02-01T00:00:00.000Z')
    expect(calcExpireAt(feb1, 1).toISOString()).toBe('2025-03-03T00:00:00.000Z')

    // 1月1日 + 1个月：日历月是2月1日（31天），保底30天是1月31日 → 取较晚值 2月1日
    const jan1 = new Date('2025-01-01T00:00:00.000Z')
    expect(calcExpireAt(jan1, 1).toISOString()).toBe('2025-02-01T00:00:00.000Z')
  })

  it('durationMonths <= 0 应返回永久哨兵 2999-12-31', () => {
    expect(calcExpireAt(new Date('2026-01-01T00:00:00.000Z'), 0).getTime()).toBe(PERMANENT_EXPIRE_AT.getTime())
  })

  it('isSubscriptionActive 应严格按 expireAt > now 判定', () => {
    const now = new Date('2026-06-01T00:00:00.000Z')
    expect(isSubscriptionActive(new Date('2026-06-01T00:00:01.000Z'), now)).toBe(true)
    expect(isSubscriptionActive(new Date('2026-06-01T00:00:00.000Z'), now)).toBe(false)
    expect(isSubscriptionActive(new Date('2026-05-31T23:59:59.000Z'), now)).toBe(false)
  })
})
