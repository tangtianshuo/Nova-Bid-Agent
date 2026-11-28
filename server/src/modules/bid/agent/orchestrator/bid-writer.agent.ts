/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书正文写作 Agent 编排器：强制租户隔离 RAG 混合检索 → 两阶段（编写思路 → 流式写正文）→ 输出 HTML 与 Tiptap JSON AST
 */
import { Injectable, Optional } from '@nestjs/common'

import { TenantVectorService, type VectorSearchHit } from '../../../infra/vector/tenant-vector.service'
import type {
  BidProjectType,
  BidRagCitation,
  BidScoringCriterion,
  BidStyleConfig,
} from '../../bid.constants'
import { countBidWords } from '../prompts/bid-prompt-fragments'
import type { BidSkillContext } from '../skills/bid-skill.interface'
import { ChapterIdeaSkill } from '../skills/chapter-idea.skill'
import { ChapterWriteSkill } from '../skills/chapter-write.skill'

export interface WriteChapterAgentInput {
  projectTitle: string
  projectType: BidProjectType
  chapterTitle: string
  chapterNumbering: string
  targetWords: number
  totalPages: number
  styleConfig: BidStyleConfig
  tenderRequirements?: string | null
  boqSummary?: string | null
  scoringCriteria: BidScoringCriterion[]
  linkedKbDocIds: string[]
  linkedKbProductIds: string[]
  existingWritingIdea?: string | null
  customInstruction?: string
}

export interface WriteChapterAgentOutput {
  writingIdea: string
  contentMarkdown: string
  contentHtml: string
  contentJson: Record<string, unknown>
  wordCount: number
  ragCitations: BidRagCitation[]
  promptSnapshot: Record<string, unknown>
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 将行内 **加粗** 语法渲染为 HTML <strong> */
function renderInlineHtml(text: string): string {
  const escaped = escapeHtml(text)
  return escaped.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
}

/** 将行内 **加粗** 语法拆分为 ProseMirror text/bold 节点数组 */
function parseInlinePmNodes(text: string): Record<string, unknown>[] {
  if (!text)
    return []
  const nodes: Record<string, unknown>[] = []
  const regex = /\*\*([^*\n]+)\*\*/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex)
      nodes.push({ type: 'text', text: text.slice(lastIndex, match.index) })
    if (match[1])
      nodes.push({ type: 'text', text: match[1], marks: [{ type: 'bold' }] })
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < text.length)
    nodes.push({ type: 'text', text: text.slice(lastIndex) })
  return nodes.length > 0 ? nodes : [{ type: 'text', text }]
}

/** 将 AI 生成的 Markdown 转为 Tiptap 兼容 HTML 与 ProseMirror JSON AST */
export function markdownToHtmlAndTiptapJson(markdown: string): {
  html: string
  json: Record<string, unknown>
} {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const htmlParts: string[] = []
  const pmContent: Record<string, unknown>[] = []

  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    if (!line) {
      i++
      continue
    }

    // 标题
    const hMatch = /^(#{1,6})\s+(.+)$/.exec(line)
    if (hMatch) {
      const level = Math.min(6, hMatch[1].length)
      const text = hMatch[2].trim()
      htmlParts.push(`<h${level}>${escapeHtml(text)}</h${level}>`)
      pmContent.push({
        type: 'heading',
        attrs: { level },
        content: [{ type: 'text', text }],
      })
      i++
      continue
    }

    // Markdown 表格块
    if (line.startsWith('|') && line.endsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const tableLines: string[] = [line]
      i += 2 // 跳过表头分隔线
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim())
        i++
      }
      const parsedRows = tableLines.map(row =>
        row.slice(1, -1).split('|').map(cell => cell.trim()),
      )
      const headerRow = parsedRows[0] ?? []
      const bodyRows = parsedRows.slice(1)

      const thHtml = headerRow.map(c => `<th><p>${escapeHtml(c)}</p></th>`).join('')
      const trHtml = bodyRows
        .map(r => `<tr>${headerRow.map((_, idx) => `<td><p>${escapeHtml(r[idx] ?? '')}</p></td>`).join('')}</tr>`)
        .join('')
      htmlParts.push(`<table><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table>`)

      pmContent.push({
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: headerRow.map(c => ({
              type: 'tableHeader',
              content: [{ type: 'paragraph', content: c ? [{ type: 'text', text: c }] : [] }],
            })),
          },
          ...bodyRows.map(r => ({
            type: 'tableRow',
            content: headerRow.map((_, idx) => {
              const val = r[idx] ?? ''
              return {
                type: 'tableCell',
                content: [{ type: 'paragraph', content: val ? [{ type: 'text', text: val }] : [] }],
              }
            }),
          })),
        ],
      })
      continue
    }

    // 无序列表块
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, '').trim())
        i++
      }
      htmlParts.push(`<ul>${items.map(item => `<li><p>${renderInlineHtml(item)}</p></li>`).join('')}</ul>`)
      pmContent.push({
        type: 'bulletList',
        content: items.map(item => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInlinePmNodes(item) }],
        })),
      })
      continue
    }

    // 普通段落
    htmlParts.push(`<p>${renderInlineHtml(line)}</p>`)
    pmContent.push({
      type: 'paragraph',
      content: parseInlinePmNodes(line),
    })
    i++
  }

  return {
    html: htmlParts.join('\n'),
    json: {
      type: 'doc',
      content: pmContent.length > 0 ? pmContent : [{ type: 'paragraph', content: [] }],
    },
  }
}

@Injectable()
export class BidWriterAgent {
  constructor(
    private readonly chapterIdeaSkill: ChapterIdeaSkill,
    private readonly chapterWriteSkill: ChapterWriteSkill,
    @Optional()
    private readonly vectorService?: TenantVectorService,
  ) {}

  async writeChapter(
    ctx: BidSkillContext,
    input: WriteChapterAgentInput,
  ): Promise<WriteChapterAgentOutput> {
    const ragHits = await this.retrieveTenantKnowledge(ctx.tenantId, input)
    const ragCitations: BidRagCitation[] = ragHits.map(hit => ({
      chunkId: hit.chunkId,
      documentId: hit.documentId,
      kbType: hit.kbType,
      title: typeof hit.metadata?.title === 'string'
        ? hit.metadata.title
        : (hit.headingPath ?? '企业知识库素材'),
      headingPath: hit.headingPath,
      score: Number(hit.score.toFixed(4)),
      excerpt: hit.content.slice(0, 200),
    }))

    const ragDocSnippets = ragHits
      .filter(h => h.kbType !== 'product')
      .map(h => `[${h.headingPath ?? '企业方案'}] ${h.content}`)
    const ragProductSnippets = ragHits
      .filter(h => h.kbType === 'product')
      .map(h => `[产品参数] ${h.content}`)

    const writingIdea = input.existingWritingIdea?.trim()
      ? input.existingWritingIdea.trim()
      : await this.chapterIdeaSkill.execute(ctx, {
          projectTitle: input.projectTitle,
          projectType: input.projectType,
          chapterTitle: input.chapterTitle,
          chapterNumbering: input.chapterNumbering,
          tenderRequirements: input.tenderRequirements,
          scoringCriteria: input.scoringCriteria,
          ragSummary: ragDocSnippets.slice(0, 2).join('\n'),
        })

    const writeRes = await this.chapterWriteSkill.execute(ctx, {
      projectTitle: input.projectTitle,
      projectType: input.projectType,
      chapterTitle: input.chapterTitle,
      chapterNumbering: input.chapterNumbering,
      targetWords: input.targetWords,
      totalPages: input.totalPages,
      styleConfig: input.styleConfig,
      writingIdea,
      tenderRequirements: input.tenderRequirements,
      boqSummary: input.boqSummary,
      ragDocSnippets,
      ragProductSnippets,
      customInstruction: input.customInstruction,
    })

    const { html, json } = markdownToHtmlAndTiptapJson(writeRes.contentMarkdown)
    const wordCount = countBidWords(writeRes.contentMarkdown)

    return {
      writingIdea,
      contentMarkdown: writeRes.contentMarkdown,
      contentHtml: html,
      contentJson: json,
      wordCount,
      ragCitations,
      promptSnapshot: {
        ...writeRes.promptSnapshot,
        writingIdea,
      },
    }
  }

  private async retrieveTenantKnowledge(
    tenantId: string,
    input: WriteChapterAgentInput,
  ): Promise<VectorSearchHit[]> {
    if (!this.vectorService)
      return []
    const query = [
      input.chapterTitle,
      ...input.scoringCriteria.slice(0, 3).map(c => c.item),
    ].join(' ').trim()
    if (!query)
      return []

    const preferredIds = [...input.linkedKbDocIds, ...input.linkedKbProductIds]
    try {
      const hits = await this.vectorService.hybridSearch(tenantId, {
        query,
        topK: 5,
        kbTypes: ['tech_doc', 'product'],
        ...(preferredIds.length > 0 ? { documentIds: preferredIds } : {}),
      })
      if (hits.length > 0 || preferredIds.length === 0)
        return hits
      // 已选素材未命中时兜底检索租户全库
      return await this.vectorService.hybridSearch(tenantId, {
        query,
        topK: 4,
        kbTypes: ['tech_doc', 'product'],
      })
    }
    catch {
      return []
    }
  }
}
