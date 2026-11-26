/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: kb 模块分段错误码定义（模块段 006：001 目录 / 002 文档 / 003 图片 / 004 产品）
 */

import { ErrorCode } from '../../common/errors/error-code'

export const KbErrorCode = {
  // ===== 子域 001：知识库目录树 =====
  CATEGORY_NOT_EXISTS: new ErrorCode(600100000, '知识库目录不存在'),
  CATEGORY_NAME_DUPLICATE: new ErrorCode(600100001, '同级目录下已存在相同名称的目录'),
  CATEGORY_HAS_CHILDREN: new ErrorCode(600100002, '请先删除或移出子目录后再删除当前目录'),
  CATEGORY_CYCLE_DETECTED: new ErrorCode(600100003, '上级目录不能指向自身或其子目录'),
  CATEGORY_TYPE_MISMATCH: new ErrorCode(600100004, '目录类型与当前知识库类型不匹配'),

  // ===== 子域 002：文档素材 =====
  DOCUMENT_NOT_EXISTS: new ErrorCode(600200000, '知识库文档不存在'),
  DOCUMENT_FILE_INVALID: new ErrorCode(600200001, '关联文件不存在或尚未上传完成'),
  DOCUMENT_PARSING_IN_PROGRESS: new ErrorCode(600200002, '文档正在解析中，请稍后再试'),

  // ===== 子域 003：图片素材 =====
  IMAGE_NOT_EXISTS: new ErrorCode(600300000, '知识库图片不存在'),
  IMAGE_FILE_INVALID: new ErrorCode(600300001, '关联图片文件不存在或尚未上传完成'),

  // ===== 子域 004：产品素材 =====
  PRODUCT_NOT_EXISTS: new ErrorCode(600400000, '知识库产品不存在'),
  PRODUCT_FILE_INVALID: new ErrorCode(600400001, '关联产品手册文件不存在或尚未上传完成'),
} as const
