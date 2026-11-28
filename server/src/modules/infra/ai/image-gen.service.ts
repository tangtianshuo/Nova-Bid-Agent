/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: 通用 OpenAI / New-API 兼容 AI 文生图服务：默认复用租户主网关 baseUrl/apiKey（支持独立覆盖），内置零依赖工程蓝图风 PNG Mock 与横道图 PNG 渲染器
 */
import { Injectable, Logger, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { deflateSync } from 'node:zlib'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import { TenantConfigService } from '../../tenant/config/tenant-config.service'

export interface ImageGenerateOptions {
  tenantId?: string
  prompt: string
  size?: string
  /** 是否暗标灰度模式（Mock 或后处理参考） */
  grayscale?: boolean
}

export interface ImageGenerateResult {
  buffer: Buffer
  mimeType: 'image/png'
  revisedPrompt: string
  model: string
  isMock: boolean
}

export interface GanttBarItem {
  workName: string
  workTime: number
  startTime?: string
  endTime?: string
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++)
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let crc = 0xFFFFFFFF
  for (const byte of buf)
    crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8)
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

/** 零依赖纯 TS RGBA -> 标准 PNG 编码器 */
export function encodeRgbaToPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const rowStride = width * 4
  const raw = Buffer.alloc((rowStride + 1) * height)
  for (let y = 0; y < height; y++) {
    const rowStart = y * (rowStride + 1)
    raw[rowStart] = 0 // filter type None
    raw.set(rgba.subarray(y * rowStride, (y + 1) * rowStride), rowStart + 1)
  }

  const idat = deflateSync(raw, { level: 6 })
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ])
}

@Injectable()
export class ImageGenService {
  private readonly logger = new Logger(ImageGenService.name)
  private readonly defaultBaseUrl: string
  private readonly defaultApiKey: string
  private readonly defaultImageModel: string
  private readonly mockEnabled: boolean

  constructor(
    private readonly configService: ConfigService,
    @Optional()
    private readonly tenantConfigService?: TenantConfigService,
  ) {
    this.defaultBaseUrl = (this.configService.get<string>('ai.baseUrl') ?? 'https://api.openai.com/v1').replace(/\/$/, '')
    this.defaultApiKey = this.configService.get<string>('ai.apiKey') ?? ''
    this.defaultImageModel = this.configService.get<string>('ai.imageModel') ?? 'gpt-image-1'
    this.mockEnabled = this.configService.get<boolean>('ai.mockEnabled') ?? false
  }

  /** 调用 New-API / OpenAI 兼容 /v1/images/generations 生成工程配图（无 Key 时支持 Mock 降级） */
  async generateImage(options: ImageGenerateOptions): Promise<ImageGenerateResult> {
    const endpoint = await this.resolveEndpoint(options.tenantId)
    const optSize = options.size?.trim()
    const size = optSize && optSize.length > 0
      ? optSize
      : (endpoint.imageSize.length > 0 ? endpoint.imageSize : '1024x1024')

    if (!endpoint.apiKey) {
      if (this.mockEnabled) {
        return {
          buffer: this.buildEngineeringBlueprintPng(Boolean(options.grayscale)),
          mimeType: 'image/png',
          revisedPrompt: options.prompt,
          model: `${endpoint.model}(mock)`,
          isMock: true,
        }
      }
      throw businessError('未配置 AI 生图网关密钥（请在租户管理页配置 New-API Key），无法生成配图')
    }

    const resp = await fetch(`${endpoint.baseUrl}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${endpoint.apiKey}`,
      },
      body: JSON.stringify({
        model: endpoint.model,
        prompt: options.prompt,
        n: 1,
        size,
        response_format: 'b64_json',
      }),
    })

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      this.logger.error(`AI 生图调用失败（HTTP ${resp.status}）：${errText.slice(0, 300)}`)
      throw businessError(`AI 生图调用失败（HTTP ${resp.status}）`)
    }

    const json = await resp.json() as {
      data?: { b64_json?: string, url?: string, revised_prompt?: string }[]
    }
    const item = json.data?.[0]
    if (!item)
      throw businessError('AI 生图网关未返回有效图片数据')

    let buffer: Buffer
    if (item.b64_json) {
      buffer = Buffer.from(item.b64_json, 'base64')
    }
    else if (item.url) {
      const imgResp = await fetch(item.url)
      if (!imgResp.ok)
        throw businessError(`下载生成图片失败（HTTP ${imgResp.status}）`)
      buffer = Buffer.from(await imgResp.arrayBuffer())
    }
    else {
      throw businessError('AI 生图返回格式不支持（缺少 b64_json 或 url）')
    }

    return {
      buffer,
      mimeType: 'image/png',
      revisedPrompt: item.revised_prompt ?? options.prompt,
      model: endpoint.model,
      isMock: false,
    }
  }

  /** 将工程进度横道图数据渲染为标准 PNG（用于整份 Word 暗标/彩标导出） */
  renderGanttPng(items: GanttBarItem[], grayscale = false): Buffer {
    const width = 760
    const rowHeight = 36
    const headerHeight = 44
    const padding = 24
    const safeItems = items.slice(0, 12)
    const height = Math.max(180, headerHeight + safeItems.length * rowHeight + padding * 2)
    const rgba = new Uint8Array(width * height * 4)

    const fillRect = (x0: number, y0: number, w: number, h: number, r: number, g: number, b: number) => {
      const xEnd = Math.min(width, Math.max(0, Math.round(x0 + w)))
      const yEnd = Math.min(height, Math.max(0, Math.round(y0 + h)))
      const xStart = Math.max(0, Math.round(x0))
      const yStart = Math.max(0, Math.round(y0))
      for (let y = yStart; y < yEnd; y++) {
        for (let x = xStart; x < xEnd; x++) {
          const idx = (y * width + x) * 4
          rgba[idx] = r
          rgba[idx + 1] = g
          rgba[idx + 2] = b
          rgba[idx + 3] = 255
        }
      }
    }

    // 白色背景 + 外框
    fillRect(0, 0, width, height, 255, 255, 255)
    fillRect(padding, padding, width - padding * 2, headerHeight - 8, grayscale ? 235 : 239, grayscale ? 235 : 246, grayscale ? 235 : 255)

    // 网格线
    const chartLeft = padding + 140
    const chartWidth = width - chartLeft - padding - 16
    for (let i = 0; i <= 6; i++) {
      const gx = chartLeft + (chartWidth * i) / 6
      fillRect(gx, padding, 1, height - padding * 2, 224, 228, 235)
    }

    const totalDays = safeItems.reduce((sum, item) => sum + Math.max(1, Number(item.workTime) || 10), 0) || 1
    let cursorDays = 0

    safeItems.forEach((item, idx) => {
      const y = padding + headerHeight + idx * rowHeight
      // 行分隔线
      fillRect(padding, y + rowHeight - 1, width - padding * 2, 1, 236, 239, 244)
      // 左侧工序色块标识
      fillRect(padding + 8, y + 10, 118, 14, 218, 224, 232)

      const days = Math.max(1, Number(item.workTime) || 10)
      const barX = chartLeft + (cursorDays / totalDays) * chartWidth
      const barW = Math.max(18, (days / totalDays) * chartWidth)
      const [br, bg, bb] = grayscale
        ? [95 + (idx % 3) * 28, 95 + (idx % 3) * 28, 95 + (idx % 3) * 28]
        : idx % 2 === 0
          ? [37, 99, 235]
          : [16, 185, 129]
      fillRect(barX, y + 7, barW, 20, br, bg, bb)
      cursorDays += days
    })

    // 外边框
    fillRect(padding, padding, width - padding * 2, 1, 180, 190, 204)
    fillRect(padding, height - padding, width - padding * 2, 1, 180, 190, 204)
    fillRect(padding, padding, 1, height - padding * 2, 180, 190, 204)
    fillRect(width - padding, padding, 1, height - padding * 2, 180, 190, 204)

    return encodeRgbaToPng(width, height, rgba)
  }

  /** 生成工程蓝图风确定性 PNG（用于无 Key 时的本地闭环演示与单测） */
  private buildEngineeringBlueprintPng(grayscale: boolean): Buffer {
    const width = 640
    const height = 360
    const rgba = new Uint8Array(width * height * 4)

    const bg = grayscale ? [246, 246, 246] : [240, 246, 255]
    const grid = grayscale ? [224, 224, 224] : [214, 228, 248]
    const primary = grayscale ? [72, 72, 72] : [29, 78, 216]
    const accent = grayscale ? [125, 125, 125] : [14, 165, 233]

    const setPixel = (x: number, y: number, r: number, g: number, b: number) => {
      if (x < 0 || x >= width || y < 0 || y >= height)
        return
      const idx = (y * width + x) * 4
      rgba[idx] = r
      rgba[idx + 1] = g
      rgba[idx + 2] = b
      rgba[idx + 3] = 255
    }

    const rect = (x0: number, y0: number, w: number, h: number, c: number[]) => {
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++)
          setPixel(x, y, c[0], c[1], c[2])
      }
    }

    const box = (x0: number, y0: number, w: number, h: number, t: number, c: number[]) => {
      rect(x0, y0, w, t, c)
      rect(x0, y0 + h - t, w, t, c)
      rect(x0, y0, t, h, c)
      rect(x0 + w - t, y0, t, h, c)
    }

    rect(0, 0, width, height, bg)
    for (let x = 20; x < width; x += 32)
      rect(x, 0, 1, height, grid)
    for (let y = 20; y < height; y += 32)
      rect(0, y, width, 1, grid)

    // 工程图框与流程节点示意图
    box(16, 16, width - 32, height - 32, 3, primary)
    box(24, 24, width - 48, height - 48, 1, accent)

    // 三个工艺模块方框与连接箭杆
    const nodes = [
      { x: 64, y: 120, w: 136, h: 96 },
      { x: 252, y: 120, w: 136, h: 96 },
      { x: 440, y: 120, w: 136, h: 96 },
    ]
    for (const n of nodes) {
      rect(n.x, n.y, n.w, n.h, [255, 255, 255])
      box(n.x, n.y, n.w, n.h, 2, primary)
      rect(n.x + 12, n.y + 18, n.w - 24, 12, accent)
      rect(n.x + 12, n.y + 42, n.w - 36, 8, grid)
      rect(n.x + 12, n.y + 58, n.w - 48, 8, grid)
    }

    // 连接线
    rect(200, 166, 52, 4, primary)
    rect(388, 166, 52, 4, primary)

    // 底部图签栏
    rect(380, 276, 224, 48, [255, 255, 255])
    box(380, 276, 224, 48, 2, primary)
    rect(394, 290, 120, 8, primary)
    rect(394, 306, 180, 6, accent)

    return encodeRgbaToPng(width, height, rgba)
  }

  private async resolveEndpoint(tenantId?: string): Promise<{
    baseUrl: string
    apiKey: string
    model: string
    imageSize: string
  }> {
    let baseUrl = this.defaultBaseUrl
    let apiKey = this.defaultApiKey
    let model = this.defaultImageModel
    let imageSize = '1024x1024'

    if (this.tenantConfigService) {
      const tid = tenantId ?? requestContext.getTenantIdOrPlatform()
      const gateway = await this.tenantConfigService.getDecryptedValue<{
        baseUrl?: string
        apiKey?: string
        imageBaseUrl?: string
        imageApiKey?: string
        imageModel?: string
        imageSize?: string
      }>(tid, 'ai.llm.gateway').catch(() => null)

      if (gateway) {
        const imgBase = gateway.imageBaseUrl?.trim()
        const mainBase = gateway.baseUrl?.trim()
        const resolvedBase = imgBase && imgBase.length > 0 ? imgBase : mainBase
        const imgKey = gateway.imageApiKey?.trim()
        const mainKey = gateway.apiKey?.trim()
        const resolvedKey = imgKey && imgKey.length > 0 ? imgKey : mainKey
        if (resolvedBase)
          baseUrl = resolvedBase.replace(/\/$/, '')
        if (resolvedKey)
          apiKey = resolvedKey
        if (gateway.imageModel?.trim())
          model = gateway.imageModel.trim()
        if (gateway.imageSize?.trim())
          imageSize = gateway.imageSize.trim()
      }
    }

    return { baseUrl, apiKey, model, imageSize }
  }
}
