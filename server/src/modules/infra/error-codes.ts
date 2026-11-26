/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: infra 模块分段错误码定义（模块段 005：子域 001 对象存储 / 002 异步任务 / 003 向量检索）
 */

import { ErrorCode } from '../../common/errors/error-code'

export const InfraErrorCode = {
  // ===== 子域 001：多租户对象存储与容量配额 =====
  FILE_NOT_EXISTS: new ErrorCode(500100000, '文件不存在'),
  FILE_TYPE_NOT_ALLOWED: new ErrorCode(500100001, '不支持该文件类型'),
  FILE_SIZE_EXCEEDED: new ErrorCode(500100002, '单个文件大小超出上限'),
  STORAGE_QUOTA_EXCEEDED: new ErrorCode(500100003, '租户存储空间不足，请清理文件或升级套餐'),
  FILE_STATUS_INVALID: new ErrorCode(500100004, '文件当前状态不允许该操作'),
  FILE_OBJECT_NOT_UPLOADED: new ErrorCode(500100005, '对象存储中未检测到已上传文件，请重新上传'),
  STORAGE_NOT_CONFIGURED: new ErrorCode(500100006, '对象存储服务未完成配置'),

  // ===== 子域 002：多租户异步任务中心与并发隔离（M3 使用） =====
  TASK_NOT_EXISTS: new ErrorCode(500200000, '异步任务不存在'),
  TASK_CONCURRENT_QUOTA_EXCEEDED: new ErrorCode(500200001, '当前租户并发 AI 任务数已达套餐上限，请稍后再试或升级套餐'),
  TASK_STATUS_INVALID: new ErrorCode(500200002, '当前任务状态不允许该操作'),

  // ===== 子域 003：多租户 RAG 向量检索（M4 使用） =====
  VECTOR_TENANT_REQUIRED: new ErrorCode(500300000, '向量操作必须显式指定租户上下文'),
  VECTOR_EMBEDDING_FAILED: new ErrorCode(500300001, '向量生成失败，请检查模型配置'),
} as const
