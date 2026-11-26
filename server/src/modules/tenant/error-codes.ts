/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: tenant 模块错误码常量表（模块段 003，段位登记表见 docs/指南/统一响应与异常处理设计.md）
 */
import { ErrorCode } from '../../common/errors/error-code'

/**
 * tenant 模块（模块段 003）分域错误码。
 *
 * 子域划分：001 租户 / 002 套餐 / 003 订阅与订单 / 004 准入与配额 / 005 共享积分 / 006 自助注册。
 */
export const TenantErrorCode = {
  // ===== 子域 001：租户 =====
  TENANT_NOT_EXISTS: new ErrorCode(300100000, '租户不存在'),
  TENANT_CODE_DUPLICATE: new ErrorCode(300100001, '租户编码已存在'),
  TENANT_PLATFORM_FORBIDDEN: new ErrorCode(300100002, '平台租户不允许该操作'),
  TENANT_HAS_USERS: new ErrorCode(300100003, '租户下存在用户，不允许删除'),
  TENANT_DISABLED: new ErrorCode(300100004, '租户已停用'),
  TENANT_ALREADY_ENTERPRISE: new ErrorCode(300100005, '当前已是企业租户'),

  // ===== 子域 002：套餐 =====
  PLAN_NOT_EXISTS: new ErrorCode(300200000, '套餐不存在'),
  PLAN_CODE_DUPLICATE: new ErrorCode(300200001, '套餐编码已存在'),
  PLAN_OFFLINE: new ErrorCode(300200002, '该套餐已下架'),

  // ===== 子域 003：订阅与订单 =====
  SUBSCRIPTION_NOT_EXISTS: new ErrorCode(300300000, '订阅实例不存在'),
  ORDER_NOT_EXISTS: new ErrorCode(300300001, '订单不存在'),
  SUBSCRIPTION_PERMANENT_FINAL: new ErrorCode(300300002, '当前为付费永久订阅，无需周期续费'),
  ORDER_STATUS_INVALID: new ErrorCode(300300003, '订单状态不允许该操作'),
  SUBSCRIPTION_DOWNGRADE_FORBIDDEN: new ErrorCode(300300004, '暂不支持自助降级至低档套餐'),

  // ===== 子域 004：准入与配额 =====
  QUOTA_EXCEEDED: new ErrorCode(300400001, '已达当前套餐配额上限，请升级套餐'),
  SUBSCRIPTION_EXPIRED: new ErrorCode(300400002, '当前租户订阅已到期或未开通，请续费'),
  TENANT_ACCESS_DISABLED: new ErrorCode(300400003, '当前租户已被停用'),

  // ===== 子域 005：共享积分 =====
  CREDIT_INSUFFICIENT: new ErrorCode(300500001, '租户积分余额不足'),
  CREDIT_ACCOUNT_NOT_EXISTS: new ErrorCode(300500002, '租户积分账户不存在'),
  CREDIT_PERIOD_ROLLOVER_FAILED: new ErrorCode(300500003, '积分周期滚动失败'),
  CREDIT_REFUND_INVALID: new ErrorCode(300500004, '原扣减流水不存在或已退还'),
  CREDIT_RESERVATION_NOT_EXISTS: new ErrorCode(300500005, '积分冻结记录不存在'),
  CREDIT_RESERVATION_INVALID: new ErrorCode(300500006, '积分冻结状态或核销金额不合法'),

  // ===== 子域 006：自助注册 =====
  REGISTER_EMAIL_CODE_INVALID: new ErrorCode(300600001, '邮箱验证码无效或已过期'),
  REGISTER_RATE_LIMITED: new ErrorCode(300600002, '操作过于频繁，请稍后再试'),
} as const
