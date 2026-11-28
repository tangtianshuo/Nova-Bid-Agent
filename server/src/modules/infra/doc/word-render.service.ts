/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 纯 TS 暗标 Word（.docx）专业排版渲染引擎（ADR-102）：支持暗标四边距、无页眉页脚、去空格、1~6 级标题、目录域、规范表格与 Gotenberg 精确算页
 */

import { Injectable, Optional } from '@nestjs/common'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'

import { GotenbergClient } from './gotenberg.client'

export interface BidWordStyleOptions {
  /** 是否暗标模式（强制去除企业标识页眉、关闭装饰色彩） */
  darkBidMode?: boolean
  /** 清除全文多余空格（常见暗标合规要求） */
  stripSpaces?: boolean
  /** 是否生成目录域 */
  includeToc?: boolean
  /** 是否开启页脚页码 */
  includePageNumber?: boolean
  /** 是否开启页眉（暗标模式下自动忽略） */
  headerText?: string
  /** 正文字体名称（默认宋体） */
  bodyFont?: string
  /** 正文字号（磅，默认 12pt 即小四） */
  bodyFontSizePt?: number
  /** 四边距（毫米，默认上下 25.4mm，左右 31.8mm） */
  marginMm?: { top?: number, bottom?: number, left?: number, right?: number }
}

export interface BidWordSectionImageInput {
  buffer: Buffer
  caption?: string
  width?: number
  height?: number
}

export interface BidWordSectionInput {
  level: 1 | 2 | 3 | 4 | 5 | 6
  title: string
  paragraphs?: string[]
  tables?: { headers: string[], rows: string[][] }[]
  images?: BidWordSectionImageInput[]
}

export interface BidWordDocumentInput {
  title: string
  subtitle?: string
  sections: BidWordSectionInput[]
  style?: BidWordStyleOptions
}

const HEADING_MAP = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
  5: HeadingLevel.HEADING_5,
  6: HeadingLevel.HEADING_6,
} as const

/** 毫米转 OOXML twips（1mm ≈ 56.6929 twips） */
function mmToTwips(mm: number): number {
  return Math.round(mm * 56.6929)
}

@Injectable()
export class WordRenderService {
  constructor(
    @Optional()
    private readonly gotenbergClient?: GotenbergClient,
  ) {}

  /** 将 Tiptap ProseMirror JSON AST 编译为标准 Word 章节段落与表格（M8 整份暗标导出引擎） */
  tiptapJsonToWordSection(params: {
    level: 1 | 2 | 3 | 4 | 5 | 6
    title: string
    contentJson?: Record<string, unknown> | null
    fallbackHtml?: string | null
  }): BidWordSectionInput {
    const paragraphs: string[] = []
    const tables: { headers: string[], rows: string[][] }[] = []

    const extractText = (node: Record<string, unknown>): string => {
      if (typeof node.text === 'string')
        return node.text
      const children = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : []
      return children.map(extractText).join('')
    }

    const docNodes = Array.isArray(params.contentJson?.content)
      ? (params.contentJson.content as Record<string, unknown>[])
      : []

    for (const node of docNodes) {
      const nodeType = typeof node.type === 'string' ? node.type : ''
      if (nodeType === 'paragraph' || nodeType === 'heading') {
        const text = extractText(node).trim()
        if (text)
          paragraphs.push(text)
      }
      else if (nodeType === 'bulletList' || nodeType === 'orderedList') {
        const items = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : []
        items.forEach((li, idx) => {
          const text = extractText(li).trim()
          if (text)
            paragraphs.push(nodeType === 'orderedList' ? `${idx + 1}. ${text}` : `• ${text}`)
        })
      }
      else if (nodeType === 'table') {
        const rows = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : []
        const matrix = rows.map((tr) => {
          const cells = Array.isArray(tr.content) ? (tr.content as Record<string, unknown>[]) : []
          return cells.map(cell => extractText(cell).trim())
        }).filter(r => r.length > 0)
        if (matrix.length > 0) {
          tables.push({
            headers: matrix[0],
            rows: matrix.slice(1),
          })
        }
      }
    }

    if (paragraphs.length === 0 && tables.length === 0 && params.fallbackHtml) {
      const fallback = params.fallbackHtml
        .replace(/<\/(p|h[1-6]|li|tr)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)
      paragraphs.push(...fallback)
    }

    return {
      level: params.level,
      title: params.title,
      paragraphs,
      tables,
    }
  }

  /** 将结构化标书内容编译为标准 OOXML .docx 字节流 */
  async renderDocx(input: BidWordDocumentInput): Promise<Buffer> {
    const style = input.style ?? {}
    const darkBid = style.darkBidMode ?? false
    const stripSpaces = style.stripSpaces ?? false
    const bodyFont = style.bodyFont ?? 'SimSun'
    const bodySizeHalfPt = (style.bodyFontSizePt ?? 12) * 2
    const margins = {
      top: mmToTwips(style.marginMm?.top ?? 25.4),
      bottom: mmToTwips(style.marginMm?.bottom ?? 25.4),
      left: mmToTwips(style.marginMm?.left ?? 31.8),
      right: mmToTwips(style.marginMm?.right ?? 31.8),
    }

    const clean = (text: string): string => {
      if (!stripSpaces)
        return text
      return text.replace(/[\u0020\u3000]+/g, '')
    }

    const children: (Paragraph | Table | TableOfContents)[] = []

    // 封面标题区
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 2400, after: 400 },
        children: [
          new TextRun({
            text: clean(input.title),
            bold: true,
            size: 44, // 22pt
            font: bodyFont,
          }),
        ],
      }),
    )

    if (input.subtitle && !darkBid) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 1200 },
          children: [
            new TextRun({
              text: clean(input.subtitle),
              size: 28,
              font: bodyFont,
            }),
          ],
        }),
      )
    }

    // 目录域（由 LibreOffice/Word 打开或转 PDF 时自动刷新真实页码）
    if (style.includeToc !== false) {
      children.push(
        new Paragraph({
          pageBreakBefore: true,
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: '目 录', bold: true, font: bodyFont })],
        }),
        new TableOfContents('目录', {
          hyperlink: true,
          headingStyleRange: '1-3',
        }),
      )
    }

    // 正文章节与工程表格
    input.sections.forEach((sec, idx) => {
      children.push(
        new Paragraph({
          pageBreakBefore: idx === 0,
          heading: HEADING_MAP[sec.level],
          spacing: { before: 240, after: 120 },
          children: [
            new TextRun({
              text: clean(sec.title),
              bold: true,
              font: bodyFont,
            }),
          ],
        }),
      )

      for (const p of sec.paragraphs ?? []) {
        children.push(
          new Paragraph({
            spacing: { line: 360, after: 120 },
            indent: { firstLine: 480 },
            children: [
              new TextRun({
                text: clean(p),
                size: bodySizeHalfPt,
                font: bodyFont,
              }),
            ],
          }),
        )
      }

      for (const tbl of sec.tables ?? []) {
        const tableRows: TableRow[] = [
          new TableRow({
            tableHeader: true,
            children: tbl.headers.map(h => new TableCell({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: clean(h), bold: true, size: bodySizeHalfPt, font: bodyFont })],
                }),
              ],
            })),
          }),
          ...tbl.rows.map(r => new TableRow({
            children: tbl.headers.map((_, colIdx) => new TableCell({
              children: [
                new Paragraph({
                  children: [new TextRun({ text: clean(r[colIdx] ?? ''), size: bodySizeHalfPt, font: bodyFont })],
                }),
              ],
            })),
          })),
        ]

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
              left: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
              right: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
              insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
              insideVertical: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
            },
            rows: tableRows,
          }),
        )
      }

      for (const img of sec.images ?? []) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 160, after: 80 },
            children: [
              new ImageRun({
                type: 'png',
                data: img.buffer,
                transformation: {
                  width: img.width ?? 480,
                  height: img.height ?? 270,
                },
              }),
            ],
          }),
        )
        if (img.caption) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 160 },
              children: [
                new TextRun({
                  text: clean(img.caption),
                  size: Math.max(18, bodySizeHalfPt - 4),
                  font: bodyFont,
                }),
              ],
            }),
          )
        }
      }
    })

    const headers = !darkBid && style.headerText
      ? {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ text: clean(style.headerText), size: 18, font: bodyFont })],
              }),
            ],
          }),
        }
      : undefined

    const footers = style.includePageNumber !== false
      ? {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: '第 ', size: 18, font: bodyFont }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 18, font: bodyFont }),
                  new TextRun({ text: ' 页', size: 18, font: bodyFont }),
                ],
              }),
            ],
          }),
        }
      : undefined

    const doc = new Document({
      features: { updateFields: true },
      sections: [
        {
          properties: { page: { margin: margins } },
          headers,
          footers,
          children,
        },
      ],
    })

    return Packer.toBuffer(doc)
  }

  /** 渲染 .docx 并经 Gotenberg 转为 PDF 回算精确物理页数（暗标卡页数刚需） */
  async renderDocxAndPdf(
    input: BidWordDocumentInput,
  ): Promise<{ docxBuffer: Buffer, pdfBuffer: Buffer | null, pageCount: number | null }> {
    const docxBuffer = await this.renderDocx(input)
    if (!this.gotenbergClient) {
      return { docxBuffer, pdfBuffer: null, pageCount: null }
    }
    const pdfBuffer = await this.gotenbergClient.convertOfficeToPdf(docxBuffer, `${input.title}.docx`)
    const pageCount = this.gotenbergClient.countPdfPages(pdfBuffer)
    return { docxBuffer, pdfBuffer, pageCount }
  }
}
