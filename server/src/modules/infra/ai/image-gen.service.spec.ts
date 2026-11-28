/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: ImageGenService 单元测试：验证 Mock 工程蓝图 PNG 生成、横道图 PNG 渲染及独立生图网关解析
 */
import type { ConfigService } from '@nestjs/config'

import { ImageGenService } from './image-gen.service'
import type { TenantConfigService } from '../../tenant/config/tenant-config.service'

describe('ImageGenService', () => {
  const createConfig = (mockEnabled = true) => ({
    get: (key: string) => {
      if (key === 'ai.mockEnabled')
        return mockEnabled
      if (key === 'ai.baseUrl')
        return 'https://api.example.com/v1'
      return ''
    },
  }) as unknown as ConfigService

  it('无 API Key 且开启 Mock 时应返回合法 PNG 工程蓝图字节流', async () => {
    const service = new ImageGenService(createConfig(true))
    const res = await service.generateImage({ prompt: '市政道路沥青摊铺工艺示意图', grayscale: true })

    expect(res.isMock).toBe(true)
    expect(res.mimeType).toBe('image/png')
    // PNG 文件魔数 89 50 4E 47
    expect(res.buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47]))).toBe(true)
    expect(res.buffer.length).toBeGreaterThan(500)
  })

  it('renderGanttPng 应将横道图工序数据渲染为合法 PNG 字节流', () => {
    const service = new ImageGenService(createConfig(true))
    const png = service.renderGanttPng([
      { workName: '施工准备', workTime: 10 },
      { workName: '路基施工', workTime: 30 },
      { workName: '沥青摊铺', workTime: 20 },
    ], true)

    expect(png.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47]))).toBe(true)
    expect(png.length).toBeGreaterThan(500)
  })

  it('无 Key 且关闭 Mock 时抛出未配置密钥错误', async () => {
    const tenantConfig = {
      getDecryptedValue: jest.fn().mockResolvedValue(null),
    } as unknown as TenantConfigService
    const service = new ImageGenService(createConfig(false), tenantConfig)

    await expect(service.generateImage({ prompt: 'test' })).rejects.toThrow('未配置 AI 生图网关密钥')
  })
})
