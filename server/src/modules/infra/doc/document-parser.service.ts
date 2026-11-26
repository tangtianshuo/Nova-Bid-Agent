/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多格式文档解析与语义切片服务（ADR-102）：纯 TS 解析 DOCX（含抽图）/XLSX 清单/TXT/MD，复杂 PDF/扫描件路由至云端文档解析 API
 */

import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import * as path from 'node:path'

import { businessError } from '../../../common/exceptions/business-error'
import type { UpsertChunkInput } from '../vector/tenant-vector.service'

export interface ExtractedDocImage {
  filename: string
  mimeType: string
  buffer: Buffer
}

export interface ParsedDocumentResult {
  markdown: string
  plainText: string
  tables: { title: string, rows: string[][] }[]
  images: ExtractedDocImage[]
  pageCount?: number
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
}

@Injectable()
export class DocumentParserService {
  private readonly logger = new Logger(DocumentParserService.name)
  private readonly cloudParserUrl: string
  private readonly cloudParserApiKey: string

  constructor(private readonly configService: ConfigService) {
    this.cloudParserUrl = (this.configService.get<string>('ai.docParserBaseUrl') ?? '').replace(/\/$/, '')
    this.cloudParserApiKey = this.configService.get<string>('ai.docParserApiKey') ?? ''
  }

  /**
   * 统一解析入口：按扩展名分派纯 TS 进程内解析或云端复杂文档解析 API
   */
  async parse(params: { filename: string, buffer: Buffer, mimeType?: string }): Promise<ParsedDocumentResult> {
    const ext = path.extname(params.filename).toLowerCase()
    if (ext === '.txt' || ext === '.md' || ext === '.csv') {
      const text = params.buffer.toString('utf8')
      return { markdown: text, plainText: text, tables: [], images: [] }
    }
    if (ext === '.docx') {
      return this.parseDocx(params.buffer)
    }
    if (ext === '.xlsx') {
      return this.parseXlsx(params.buffer)
    }
    if (ext === '.pdf' || ext === '.doc' || ext === '.zf' || ext === '.cf') {
      return this.parseViaCloudApi(params)
    }
    throw businessError(`暂不支持直接解析该文档格式：${ext || '未知格式'}`)
  }

  /**
   * 解析 .docx（基于 JSZip 读取 word/document.xml 段落、标题、表格及 word/media/* 内嵌图片，支撑「文档抽图」）
   */
  async parseDocx(buffer: Buffer): Promise<ParsedDocumentResult> {
    const zip = await JSZip.loadAsync(buffer)
    const docXmlFile = zip.file('word/document.xml')
    if (!docXmlFile) {
      throw businessError('无效的 DOCX 文档：缺少 word/document.xml')
    }
    const xml = await docXmlFile.async('string')

    const lines: string[] = []
    const tables: { title: string, rows: string[][] }[] = []

    // 提取表格结构
    const tableMatches = xml.match(/<w:tbl[\s\S]*?<\/w:tbl>/g) ?? []
    tableMatches.forEach((tblXml, idx) => {
      const rows: string[][] = []
      const rowMatches = tblXml.match(/<w:tr[\s\S]*?<\/w:tr>/g) ?? []
      for (const rowXml of rowMatches) {
        const cells: string[] = []
        const cellMatches = rowXml.match(/<w:tc[\s\S]*?<\/w:tc>/g) ?? []
        for (const cellXml of cellMatches) {
          cells.push(this.extractWordText(cellXml))
        }
        if (cells.length > 0)
          rows.push(cells)
      }
      if (rows.length > 0) {
        tables.push({ title: `表格 ${idx + 1}`, rows })
      }
    })

    // 按段落顺序提取正文与标题层级
    const paraMatches = xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) ?? []
    for (const pXml of paraMatches) {
      const text = this.extractWordText(pXml)
      if (!text)
        continue
      const headingMatch = /w:pStyle\s+w:val="(?:Heading|标题|heading)\s*([1-6])"/i.exec(pXml)
      if (headingMatch) {
        const level = Number(headingMatch[1])
        lines.push(`${'#'.repeat(level)} ${text}`)
      }
      else {
        lines.push(text)
      }
    }

    // 抽取内嵌图片（word/media/*）
    const images: ExtractedDocImage[] = []
    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (entry.dir || !entryName.startsWith('word/media/'))
        continue
      const ext = path.extname(entryName).toLowerCase()
      const mimeType = MIME_BY_EXT[ext]
      if (!mimeType)
        continue
      const imgBuf = await entry.async('nodebuffer')
      images.push({
        filename: path.basename(entryName),
        mimeType,
        buffer: imgBuf,
      })
    }

    const markdown = lines.join('\n\n')
    return {
      markdown,
      plainText: lines.map(l => l.replace(/^#+\s+/, '')).join('\n'),
      tables,
      images,
    }
  }

  /**
   * 解析 .xlsx 工程量清单/产品参数表（保留多 Sheet 结构与 Markdown 表格表示）
   */
  async parseXlsx(buffer: Buffer): Promise<ParsedDocumentResult> {
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(buffer)

    const mdSections: string[] = []
    const tables: { title: string, rows: string[][] }[] = []

    workbook.eachSheet((sheet) => {
      const rows: string[][] = []
      sheet.eachRow((row) => {
        const values = (row.values as unknown[]).slice(1).map((cell) => {
          if (cell === null || cell === undefined)
            return ''
          if (typeof cell === 'object' && 'result' in cell) {
            const res = (cell as { result?: unknown }).result
            return typeof res === 'string' || typeof res === 'number' || typeof res === 'boolean'
              ? String(res).trim()
              : ''
          }
          if (typeof cell === 'object' && 'text' in cell) {
            const txt = (cell as { text?: unknown }).text
            return typeof txt === 'string' ? txt.trim() : ''
          }
          return typeof cell === 'string' || typeof cell === 'number' || typeof cell === 'boolean'
            ? String(cell).trim()
            : ''
        })
        if (values.some(v => v !== ''))
          rows.push(values)
      })
      if (rows.length > 0) {
        tables.push({ title: sheet.name, rows })
        const header = rows[0]
        const mdRows = [
          `## ${sheet.name}`,
          `| ${header.join(' | ')} |`,
          `| ${header.map(() => '---').join(' | ')} |`,
          ...rows.slice(1).map(r => `| ${header.map((_, i) => r[i] ?? '').join(' | ')} |`),
        ]
        mdSections.push(mdRows.join('\n'))
      }
    })

    const markdown = mdSections.join('\n\n')
    return {
      markdown,
      plainText: markdown,
      tables,
      images: [],
    }
  }

  /**
   * 标题层级感知的语义文本切片器：输出直接匹配 TenantVectorService.upsertDocumentChunks 的 UpsertChunkInput[]
   */
  chunkMarkdownText(
    markdown: string,
    options?: { maxChunkChars?: number, overlapChars?: number },
  ): UpsertChunkInput[] {
    const maxChars = options?.maxChunkChars ?? 800
    const overlap = Math.min(options?.overlapChars ?? 100, Math.floor(maxChars / 3))
    const blocks = markdown.split(/\n{2,}/).map(b => b.trim()).filter(Boolean)

    const headingStack: { level: number, title: string }[] = []
    const chunks: UpsertChunkInput[] = []
    let buffer = ''
    let currentHeadingPath: string | null = null

    const flush = () => {
      const content = buffer.trim()
      if (!content)
        return
      chunks.push({
        chunkIndex: chunks.length,
        headingPath: currentHeadingPath,
        content,
        tokenCount: Math.ceil(content.length / 2),
      })
      buffer = overlap > 0 && content.length > overlap
        ? content.slice(-overlap)
        : ''
    }

    for (const block of blocks) {
      const hMatch = /^(#{1,6})\s+(.+)$/.exec(block)
      if (hMatch) {
        flush()
        buffer = ''
        const level = hMatch[1].length
        const title = hMatch[2].trim()
        while (headingStack.length > 0 && headingStack[headingStack.length - 1].level >= level) {
          headingStack.pop()
        }
        headingStack.push({ level, title })
        currentHeadingPath = headingStack.map(h => h.title).join(' / ')
        buffer = block
        continue
      }

      if (buffer.length + block.length + 2 > maxChars && buffer.trim().length > 0) {
        flush()
      }
      buffer = buffer ? `${buffer}\n\n${block}` : block
    }
    flush()

    return chunks
  }

  /** 复杂 PDF / 扫描件 / 老式 DOC 委托公有云文档解析 API（或 Docling Serve 无状态容器） */
  private async parseViaCloudApi(params: {
    filename: string
    buffer: Buffer
    mimeType?: string
  }): Promise<ParsedDocumentResult> {
    if (!this.cloudParserUrl) {
      throw businessError('解析 PDF/扫描件需配置 AI_DOC_PARSER_BASE_URL（公有云文档解析 API 或 Docling Serve 地址）')
    }
    const form = new FormData()
    const blob = new Blob([new Uint8Array(params.buffer)], {
      type: params.mimeType ?? 'application/octet-stream',
    })
    form.append('file', blob, params.filename)

    const headers: Record<string, string> = {}
    if (this.cloudParserApiKey)
      headers.Authorization = `Bearer ${this.cloudParserApiKey}`

    const resp = await fetch(`${this.cloudParserUrl}/parse`, {
      method: 'POST',
      headers,
      body: form,
    })
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      this.logger.error(`云端文档解析失败（HTTP ${resp.status}）：${errText.slice(0, 300)}`)
      throw businessError(`云端文档解析失败（HTTP ${resp.status}）`)
    }
    const json = await resp.json() as {
      markdown?: string
      text?: string
      pageCount?: number
    }
    const md = json.markdown ?? json.text ?? ''
    return {
      markdown: md,
      plainText: json.text ?? md,
      tables: [],
      images: [],
      pageCount: json.pageCount,
    }
  }

  private extractWordText(xmlSnippet: string): string {
    const texts: string[] = []
    const regex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g
    let match = regex.exec(xmlSnippet)
    while (match !== null) {
      texts.push(this.decodeXmlEntities(match[1]))
      match = regex.exec(xmlSnippet)
    }
    return texts.join('').trim()
  }

  private decodeXmlEntities(text: string): string {
    return text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, '\'')
  }
}
