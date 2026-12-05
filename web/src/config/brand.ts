/*
 * 作者: Antigravity
 * 创建: 2026-12-05
 *
 * 描述: 产品品牌与业务导览元数据（仅 UI 呈现层，遵循 rules/branding.md 不修改框架内部前缀）
 */

export const BRAND_NAME = 'nova-bid-agent'

export const BRAND_TAGLINE = 'AI 驱动的智能招投标编标工作台'

export const BRAND_SUBTITLE = '覆盖招标解析、目录编排、流式正文写作与暗标合规体检全流程，助力政企与工程团队高效成标。'

export interface BrandHighlightItem {
  title: string
  desc: string
  key: 'parse' | 'write' | 'audit'
}

export const BRAND_HIGHLIGHTS: readonly BrandHighlightItem[] = [
  {
    key: 'parse',
    title: '招标文件 AI 深度解析',
    desc: '自动拆解招标需求、评分细则与废标红线，结构化沉淀项目上下文。',
  },
  {
    key: 'write',
    title: '多方案并行与流式编标',
    desc: '同项目维护多份技术标方案，结合企业知识库素材逐章流式生成正文。',
  },
  {
    key: 'audit',
    title: '暗标合规体检与一键导出',
    desc: '自动排查敏感词与版式风险，按标准工程样式规范导出 Word 成果。',
  },
]

export interface BrandWorkflowStep {
  step: string
  title: string
  desc: string
}

export const BRAND_WORKFLOW_STEPS: readonly BrandWorkflowStep[] = [
  {
    step: '01',
    title: '方案初始化与招标上传',
    desc: '创建标书项目与多版本技术标方案，上传招标文件并设定编制目标。',
  },
  {
    step: '02',
    title: 'AI 招标解析与评分拆解',
    desc: '异步提取技术要求、评分点权重与暗标格式规范，快速核验确认。',
  },
  {
    step: '03',
    title: '智能目录树编排',
    desc: '按评分点自动生成多级技术标大纲，支持字数分配与结构拖拽微调。',
  },
  {
    step: '04',
    title: '流式正文写作与暗标导出',
    desc: '三栏协同富文本编辑、划词微调、知识库素材插入、暗标体检与审批导出。',
  },
]
