/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标工作台前端领域类型与默认暗标排版样式契约（与后端 bid.constants.ts 保持严格一致）
 */

export type BidProjectStatus = 'draft' | 'generating' | 'completed' | 'failed'
export type BidProjectType = 'engineering' | 'service' | 'general' | 'software' | 'goods'
export type BidParseStatus = 'none' | 'parsing' | 'ready' | 'failed'
export type BidProposalStage =
  | 'step1_setup'
  | 'step2_requirements'
  | 'step3_outline'
  | 'step4_writing'
  | 'exported'
export type BidOutlineStrategy = 'merged' | 'scoring_only' | 'composition_only' | 'custom'
export type BidBodyStyle = 'text' | 'table' | 'rich_media'
export type BidCoverStyle = 'classic' | 'modern' | 'minimal' | 'engineering' | 'dark_bid' | 'gov'

export interface BidScoringCriterion {
  id: string
  category: string
  item: string
  maxScore: number
  detail: string
}

export interface BidHeadingStyleConfig {
  level: 1 | 2 | 3 | 4 | 5 | 6
  font: string
  fontSizePt: number
  bold: boolean
}

export interface BidMarginMmConfig {
  top: number
  bottom: number
  left: number
  right: number
}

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

export interface BidProposalSummaryVO {
  id: string
  projectId: string
  name: string
  isPrimary: boolean
  targetPages: number
  targetWords: number
  stage: BidProposalStage
  progressPercent: number
  totalWords: number
  updateTime: number
}

export interface BidProjectVO {
  id: string
  tenantId: string
  projectCode: string
  title: string
  customerName: string
  budget: number
  status: BidProjectStatus
  outlineContent: string | null
  aiRunCount: number
  projectType: BidProjectType
  bidOpeningAt: number | null
  tenderFileIds: string[]
  boqFileIds: string[]
  drawingFileIds: string[]
  parsedTenderMarkdown: string | null
  tenderRequirements: string | null
  bidComposition: string | null
  scoringCriteria: BidScoringCriterion[]
  boqSummary: string | null
  drawingSummary: string | null
  parseStatus: BidParseStatus
  parseTaskId: string | null
  parseErrorMessage: string | null
  proposals?: BidProposalSummaryVO[]
  createTime: number
  updateTime: number
}

export interface BidProposalVO {
  id: string
  tenantId: string
  deptId: string | null
  projectId: string
  name: string
  isPrimary: boolean
  targetPages: number
  targetWords: number
  styleConfig: BidStyleConfig
  outlineStrategy: BidOutlineStrategy
  linkedKbDocIds: string[]
  linkedKbProductIds: string[]
  stage: BidProposalStage
  progressPercent: number
  totalWords: number
  contentHash: string | null
  exportedAt: number | null
  createTime: number
  updateTime: number
}

export interface BidProposalDetailVO extends BidProposalVO {
  project: BidProjectVO
}

export interface BidStylePresetVO {
  id: string
  name: string
  isDefault: boolean
  styleConfig: BidStyleConfig
  createTime: number
  updateTime: number
}

export interface BidTenderPreviewFileVO {
  fileId: string
  slot: 'tender' | 'boq' | 'drawing'
  originalName: string
  mimeType: string
  sizeBytes: number
  downloadUrl: string
  expiresIn: number
}

export interface BidTenderPreviewVO {
  projectId: string
  parseStatus: BidParseStatus
  parsedTenderMarkdown: string | null
  files: BidTenderPreviewFileVO[]
}

export const BID_WORDS_PER_PAGE = 500

export const BID_PROJECT_TYPE_OPTIONS: { label: string, value: BidProjectType }[] = [
  { label: '工程类', value: 'engineering' },
  { label: '服务类', value: 'service' },
  { label: '通用', value: 'general' },
  { label: '软件类', value: 'software' },
  { label: '货物类', value: 'goods' },
]

export const BID_STAGE_LABELS: Record<BidProposalStage, string> = {
  step1_setup: 'Step 1 建方案',
  step2_requirements: 'Step 2 校对要求',
  step3_outline: 'Step 3 编目录',
  step4_writing: 'Step 4 写正文',
  exported: '已导出',
}

export const DEFAULT_BID_STYLE_CONFIG: BidStyleConfig = {
  darkBidMode: false,
  bwImages: false,
  stripSpaces: false,
  noSubject: false,
  bodyStyle: 'rich_media',
  coverStyle: 'classic',
  paperSize: 'A4',
  orientation: 'portrait',
  marginMm: { top: 25.4, bottom: 25.4, left: 31.8, right: 31.8 },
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
