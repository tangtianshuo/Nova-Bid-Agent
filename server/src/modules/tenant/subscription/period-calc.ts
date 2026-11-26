/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 订阅与积分周期纯函数算法：UTC 日历月加法（月末截断）与 N×30 天保底取大（对齐 AppHub S1/S2）
 */
import { PERMANENT_EXPIRE_AT } from '../tenant.constants'

const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * UTC 日历月加法（月末自动截断，避免 1 月 31 日 + 1 月溢出到 3 月 3 日）。
 */
export function addMonthsClamped(base: Date, months: number): Date {
  const year = base.getUTCFullYear()
  const month = base.getUTCMonth() + months
  const day = base.getUTCDate()
  const targetYear = year + Math.floor(month / 12)
  const targetMonth = ((month % 12) + 12) % 12
  // 目标月的最后一天
  const lastDayOfMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const clampedDay = Math.min(day, lastDayOfMonth)
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      base.getUTCHours(),
      base.getUTCMinutes(),
      base.getUTCSeconds(),
      base.getUTCMilliseconds(),
    ),
  )
}

/**
 * 计算订阅到期时间（AppHub S1 主张）：
 * 取「UTC 日历月加法」与「base + durationMonths * 30 天」两者中的较晚值，确保不亏天数。
 * durationMonths <= 0 视为永久，返回 2999-12-31 哨兵。
 */
export function calcExpireAt(base: Date, durationMonths: number): Date {
  if (durationMonths <= 0)
    return new Date(PERMANENT_EXPIRE_AT.getTime())
  const byCalendar = addMonthsClamped(base, durationMonths)
  const byFloorDays = new Date(base.getTime() + durationMonths * 30 * MS_PER_DAY)
  return byCalendar.getTime() >= byFloorDays.getTime() ? byCalendar : byFloorDays
}

/** 计算月度积分周期的结束时间（统一按 1 个月计算，保证年付/免费永久也按月滚动清零） */
export function calcNextCreditPeriodEnd(periodStart: Date): Date {
  return calcExpireAt(periodStart, 1)
}

/** 实时判定订阅是否有效（AppHub S2：不落状态列，以 expireAt > now 推导） */
export function isSubscriptionActive(expireAt: Date, now: Date = new Date()): boolean {
  return expireAt.getTime() > now.getTime()
}
