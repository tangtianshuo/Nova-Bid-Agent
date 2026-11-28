/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: 工程暗标合规与废标项扫描规则引擎 Skill：检测企业身份泄露、联系方式、人员姓名、占位符残留、Markdown 乱码及自定义黑名单词
 */
import { Injectable } from '@nestjs/common'

export type DarkBidRiskSeverity = 'high' | 'medium' | 'low'
export type DarkBidRiskCategory = 'identity_leak' | 'placeholder' | 'person_name' | 'format_noise' | 'style_config'

export interface DarkBidAuditIssue {
  id: string
  severity: DarkBidRiskSeverity
  category: DarkBidRiskCategory
  categoryLabel: string
  chapterId: string | null
  chapterTitle: string
  matchedText: string
  excerpt: string
  suggestion: string
  suggestedReplacement: string | null
  canAutoFix: boolean
}

export interface DarkBidScanChapterInput {
  id: string
  numbering: string
  title: string
  contentHtml: string | null
}

export interface DarkBidScanInput {
  chapters: DarkBidScanChapterInput[]
  customForbiddenTerms?: string[]
  darkBidMode?: boolean
  includeHeader?: boolean
  headerText?: string | null
}

export interface DarkBidScanResult {
  score: number
  riskLevel: 'safe' | 'warning' | 'danger'
  summary: {
    total: number
    high: number
    medium: number
    low: number
    autoFixable: number
  }
  issues: DarkBidAuditIssue[]
}

interface PatternRule {
  category: DarkBidRiskCategory
  categoryLabel: string
  severity: DarkBidRiskSeverity
  regex: RegExp
  suggestion: string
  replacement: string | null
}

const BUILTIN_RULES: PatternRule[] = [
  {
    category: 'identity_leak',
    categoryLabel: '企业身份泄露（废标高危）',
    severity: 'high',
    regex: /[\u4E00-\u9FA5]{2,20}(?:建筑工程|建设工程|市政工程|建设|建筑|工程|科技|信息|实业|集团)?(?:有限责任公司|股份有限公司|有限公司|集团有限公司|设计院)/g,
    suggestion: '暗标严禁出现任何投标人或具体企业名称，请替换为中性表述',
    replacement: '本工程承包单位',
  },
  {
    category: 'identity_leak',
    categoryLabel: '联系方式泄露（废标高危）',
    severity: 'high',
    regex: /(?<!\d)1[3-9]\d{9}(?!\d)|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?:https?:\/\/|www\.)[^\s<>"'，。；]+/gi,
    suggestion: '暗标正文严禁包含手机号码、电子邮箱或网址链接，请立即清除',
    replacement: '',
  },
  {
    category: 'placeholder',
    categoryLabel: '占位符/填空残留（废标高危）',
    severity: 'high',
    regex: /\[(?:X|x|待补充|待填写|具体[^\]]{0,16}|请填写[^\]]{0,16})\]|【(?:待补充|待填写|请填写[^】]{0,16}|此处填写[^】]{0,16})】|(?<![A-Za-z])XXX+(?![A-Za-z])|_{4,}/g,
    suggestion: '检测到未替换的模板占位符或下划线填空，请补充真实工程参数或替换为规范表述',
    replacement: '按设计文件及现行规范要求执行',
  },
  {
    category: 'person_name',
    categoryLabel: '人员真实姓名风险',
    severity: 'medium',
    regex: /(?:项目经理|技术负责人|项目总工|联系人|编制人|审核人|法人代表|法定代表人)[：:]\s*([\u4E00-\u9FA5]{2,4})/g,
    suggestion: '暗标正文不应出现具体人员真实姓名，请仅保留岗位职务称谓',
    replacement: null,
  },
  {
    category: 'format_noise',
    categoryLabel: 'Markdown/AI 提示残留',
    severity: 'medium',
    regex: /\*\*[^*\n]{1,40}\*\*|```[a-z]*|作为AI语言模型|As an AI language model/gi,
    suggestion: '检测到未渲染的 Markdown 符号或 AI 对话痕迹，请清理以保证暗标卷面整洁',
    replacement: '',
  },
]

function stripHtmlToPlain(html: string): string {
  return html
    .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

function buildExcerpt(text: string, index: number, matchLen: number): string {
  const start = Math.max(0, index - 18)
  const end = Math.min(text.length, index + matchLen + 24)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return `${prefix}${text.slice(start, end).replace(/\s+/g, ' ')}${suffix}`
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

@Injectable()
export class DarkBidAuditSkill {
  scan(input: DarkBidScanInput): DarkBidScanResult {
    const issues: DarkBidAuditIssue[] = []
    let seq = 1

    // 1. 暗标样式配置检查
    if (input.darkBidMode && input.includeHeader && input.headerText?.trim()) {
      issues.push({
        id: `issue-${seq++}`,
        severity: 'high',
        category: 'style_config',
        categoryLabel: '暗标页眉违规（废标高危）',
        chapterId: null,
        chapterTitle: '全局暗标排版配置',
        matchedText: input.headerText.trim(),
        excerpt: `当前已开启暗标模式，但仍启用了自定义页眉「${input.headerText.trim()}」`,
        suggestion: '暗标模式下须关闭页眉或清空页眉文字，避免暴露投标人标识',
        suggestedReplacement: null,
        canAutoFix: false,
      })
    }

    // 2. 自定义敏感词规则（如本企业名称、项目经理姓名）
    const customTerms = (input.customForbiddenTerms ?? [])
      .map(t => t.trim())
      .filter(t => t.length >= 2)
    const customRules: PatternRule[] = customTerms.map(term => ({
      category: 'identity_leak',
      categoryLabel: '自定义禁词命中（废标高危）',
      severity: 'high',
      regex: new RegExp(escapeRegExp(term), 'gi'),
      suggestion: `命中自定义敏感词「${term}」，暗标评审严禁出现该标识`,
      replacement: '本工程相关单位',
    }))

    const allRules = [...customRules, ...BUILTIN_RULES]

    // 3. 逐章节扫描正文
    for (const ch of input.chapters) {
      const plain = stripHtmlToPlain(ch.contentHtml ?? '')
      if (!plain.trim())
        continue
      const chapterLabel = `${ch.numbering ? `${ch.numbering} ` : ''}${ch.title}`

      for (const rule of allRules) {
        const re = new RegExp(rule.regex.source, rule.regex.flags)
        let match: RegExpExecArray | null
        let hitsInChapter = 0
        while ((match = re.exec(plain)) !== null && hitsInChapter < 8) {
          hitsInChapter += 1
          const fullMatched = match[0]
          // 避免“本工程承包单位”自身或极短异常命中
          if (!fullMatched.trim())
            continue

          const isPersonRule = rule.category === 'person_name'
          const targetText = isPersonRule && match[1] ? match[1] : fullMatched
          const replacement = isPersonRule
            ? '（暗标隐去）'
            : rule.replacement

          issues.push({
            id: `issue-${seq++}`,
            severity: rule.severity,
            category: rule.category,
            categoryLabel: rule.categoryLabel,
            chapterId: ch.id,
            chapterTitle: chapterLabel,
            matchedText: targetText,
            excerpt: buildExcerpt(plain, match.index, fullMatched.length),
            suggestion: rule.suggestion,
            suggestedReplacement: replacement,
            canAutoFix: replacement !== null,
          })
        }
      }
    }

    // 去重（同章节同命中文本保留首条高危）
    const dedup = new Map<string, DarkBidAuditIssue>()
    for (const item of issues) {
      const key = `${item.chapterId ?? 'global'}::${item.matchedText}`
      if (!dedup.has(key))
        dedup.set(key, item)
    }

    const severityOrder: Record<DarkBidRiskSeverity, number> = { high: 0, medium: 1, low: 2 }
    const finalIssues = [...dedup.values()].sort(
      (a, b) => severityOrder[a.severity] - severityOrder[b.severity],
    )

    const high = finalIssues.filter(i => i.severity === 'high').length
    const medium = finalIssues.filter(i => i.severity === 'medium').length
    const low = finalIssues.filter(i => i.severity === 'low').length
    const autoFixable = finalIssues.filter(i => i.canAutoFix).length

    const penalty = high * 18 + medium * 8 + low * 3
    const score = Math.max(0, Math.min(100, 100 - penalty))
    const riskLevel = high > 0 ? 'danger' : medium > 0 ? 'warning' : 'safe'

    return {
      score,
      riskLevel,
      summary: {
        total: finalIssues.length,
        high,
        medium,
        low,
        autoFixable,
      },
      issues: finalIssues,
    }
  }
}
