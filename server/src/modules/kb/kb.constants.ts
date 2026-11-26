/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识资产管理（KB）模块公共类型与任务类型常量
 */

export type KbType = 'doc' | 'image' | 'product'

export type KbDocumentParseStatus = 'pending' | 'parsing' | 'ready' | 'failed'

export type KbImageParseStatus = 'pending' | 'ready' | 'failed'

export const KB_TASK_TYPES = {
  DOCUMENT_PARSE: 'kb.document.parse',
  PRODUCT_AI_EXTRACT: 'kb.product.ai_extract',
} as const

/** 根目录唯一索引占位 UUID（避免 PostgreSQL UNIQUE 索引忽略 NULL parent_id） */
export const ROOT_CATEGORY_SENTINEL_UUID = '00000000-0000-0000-0000-000000000000'
