import { describe, expect, it } from '@jest/globals'
import type { ConfigService } from '@nestjs/config'
import ExcelJS from 'exceljs'

import { DocumentParserService } from './document-parser.service'
import { GotenbergClient } from './gotenberg.client'
import { WordRenderService } from './word-render.service'

function createMockConfig(): ConfigService {
  const map: Record<string, unknown> = {
    'ai.docParserBaseUrl': '',
    'ai.docParserApiKey': '',
    'gotenberg.url': 'http://localhost:3001',
  }
  return { get: <T>(key: string) => map[key] as T } as unknown as ConfigService
}

describe('WordRenderService + DocumentParserService + GotenbergClient', () => {
  it('WordRenderService 生成暗标 .docx 后可被 DocumentParserService 无损解析并完成层级切片', async () => {
    const config = createMockConfig()
    const renderer = new WordRenderService()
    const parser = new DocumentParserService(config)

    const docxBuffer = await renderer.renderDocx({
      title: '2026年 高标准农田 施工组织设计',
      subtitle: '暗标模式下应自动隐藏此副标题',
      style: {
        darkBidMode: true,
        stripSpaces: true,
        includeToc: true,
        includePageNumber: true,
        headerText: '某企业标识页眉（暗标应省略）',
      },
      sections: [
        {
          level: 1,
          title: '第一章 工程概况',
          paragraphs: ['本项目为高标准农田建设示范工程，总工期 180 日历天。'],
          tables: [
            {
              headers: ['序号', '设备名称', '数量'],
              rows: [
                ['1', '挖掘机', '4台'],
                ['2', '推土机', '2台'],
              ],
            },
          ],
        },
        {
          level: 2,
          title: '1.1 渠道防渗施工工艺',
          paragraphs: ['采用现浇混凝土衬砌工艺，严格控制水灰比与养护周期。'],
        },
      ],
    })

    expect(docxBuffer.byteLength).toBeGreaterThan(2000)

    const parsed = await parser.parse({ filename: 'output.docx', buffer: docxBuffer })
    // 暗标去空格生效
    expect(parsed.plainText).toContain('2026年高标准农田施工组织设计')
    // 暗标副标题被隐藏
    expect(parsed.plainText).not.toContain('暗标模式下应自动隐藏此副标题')
    // 表格结构提取完整
    expect(parsed.tables.length).toBe(1)
    expect(parsed.tables[0].rows[0]).toEqual(['序号', '设备名称', '数量'])
    expect(parsed.tables[0].rows[1]).toEqual(['1', '挖掘机', '4台'])

    // 标题层级语义切片
    const chunks = parser.chunkMarkdownText(parsed.markdown, { maxChunkChars: 200, overlapChars: 30 })
    expect(chunks.length).toBeGreaterThanOrEqual(2)
    expect(chunks.some(c => c.content.includes('现浇混凝土衬砌工艺'))).toBe(true)
  })

  it('DocumentParserService 可解析多 Sheet 的 .xlsx 工程量清单', async () => {
    const parser = new DocumentParserService(createMockConfig())
    const wb = new ExcelJS.Workbook()
    const sheet = wb.addWorksheet('分部分项清单')
    sheet.addRow(['编码', '项目名称', '单位', '工程量'])
    sheet.addRow(['010101', '土方开挖', 'm3', 12000])
    const buf = Buffer.from(await wb.xlsx.writeBuffer())

    const parsed = await parser.parse({ filename: 'boq.xlsx', buffer: buf })
    expect(parsed.tables.length).toBe(1)
    expect(parsed.tables[0].title).toBe('分部分项清单')
    expect(parsed.markdown).toContain('土方开挖')
    expect(parsed.markdown).toContain('12000')
  })

  it('GotenbergClient.countPdfPages 可准确统计 PDF 页数', () => {
    const client = new GotenbergClient(createMockConfig())
    const fakePdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Pages /Count 3 >>\n2 0 obj << /Type /Page >>\n3 0 obj << /Type /Page >>\n4 0 obj << /Type /Page >>\n%%EOF', 'latin1')
    expect(client.countPdfPages(fakePdf)).toBe(3)
  })
})
