/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户 RAG 向量检索强隔离服务：基于 PostgreSQL pgvector + 全文混合检索与 RRF 融合，底层强制绑定 tenant_id 预过滤防跨租户泄密
 */

import { Inject, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { businessError } from '../../../common/exceptions/business-error'
import { KbChunkEmbeddingEntity, type KbChunkType } from '../entities/kb-chunk-embedding.entity'
import { InfraErrorCode } from '../error-codes'
import {
  EMBEDDING_PROVIDER,
  RERANK_PROVIDER,
  type IEmbeddingProvider,
  type IRerankProvider,
} from './embedding.provider'

export interface UpsertChunkInput {
  chunkIndex: number
  headingPath?: string | null
  content: string
  tokenCount?: number
  metadata?: Record<string, unknown> | null
  /** 可选预计算向量（若未提供则自动调用 EmbeddingProvider 生成） */
  embedding?: number[]
}

export interface VectorSearchParams {
  query: string
  topK?: number
  kbTypes?: KbChunkType[]
  documentIds?: string[]
  /** 可选预计算查询向量（测试或上游复用场景） */
  queryVector?: number[]
}

export interface VectorSearchHit {
  chunkId: string
  documentId: string
  kbType: KbChunkType
  chunkIndex: number
  headingPath: string | null
  content: string
  metadata: Record<string, unknown> | null
  score: number
}

interface RawSearchRow {
  id: string
  document_id: string
  kb_type: KbChunkType
  chunk_index: number
  heading_path: string | null
  content: string
  metadata: Record<string, unknown> | null
  score: number | string
}

const RRF_K = 60

@Injectable()
export class TenantVectorService {
  constructor(
    @InjectRepository(KbChunkEmbeddingEntity)
    private readonly chunkRepo: Repository<KbChunkEmbeddingEntity>,
    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: IEmbeddingProvider,
    @Inject(RERANK_PROVIDER)
    private readonly rerankProvider: IRerankProvider,
  ) {}

  /**
   * 覆盖写入某租户某文档的全部切片向量（严格按 tenantId + documentId 原子替换）
   */
  async upsertDocumentChunks(params: {
    tenantId: string
    documentId: string
    kbType: KbChunkType
    chunks: UpsertChunkInput[]
  }): Promise<number> {
    this.assertTenantId(params.tenantId)

    const needEmbedIndices: number[] = []
    const textsToEmbed: string[] = []
    params.chunks.forEach((chunk, idx) => {
      if (!chunk.embedding) {
        needEmbedIndices.push(idx)
        textsToEmbed.push(chunk.content)
      }
    })

    const generated = textsToEmbed.length > 0
      ? await this.embeddingProvider.embedTexts(textsToEmbed)
      : []

    const resolvedVectors = params.chunks.map((chunk, idx) => {
      if (chunk.embedding)
        return chunk.embedding
      const pos = needEmbedIndices.indexOf(idx)
      return generated[pos] ?? []
    })

    await this.chunkRepo.manager.transaction(async (manager) => {
      // 1. 清理同租户该文档旧切片（绝不影响其他租户）
      await manager.query(
        'DELETE FROM "kb_chunk_embedding" WHERE "tenant_id" = $1 AND "document_id" = $2',
        [params.tenantId, params.documentId],
      )

      // 2. 逐条写入新切片与 vector / tsvector
      for (let i = 0; i < params.chunks.length; i++) {
        const chunk = params.chunks[i]
        const vecLiteral = this.formatVectorLiteral(resolvedVectors[i])
        const tokenCount = chunk.tokenCount ?? Math.ceil(chunk.content.length / 2)
        await manager.query(
          `INSERT INTO "kb_chunk_embedding" (
             "tenant_id", "document_id", "kb_type", "chunk_index",
             "heading_path", "content", "token_count", "metadata",
             "embedding", "search_vector"
           ) VALUES (
             $1, $2, $3, $4,
             $5, $6, $7, $8::jsonb,
             $9::vector, to_tsvector('simple', $6)
           )`,
          [
            params.tenantId,
            params.documentId,
            params.kbType,
            chunk.chunkIndex,
            chunk.headingPath ?? null,
            chunk.content,
            tokenCount,
            chunk.metadata ? JSON.stringify(chunk.metadata) : null,
            vecLiteral,
          ],
        )
      }
    })

    return params.chunks.length
  }

  /** 按租户 + 文档 ID 物理删除切片向量（文档删除或租户退场联动清理） */
  async deleteByDocument(tenantId: string, documentId: string): Promise<void> {
    this.assertTenantId(tenantId)
    await this.chunkRepo.manager.query(
      'DELETE FROM "kb_chunk_embedding" WHERE "tenant_id" = $1 AND "document_id" = $2',
      [tenantId, documentId],
    )
  }

  /** 按租户全量清除所有向量切片（租户注销/退场三端联动清理用） */
  async deleteByTenant(tenantId: string): Promise<void> {
    this.assertTenantId(tenantId)
    await this.chunkRepo.manager.query(
      'DELETE FROM "kb_chunk_embedding" WHERE "tenant_id" = $1',
      [tenantId],
    )
  }

  /**
   * 多租户混合检索（向量余弦相似度 + 关键词全文匹配 + RRF 融合 + 可选 Rerank）：
   * 底层 SQL 不可绕过地强制附带 WHERE tenant_id = $1 AND deleted_at IS NULL。
   */
  async hybridSearch(tenantId: string, params: VectorSearchParams): Promise<VectorSearchHit[]> {
    this.assertTenantId(tenantId)
    const topK = Math.max(1, Math.min(50, params.topK ?? 8))
    const recallLimit = Math.min(100, topK * 3)

    const queryVector = params.queryVector
      ?? (await this.embeddingProvider.embedTexts([params.query]))[0]
    const vecLiteral = this.formatVectorLiteral(queryVector)

    // 构造强租户过滤条件（$1 永远为 tenantId）
    const filterClauses: string[] = ['"tenant_id" = $1', '"deleted_at" IS NULL']
    const baseParams: unknown[] = [tenantId]

    if (params.kbTypes && params.kbTypes.length > 0) {
      baseParams.push(params.kbTypes)
      filterClauses.push(`"kb_type" = ANY($${baseParams.length})`)
    }
    if (params.documentIds && params.documentIds.length > 0) {
      baseParams.push(params.documentIds)
      filterClauses.push(`"document_id" = ANY($${baseParams.length}::uuid[])`)
    }
    const whereSql = filterClauses.join(' AND ')

    const vecParamIdx = baseParams.length + 1
    const limitParamIdx = baseParams.length + 2
    const vectorSql = `
      SELECT "id", "document_id", "kb_type", "chunk_index", "heading_path", "content", "metadata",
             (1 - ("embedding" <=> $${vecParamIdx}::vector)) AS score
      FROM "kb_chunk_embedding"
      WHERE ${whereSql} AND "embedding" IS NOT NULL
      ORDER BY "embedding" <=> $${vecParamIdx}::vector ASC
      LIMIT $${limitParamIdx}
    `

    const textParamIdx = baseParams.length + 1
    const textLimitIdx = baseParams.length + 2
    const keywordSql = `
      SELECT "id", "document_id", "kb_type", "chunk_index", "heading_path", "content", "metadata",
             GREATEST(similarity("content", $${textParamIdx}), ts_rank("search_vector", plainto_tsquery('simple', $${textParamIdx}))) AS score
      FROM "kb_chunk_embedding"
      WHERE ${whereSql}
        AND ("content" ILIKE '%' || $${textParamIdx} || '%' OR "search_vector" @@ plainto_tsquery('simple', $${textParamIdx}))
      ORDER BY score DESC
      LIMIT $${textLimitIdx}
    `

    const [vectorRows, keywordRows]: [RawSearchRow[], RawSearchRow[]] = await Promise.all([
      this.chunkRepo.manager.query<RawSearchRow[]>(vectorSql, [...baseParams, vecLiteral, recallLimit]),
      this.chunkRepo.manager.query<RawSearchRow[]>(keywordSql, [...baseParams, params.query, recallLimit]),
    ])

    const fused = this.fuseByRrf(vectorRows, keywordRows)
    if (fused.length === 0)
      return []

    if (this.rerankProvider.isEnabled()) {
      const reranked = await this.rerankProvider.rerank(
        params.query,
        fused.map(item => ({ id: item.chunkId, content: item.content })),
        topK,
      )
      const hitMap = new Map(fused.map(item => [item.chunkId, item]))
      return reranked
        .map((r) => {
          const hit = hitMap.get(r.id)
          return hit ? { ...hit, score: r.relevanceScore } : null
        })
        .filter((item): item is VectorSearchHit => item !== null)
    }

    return fused.slice(0, topK)
  }

  /** RRF（Reciprocal Rank Fusion）合并向量召回与关键词召回结果 */
  fuseByRrf(vectorRows: RawSearchRow[], keywordRows: RawSearchRow[]): VectorSearchHit[] {
    const scoreMap = new Map<string, number>()
    const hitMap = new Map<string, VectorSearchHit>()

    const accumulate = (rows: RawSearchRow[]) => {
      rows.forEach((row, idx) => {
        const rrfScore = 1 / (RRF_K + idx + 1)
        scoreMap.set(row.id, (scoreMap.get(row.id) ?? 0) + rrfScore)
        if (!hitMap.has(row.id)) {
          hitMap.set(row.id, {
            chunkId: row.id,
            documentId: row.document_id,
            kbType: row.kb_type,
            chunkIndex: Number(row.chunk_index),
            headingPath: row.heading_path,
            content: row.content,
            metadata: row.metadata,
            score: 0,
          })
        }
      })
    }

    accumulate(vectorRows)
    accumulate(keywordRows)

    return [...hitMap.values()]
      .map(hit => ({ ...hit, score: scoreMap.get(hit.chunkId) ?? 0 }))
      .sort((a, b) => b.score - a.score)
  }

  formatVectorLiteral(vector: number[]): string {
    return `[${vector.map(n => Number(n).toFixed(6)).join(',')}]`
  }

  private assertTenantId(tenantId: string): void {
    if (!tenantId || tenantId.trim() === '') {
      throw businessError(InfraErrorCode.VECTOR_TENANT_REQUIRED.message, {
        code: InfraErrorCode.VECTOR_TENANT_REQUIRED,
      })
    }
  }
}
