/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 通用 OpenAI 兼容 Embedding 与 Rerank 提供者抽象（公有云托管 API 优先，支持 DI 替换用于单测或私有化）
 */

import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHash } from 'node:crypto'

import { businessError } from '../../../common/exceptions/business-error'
import { InfraErrorCode } from '../error-codes'

export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER')
export const RERANK_PROVIDER = Symbol('RERANK_PROVIDER')

export interface IEmbeddingProvider {
  embedTexts(texts: string[]): Promise<number[][]>
  getDimensions(): number
}

export interface RerankCandidate {
  id: string
  content: string
}

export interface RerankResult {
  id: string
  relevanceScore: number
}

export interface IRerankProvider {
  isEnabled(): boolean
  rerank(query: string, candidates: RerankCandidate[], topN: number): Promise<RerankResult[]>
}

@Injectable()
export class OpenAiCompatibleEmbeddingProvider implements IEmbeddingProvider {
  private readonly logger = new Logger(OpenAiCompatibleEmbeddingProvider.name)
  private readonly apiKey: string
  private readonly baseUrl: string
  private readonly model: string
  private readonly dimensions: number
  private readonly mockEnabled: boolean

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('ai.apiKey') ?? ''
    this.baseUrl = (this.configService.get<string>('ai.baseUrl') ?? 'https://api.openai.com/v1').replace(/\/$/, '')
    this.model = this.configService.get<string>('ai.embeddingModel') ?? 'text-embedding-3-small'
    this.dimensions = this.configService.get<number>('ai.embeddingDimensions') ?? 1024
    this.mockEnabled = this.configService.get<boolean>('ai.mockEnabled') ?? false
  }

  getDimensions(): number {
    return this.dimensions
  }

  async embedTexts(texts: string[]): Promise<number[][]> {
    if (texts.length === 0)
      return []
    if (!this.apiKey) {
      if (this.mockEnabled) {
        return texts.map(text => this.buildDeterministicMockVector(text))
      }
      throw businessError(`${InfraErrorCode.VECTOR_EMBEDDING_FAILED.message}：未配置 OPENAI_API_KEY`, {
        code: InfraErrorCode.VECTOR_EMBEDDING_FAILED,
      })
    }

    const resp = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        input: texts,
        dimensions: this.dimensions,
      }),
    })

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      this.logger.error(`Embedding API 调用失败（HTTP ${resp.status}）：${errText.slice(0, 300)}`)
      throw businessError(InfraErrorCode.VECTOR_EMBEDDING_FAILED.message, {
        code: InfraErrorCode.VECTOR_EMBEDDING_FAILED,
      })
    }

    const json = await resp.json() as { data?: { index: number, embedding: number[] }[] }
    const rows = [...(json.data ?? [])].sort((a, b) => a.index - b.index)
    if (rows.length !== texts.length) {
      throw businessError(InfraErrorCode.VECTOR_EMBEDDING_FAILED.message, {
        code: InfraErrorCode.VECTOR_EMBEDDING_FAILED,
      })
    }
    return rows.map(row => row.embedding)
  }

  private buildDeterministicMockVector(text: string): number[] {
    const hash = createHash('sha256').update(text).digest()
    const raw: number[] = []
    let sumSq = 0
    for (let i = 0; i < this.dimensions; i++) {
      const byte = hash[i % hash.length]
      const val = ((byte ^ ((i * 31) & 0xff)) / 127.5) - 1
      raw.push(val)
      sumSq += val * val
    }
    const norm = Math.sqrt(sumSq) || 1
    return raw.map(v => Number((v / norm).toFixed(6)))
  }
}

@Injectable()
export class OpenAiCompatibleRerankProvider implements IRerankProvider {
  private readonly logger = new Logger(OpenAiCompatibleRerankProvider.name)
  private readonly baseUrl: string
  private readonly apiKey: string
  private readonly model: string

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = (this.configService.get<string>('ai.rerankBaseUrl') ?? '').replace(/\/$/, '')
    this.apiKey = this.configService.get<string>('ai.rerankApiKey') ?? ''
    this.model = this.configService.get<string>('ai.rerankModel') ?? ''
  }

  isEnabled(): boolean {
    return Boolean(this.baseUrl && this.apiKey && this.model)
  }

  async rerank(query: string, candidates: RerankCandidate[], topN: number): Promise<RerankResult[]> {
    if (!this.isEnabled() || candidates.length === 0) {
      return candidates.slice(0, topN).map((c, idx) => ({ id: c.id, relevanceScore: 1 / (idx + 1) }))
    }
    try {
      const resp = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          query,
          documents: candidates.map(c => c.content),
          top_n: topN,
        }),
      })
      if (!resp.ok)
        throw new Error(`HTTP ${resp.status}`)
      const json = await resp.json() as { results?: { index: number, relevance_score: number }[] }
      return (json.results ?? [])
        .filter(r => r.index >= 0 && r.index < candidates.length)
        .map(r => ({
          id: candidates[r.index].id,
          relevanceScore: r.relevance_score,
        }))
    }
    catch (err) {
      this.logger.warn(`Rerank API 调用失败，已降级为 RRF 排序：${(err as Error).message}`)
      return candidates.slice(0, topN).map((c, idx) => ({ id: c.id, relevanceScore: 1 / (idx + 1) }))
    }
  }
}
