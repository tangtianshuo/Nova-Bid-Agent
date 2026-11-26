import { describe, expect, it } from '@jest/globals'
import type { ConfigService } from '@nestjs/config'

import { OpenAiCompatibleEmbeddingProvider } from './embedding.provider'

function createConfig(apiKey: string, mockEnabled: boolean, dimensions = 16): ConfigService {
  const map: Record<string, unknown> = {
    'ai.apiKey': apiKey,
    'ai.baseUrl': 'https://llm.example.com/v1',
    'ai.embeddingModel': 'text-embedding-3-small',
    'ai.embeddingDimensions': dimensions,
    'ai.mockEnabled': mockEnabled,
  }
  return { get: <T>(key: string) => map[key] as T } as unknown as ConfigService
}

describe('OpenAiCompatibleEmbeddingProvider', () => {
  it('无 API Key 且开启 ai.mockEnabled 时返回确定性归一化向量', async () => {
    const provider = new OpenAiCompatibleEmbeddingProvider(createConfig('', true, 16))
    const [v1, v2] = await provider.embedTexts(['装配式建筑施工方案', '装配式建筑施工方案'])
    const [v3] = await provider.embedTexts(['智能变频水泵参数'])

    expect(v1).toHaveLength(16)
    expect(v1).toEqual(v2)
    expect(v1).not.toEqual(v3)
    const norm = Math.sqrt(v1.reduce((sum, n) => sum + n * n, 0))
    expect(norm).toBeCloseTo(1, 5)
  })
})
