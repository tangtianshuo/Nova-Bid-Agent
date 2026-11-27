/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 内置编标提示词与可组合规则片段库（沉淀自竞品动作流调研：行业角色、暗标合规、反占位符、表格策略与 RAG 注入）
 */
import type { BidProjectType, BidStyleConfig } from '../../bid.constants'

export interface WritingPromptFragmentInput {
  projectType: BidProjectType
  styleConfig: BidStyleConfig
  hasDocMaterials: boolean
  hasProductMaterials: boolean
}

export interface WritingPromptFragments {
  rolePrompt: string
  industryGuard: string
  darkBidRules: string
  antiAiRules: string
  tableRules: string
  ragRules: string
}

const ROLE_BY_PROJECT_TYPE: Record<BidProjectType, string> = {
  engineering: '你是资深工程建设技术标编制专家，精通房建、市政、水利与机电施工组织设计及国家现行工程验收规范。',
  service: '你是资深政企服务类技术标编制专家，精通服务方案设计、SLA 响应保障、团队配置与考核闭环。',
  software: '你是资深政企软件与信息化技术标架构专家，精通系统架构、数据安全合规、信创适配与项目交付实施。',
  goods: '你是资深设备与货物采购技术标编制专家，精通技术参数逐条响应、供货安装调试、质保与备品备件方案。',
  general: '你是资深综合政企技术标编制专家，擅长紧扣招标评分细则输出结构严谨、可落地执行的专业技术方案。',
}

/** 根据项目类型、暗标排版配置与素材可用性动态拼装提示词规则片段 */
export function buildWritingPromptFragments(input: WritingPromptFragmentInput): WritingPromptFragments {
  const { projectType, styleConfig, hasDocMaterials, hasProductMaterials } = input

  const industryGuard = projectType === 'engineering'
    ? '编写施工方案时须给出具体工序流程、控制参数与验收标准，可直接指导现场施工；勿在正文中编造冲突的总工期，工期进度与附表保持一致。'
    : '本项目为非工程建设类项目，严禁出现施工机械设备表、劳动力计划表、临时用地表、施工网络图等工程专属表述。'

  const darkBidLines: string[] = []
  if (styleConfig.darkBidMode) {
    darkBidLines.push('【暗标硬约束】严禁出现投标人企业名称、项目经理或具体人员姓名、公章/标识及任何可识别投标人身份的信息。')
  }
  if (styleConfig.noSubject) {
    darkBidLines.push('【无主语约束】全文采用客观专业陈述或“本方案/本项目”视角，严禁使用“我公司”“本公司”等主语。')
  }
  else {
    darkBidLines.push('行文统一采用专业技术标表述视角，前后主语一致、用词规范。')
  }

  const antiAiRules = [
    '1. 严禁使用 [X]、[具体型号]、[具体直径]、[具体厚度]、[XXXX] 等任何占位符或填空式语句。',
    '2. 严禁通过大量“例如……”“比如……”举例子凑字数，所有技术措施必须直接针对本项目落地阐述。',
    '3. 直接输出章节正文 Markdown（标题从 ## 开始，最多四级标题），严禁在开头或结尾添加客套、总结或说明性文字。',
    '4. 段落内部严禁手写 1. / (1) 等数字序号列表，并列要点统一使用 Markdown 无序列表（- ）。',
  ].join('\n')

  const tableRules = styleConfig.bodyStyle === 'text'
    ? '正文采用纯文字严谨表述，不输出 Markdown 表格。'
    : '针对关键技术参数、质量控制点或检查频次，适度穿插规范 Markdown 表格以增强评委可读性。'

  const ragParts: string[] = []
  if (hasDocMaterials) {
    ragParts.push('提供企业参考方案素材时，必须紧密融合素材中的成熟工艺与经验，素材篇幅不足时应逻辑连贯地深化展开，不得靠举例子扩写。')
  }
  if (hasProductMaterials) {
    ragParts.push('提供企业产品素材时，涉及对应设备/产品必须精准引用型号规格与核心技术参数，不得臆造冲突参数。')
  }

  return {
    rolePrompt: ROLE_BY_PROJECT_TYPE[projectType] ?? ROLE_BY_PROJECT_TYPE.general,
    industryGuard,
    darkBidRules: darkBidLines.join('\n'),
    antiAiRules,
    tableRules,
    ragRules: ragParts.join('\n'),
  }
}

/** 统计正文有效字数（汉字、数字与英文词，过滤 Markdown 符号与空白） */
export function countBidWords(text: string): number {
  const cleaned = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*`>|_\-[\]()]/g, ' ')
    .replace(/\s+/g, '')
  return cleaned.length
}
