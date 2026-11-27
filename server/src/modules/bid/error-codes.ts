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
 * 子域划分：
 * - 001 标书项目（400100xxx）
 * - 002 投标方案（400200xxx）
 * - 003 暗标样式方案（400300xxx）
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
  /** 触发招标文件解析前至少需上传一份文件 */
  TENDER_FILES_REQUIRED: new ErrorCode(400100004, '请先上传至少一份招标文件、清单或图纸后再发起解析'),
  /** 当前项目已有招标文件解析任务正在执行 */
  TENDER_PARSE_IN_PROGRESS: new ErrorCode(400100005, '该项目正在解析招标文件，请稍候完成后重试'),

  /** 投标方案不存在（跨租户或超出数据权限范围统一返回此码） */
  PROPOSAL_NOT_EXISTS: new ErrorCode(400200000, '投标方案不存在'),
  /** 关联的企业知识库素材不存在或不属于当前租户 */
  PROPOSAL_KB_ASSET_FORBIDDEN: new ErrorCode(400200001, '所选企业知识库素材不存在或无权引用'),
  /** 关联的上传文件不存在、未就绪或不属于当前租户 */
  PROPOSAL_FILE_ASSET_FORBIDDEN: new ErrorCode(400200002, '所选文件不存在、尚未上传完成或无权访问'),

  /** 暗标样式方案不存在 */
  STYLE_PRESET_NOT_EXISTS: new ErrorCode(400300000, '暗标样式方案不存在'),
  /** 同租户下样式方案名称重复 */
  STYLE_PRESET_NAME_DUPLICATE: new ErrorCode(400300001, '本租户下已存在同名样式方案'),

  /** 标书章节不存在（跨租户或越权访问统一返回此码） */
  CHAPTER_NOT_EXISTS: new ErrorCode(400400000, '标书章节不存在'),
  /** 章节历史版本不存在 */
  CHAPTER_VERSION_NOT_EXISTS: new ErrorCode(400400001, '章节历史版本不存在'),
  /** 目录树存在循环父级引用 */
  CHAPTER_CYCLE_DETECTED: new ErrorCode(400400002, '目录树存在循环父级引用，请检查节点层级关系'),
  /** 当前章节正在由 AI 生成中 */
  CHAPTER_GENERATING: new ErrorCode(400400003, '该章节正在生成中，请稍候完成后重试'),
  /** 当前方案尚无章节目录 */
  PROPOSAL_HAS_NO_CHAPTERS: new ErrorCode(400400004, '当前方案暂无可生成的章节，请先在 Step 3 生成或保存目录'),

  /** 工程附表不存在 */
  APPENDIX_NOT_EXISTS: new ErrorCode(400500000, '工程附表不存在'),

  /** 导出审批单不存在 */
  EXPORT_APPROVAL_NOT_EXISTS: new ErrorCode(400600000, '导出审批单不存在'),
  /** 审批单状态不允许当前操作（仅 pending 状态可审批或驳回） */
  EXPORT_APPROVAL_STATUS_INVALID: new ErrorCode(400600001, '当前审批单状态不可重复审批或驳回'),
  /** 导出文件尚未编译生成或审批未放行 */
  EXPORT_FILE_NOT_READY: new ErrorCode(400600002, '导出文件尚未生成完成或审批已失效，请重新发起导出'),
} as const
