/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 无状态 Gotenberg 文档转换客户端（ADR-102）：支持 DOCX/DOC → PDF 转换、HTML/SVG → PDF 渲染与精准页数回算
 */

import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { businessError } from '../../../common/exceptions/business-error'

@Injectable()
export class GotenbergClient {
  private readonly logger = new Logger(GotenbergClient.name)
  private readonly baseUrl: string

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = (this.configService.get<string>('gotenberg.url') ?? 'http://localhost:3001').replace(/\/$/, '')
  }

  /** 将 Word（.doc / .docx / .xlsx）经 LibreOffice 转为标准 PDF（供前端 PDF.js 原文预览与暗标精确算页） */
  async convertOfficeToPdf(buffer: Buffer, filename = 'document.docx'): Promise<Buffer> {
    const form = new FormData()
    const blob = new Blob([new Uint8Array(buffer)], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    })
    form.append('files', blob, filename)

    const resp = await fetch(`${this.baseUrl}/forms/libreoffice/convert`, {
      method: 'POST',
      body: form,
    })
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      this.logger.error(`Gotenberg Office→PDF 转换失败（HTTP ${resp.status}）：${errText.slice(0, 300)}`)
      throw businessError(`文档转 PDF 服务异常（HTTP ${resp.status}）`)
    }
    const arrayBuf = await resp.arrayBuffer()
    return Buffer.from(arrayBuf)
  }

  /** 将 HTML/SVG 工程图表（横道图 / 双代号网络图 / 场布图）经 Chromium 渲染为 PDF */
  async convertHtmlToPdf(html: string): Promise<Buffer> {
    const form = new FormData()
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    form.append('files', blob, 'index.html')

    const resp = await fetch(`${this.baseUrl}/forms/chromium/convert/html`, {
      method: 'POST',
      body: form,
    })
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      this.logger.error(`Gotenberg HTML→PDF 渲染失败（HTTP ${resp.status}）：${errText.slice(0, 300)}`)
      throw businessError(`HTML 转 PDF 渲染异常（HTTP ${resp.status}）`)
    }
    const arrayBuf = await resp.arrayBuffer()
    return Buffer.from(arrayBuf)
  }

  /** 解析 PDF 字节流统计精确页数（匹配标准 PDF Page 对象计数，无额外 C++ 原生依赖） */
  countPdfPages(pdfBuffer: Buffer): number {
    const content = pdfBuffer.toString('latin1')
    const matches = content.match(/\/Type\s*\/Page\b/g)
    return matches ? matches.length : 0
  }

  /** 探测 Gotenberg 容器存活状态 */
  async isHealthy(): Promise<boolean> {
    try {
      const resp = await fetch(`${this.baseUrl}/health`)
      return resp.ok
    }
    catch {
      return false
    }
  }
}
