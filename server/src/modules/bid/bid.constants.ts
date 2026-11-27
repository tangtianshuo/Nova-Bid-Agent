/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: bid 模块领域常量与类型契约：项目类型、招标解析状态、方案阶段、目录策略、评分标准与暗标 Word 排版样式契约
 */

export const BID_TASK_TYPES = {
  /** 招标文件/清单/图纸 AI 解析与评分点/暗标样式抽取 */
  TENDER_PARSE: 'bid.tender.parse',
  /** Step 3 量化目录规划与细化 */
  OUTLINE_GENERATE: 'bid.outline.generate',
  /** Step 4 单章 RAG 融合流式写作/重写 */
  CHAPTER_GENERATE: 'bid.chapter.generate',
  /** Step 4 全篇一键分章生成（每章分步核销积分） */
  PROPOSAL_GENERATE_ALL: 'bid.proposal.generate_all',
  /** M8 工程专项附表生成 */
  APPENDIX_GENERATE: 'bid.appendix.generate',
  /** M8 整份暗标 Word/PDF 编译与精确物理算页 */
  PROPOSAL_EXPORT: 'bid.proposal.export',
} as const

/** M8 工程附表生成消耗积分 */
export const BID_APPENDIX_GENERATE_CREDITS = 2

/** 工程 5 大专项附表类型 */
export type BidAppendixType = 'machinery' | 'instrument' | 'labor' | 'temp_site' | 'schedule'

/** 附表列头定义 */
export interface BidAppendixColumnSchema {
  key: string
  label: string
}

/** 导出审批状态 */
export type BidExportApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired'

/** 5 类工程专项附表系统预设表样 */
export const BID_APPENDIX_PRESETS: Record<BidAppendixType, {
  type: BidAppendixType
  title: string
  columns: BidAppendixColumnSchema[]
}> = {
  machinery: {
    type: 'machinery',
    title: '拟投入本标段的主要施工机械设备表',
    columns: [
      { key: 'seq', label: '序号' },
      { key: 'name', label: '设备名称' },
      { key: 'model', label: '型号规格' },
      { key: 'qty', label: '数量' },
      { key: 'origin', label: '国别产地' },
      { key: 'year', label: '制造年份' },
      { key: 'power', label: '额定功率(KW)' },
      { key: 'remark', label: '备注' },
    ],
  },
  instrument: {
    type: 'instrument',
    title: '拟配备本标段的试验和检测仪器设备表',
    columns: [
      { key: 'seq', label: '序号' },
      { key: 'name', label: '仪器设备名称' },
      { key: 'model', label: '型号规格' },
      { key: 'qty', label: '数量' },
      { key: 'origin', label: '国别产地' },
      { key: 'year', label: '制造年份' },
      { key: 'usage', label: '用途' },
    ],
  },
  labor: {
    type: 'labor',
    title: '劳动力计划表',
    columns: [
      { key: 'trade', label: '工种' },
      { key: 'stage1', label: '施工准备阶段' },
      { key: 'stage2', label: '主体施工阶段' },
      { key: 'stage3', label: '安装装饰阶段' },
      { key: 'stage4', label: '竣工收尾阶段' },
    ],
  },
  temp_site: {
    type: 'temp_site',
    title: '临时用地表及场布规划',
    columns: [
      { key: 'purpose', label: '用途' },
      { key: 'area', label: '面积(平方米)' },
      { key: 'location', label: '位置' },
      { key: 'duration', label: '需用时间' },
    ],
  },
  schedule: {
    type: 'schedule',
    title: '计划开竣工日期及施工进度横道图/网络图',
    columns: [
      { key: 'id', label: '节点编号' },
      { key: 'workName', label: '分部分项工序' },
      { key: 'workTime', label: '工期(天)' },
      { key: 'startTime', label: '开始日期' },
      { key: 'endTime', label: '结束日期' },
      { key: 'afterWork', label: '紧后工序' },
      { key: 'labor', label: '投入人数' },
    ],
  },
}

/** 招标文件 AI 解析预冻结积分 */
export const BID_TENDER_PARSE_ESTIMATED_CREDITS = 5

/** Step 3 量化目录生成预冻结积分 */
export const BID_OUTLINE_GENERATE_CREDITS = 5

/** Step 4 单章 AI 撰写消耗积分 */
export const BID_CHAPTER_GENERATE_CREDITS = 3

/** 默认每页估算字数（用于页数 ↔ 目标字数换算） */
export const BID_WORDS_PER_PAGE = 500

/** 章节正文状态 */
export type BidChapterStatus = 'pending' | 'generating' | 'generated' | 'edited'

/** 章节版本来源 */
export type BidChapterVersionSource = 'ai_generate' | 'ai_rewrite' | 'manual_save' | 'restore'

/** Tiptap 划词微调 5 大动作 */
export type BidInlineEditAction = 'rewrite' | 'expand' | 'shorten' | 'to_table' | 'flowchart'

/** 一级目录 A~E 五类权重分组（借鉴动作流页数分配策略） */
export type BidOutlineCategory = 'A_OVERVIEW' | 'B_TECH_PLAN' | 'C_KEY_POINTS' | 'D_QUALITY_SAFETY' | 'E_SCHEDULE_RESOURCE'

/** 章节 RAG 溯源引用条目 */
export interface BidRagCitation {
  chunkId: string
  documentId: string
  kbType: string
  title: string
  headingPath: string | null
  score: number
  excerpt: string
}

/** 标书项目类型（5 类差异化编标场景） */
export type BidProjectType = 'engineering' | 'service' | 'general' | 'software' | 'goods'

/** 招标文件解析状态 */
export type BidParseStatus = 'none' | 'parsing' | 'ready' | 'failed'

/** 投标方案四步向导阶段 */
export type BidProposalStage
  = | 'step1_setup'
    | 'step2_requirements'
    | 'step3_outline'
    | 'step4_writing'
    | 'exported'

/** 目录生成策略（4 选 1） */
export type BidOutlineStrategy = 'merged' | 'scoring_only' | 'composition_only' | 'custom'

/** 正文图文风格 */
export type BidBodyStyle = 'text' | 'table' | 'rich_media'

/** 预设封面样式标识（6 套） */
export type BidCoverStyle = 'classic' | 'modern' | 'minimal' | 'engineering' | 'dark_bid' | 'gov'

/** 结构化技术评分标准条目 */
export interface BidScoringCriterion {
  id: string
  category: string
  item: string
  maxScore: number
  detail: string
}

/** 1~6 级标题排版样式 */
export interface BidHeadingStyleConfig {
  level: 1 | 2 | 3 | 4 | 5 | 6
  font: string
  fontSizePt: number
  bold: boolean
}

/** 四边距配置（毫米） */
export interface BidMarginMmConfig {
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * 标书 Word / 暗标排版样式契约（直接驱动一期 WordRenderService）
 */
export interface BidStyleConfig {
  darkBidMode: boolean
  bwImages: boolean
  stripSpaces: boolean
  noSubject: boolean
  bodyStyle: BidBodyStyle
  coverStyle: BidCoverStyle
  paperSize: 'A4' | 'A3'
  orientation: 'portrait' | 'landscape'
  marginMm: BidMarginMmConfig
  bodyFont: string
  bodyFontSizePt: number
  headingStyles: BidHeadingStyleConfig[]
  includeHeader: boolean
  headerText?: string
  includeFooterPageNo: boolean
  includeToc: boolean
  tocMaxLevel: 1 | 2 | 3
}

/** 默认标书排版样式（兼容标准公文/暗标基线：A4 竖版、宋体小四、上下 25.4mm 左右 31.8mm） */
export const DEFAULT_BID_STYLE_CONFIG: BidStyleConfig = {
  darkBidMode: false,
  bwImages: false,
  stripSpaces: false,
  noSubject: false,
  bodyStyle: 'rich_media',
  coverStyle: 'classic',
  paperSize: 'A4',
  orientation: 'portrait',
  marginMm: {
    top: 25.4,
    bottom: 25.4,
    left: 31.8,
    right: 31.8,
  },
  bodyFont: 'SimSun',
  bodyFontSizePt: 12,
  headingStyles: [
    { level: 1, font: 'SimHei', fontSizePt: 16, bold: true },
    { level: 2, font: 'SimHei', fontSizePt: 15, bold: true },
    { level: 3, font: 'SimHei', fontSizePt: 14, bold: true },
    { level: 4, font: 'SimSun', fontSizePt: 13, bold: true },
    { level: 5, font: 'SimSun', fontSizePt: 12, bold: true },
    { level: 6, font: 'SimSun', fontSizePt: 12, bold: true },
  ],
  includeHeader: false,
  headerText: '',
  includeFooterPageNo: true,
  includeToc: true,
  tocMaxLevel: 3,
}

/**
 * 合并局部样式补丁（用于样式预设加载、手工保存与 AI 提取暗标格式回填），确保四边距与 1~6 级标题完整不丢失
 */
export function mergeBidStyleConfig(
  base?: Partial<BidStyleConfig> | null,
  patch?: Partial<BidStyleConfig> | null,
): BidStyleConfig {
  const b = base ?? {}
  const p = patch ?? {}

  const mergedMargin: BidMarginMmConfig = {
    top: p.marginMm?.top ?? b.marginMm?.top ?? DEFAULT_BID_STYLE_CONFIG.marginMm.top,
    bottom: p.marginMm?.bottom ?? b.marginMm?.bottom ?? DEFAULT_BID_STYLE_CONFIG.marginMm.bottom,
    left: p.marginMm?.left ?? b.marginMm?.left ?? DEFAULT_BID_STYLE_CONFIG.marginMm.left,
    right: p.marginMm?.right ?? b.marginMm?.right ?? DEFAULT_BID_STYLE_CONFIG.marginMm.right,
  }

  const resolvedHeadings = Array.isArray(p.headingStyles) && p.headingStyles.length > 0
    ? p.headingStyles.map(item => ({ ...item }))
    : Array.isArray(b.headingStyles) && b.headingStyles.length > 0
      ? b.headingStyles.map(item => ({ ...item }))
      : DEFAULT_BID_STYLE_CONFIG.headingStyles.map(item => ({ ...item }))

  return {
    darkBidMode: p.darkBidMode ?? b.darkBidMode ?? DEFAULT_BID_STYLE_CONFIG.darkBidMode,
    bwImages: p.bwImages ?? b.bwImages ?? DEFAULT_BID_STYLE_CONFIG.bwImages,
    stripSpaces: p.stripSpaces ?? b.stripSpaces ?? DEFAULT_BID_STYLE_CONFIG.stripSpaces,
    noSubject: p.noSubject ?? b.noSubject ?? DEFAULT_BID_STYLE_CONFIG.noSubject,
    bodyStyle: p.bodyStyle ?? b.bodyStyle ?? DEFAULT_BID_STYLE_CONFIG.bodyStyle,
    coverStyle: p.coverStyle ?? b.coverStyle ?? DEFAULT_BID_STYLE_CONFIG.coverStyle,
    paperSize: p.paperSize ?? b.paperSize ?? DEFAULT_BID_STYLE_CONFIG.paperSize,
    orientation: p.orientation ?? b.orientation ?? DEFAULT_BID_STYLE_CONFIG.orientation,
    marginMm: mergedMargin,
    bodyFont: p.bodyFont ?? b.bodyFont ?? DEFAULT_BID_STYLE_CONFIG.bodyFont,
    bodyFontSizePt: p.bodyFontSizePt ?? b.bodyFontSizePt ?? DEFAULT_BID_STYLE_CONFIG.bodyFontSizePt,
    headingStyles: resolvedHeadings,
    includeHeader: p.includeHeader ?? b.includeHeader ?? DEFAULT_BID_STYLE_CONFIG.includeHeader,
    headerText: p.headerText ?? b.headerText ?? DEFAULT_BID_STYLE_CONFIG.headerText,
    includeFooterPageNo: p.includeFooterPageNo ?? b.includeFooterPageNo ?? DEFAULT_BID_STYLE_CONFIG.includeFooterPageNo,
    includeToc: p.includeToc ?? b.includeToc ?? DEFAULT_BID_STYLE_CONFIG.includeToc,
    tocMaxLevel: p.tocMaxLevel ?? b.tocMaxLevel ?? DEFAULT_BID_STYLE_CONFIG.tocMaxLevel,
  }
}

/**
 * 字数衰减系数校准（借鉴动作流实践）：
 * 含表格或图文并茂时，图表本身占据物理版面，纯文字目标字数按系数折算避免最终导出页数超标。
 */
export function calcEffectiveTargetWords(
  targetWords: number,
  style: Pick<BidStyleConfig, 'bodyStyle'> | null | undefined,
  totalPages: number,
): number {
  const base = Math.max(200, Math.round(targetWords))
  const bodyStyle = style?.bodyStyle ?? 'rich_media'
  let factor = 1
  if (totalPages <= 100) {
    if (bodyStyle === 'rich_media')
      factor = 0.65
    else if (bodyStyle === 'table')
      factor = 0.75
    else
      factor = 0.85
  }
  else {
    if (bodyStyle === 'rich_media')
      factor = 0.75
    else if (bodyStyle === 'table')
      factor = 0.85
    else
      factor = 1
  }
  return Math.max(200, Math.round(base * factor))
}
