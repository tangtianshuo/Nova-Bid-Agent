/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: bid 模块错误码常量表（模块段 004，段位登记表见 docs/指南/统一响应与异常处理设计.md）
 */
import { ErrorCode } from '../../common/errors/error-code'

/**
 * bid 模块（模块段 004）分域错误码。
 *
 * 子域划分：001 标书项目；数值 = 4 × 10^8 + 1 × 10^5 + 序号（400100xxx）。
 */
export const BidErrorCode = {
  /** 标书项目不存在（跨租户按 id 访问同样返回此码，不泄露他租户数据存在性） */
  PROJECT_NOT_EXISTS: new ErrorCode(400100000, '标书项目不存在'),
  /** 本租户下该项目编号已存在（不同租户可使用相同编号） */
  PROJECT_CODE_DUPLICATE: new ErrorCode(400100001, '本租户下该项目编号已存在'),
  /** AI 生成标书大纲失败，已自动退还预扣积分 */
  AI_GENERATE_FAILED: new ErrorCode(400100002, 'AI 生成标书大纲失败，已自动退还预扣积分'),
  /** 当前套餐未开启高级导出功能 */
  FEATURE_EXPORT_DISABLED: new ErrorCode(400100003, '当前套餐未开启高级导出功能，请升级套餐'),
} as const
