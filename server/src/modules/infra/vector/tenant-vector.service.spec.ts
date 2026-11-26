import { describe, expect, it, jest } from '@jest/globals'
import type { EntityManager, Repository } from 'typeorm'

import type { KbChunkEmbeddingEntity } from '../entities/kb-chunk-embedding.entity'
import { InfraErrorCode } from '../error-codes'
import type { IEmbeddingProvider, IRerankProvider } from './embedding.provider'
import { TenantVectorService } from './tenant-vector.service'

describe('TenantVectorService（多租户 RAG 向量强隔离与 RRF 混合检索）', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111'
  const tenantB = '22222222-2222-4222-8222-222222222222'
  const docA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const docB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

  function createVectorHarness() {
    interface StoredRow {
      id: string
      tenant_id: string
      document_id: string
      kb_type: string
      chunk_index: number
      heading_path: string | null
      content: string
      metadata: Record<string, unknown> | null
    }
    const rows: StoredRow[] = []
    const executedSqls: { sql: string, params: unknown[] }[] = []
    let seq = 0

    const queryFn = jest.fn((sql: string, params: unknown[] = []) => {
      executedSqls.push({ sql, params })
      if (sql.startsWith('DELETE FROM "kb_chunk_embedding"')) {
        const tId = params[0] as string
        const dId = params[1] as string | undefined
        for (let i = rows.length - 1; i >= 0; i--) {
          if (rows[i].tenant_id === tId && (!dId || rows[i].document_id === dId)) {
            rows.splice(i, 1)
          }
        }
        return Promise.resolve([])
      }
      if (sql.startsWith('INSERT INTO "kb_chunk_embedding"')) {
        seq += 1
        rows.push({
          id: `chunk-${seq}`,
          tenant_id: params[0] as string,
          document_id: params[1] as string,
          kb_type: params[2] as string,
          chunk_index: params[3] as number,
          heading_path: params[4] as string | null,
          content: params[5] as string,
          metadata: params[7] ? JSON.parse(params[7] as string) as Record<string, unknown> : null,
        })
        return Promise.resolve([])
      }
      if (sql.includes('FROM "kb_chunk_embedding"')) {
        // 严格模拟 PostgreSQL WHERE tenant_id = $1 预过滤
        const tId = params[0] as string
        const scoped = rows.filter(r => r.tenant_id === tId)
        return Promise.resolve(scoped.map((r, i) => ({ ...r, score: 1 - i * 0.05 })))
      }
      return Promise.resolve([])
    })

    const manager = {
      query: queryFn,
      transaction: <T>(cb: (m: EntityManager) => Promise<T>) => cb({ query: queryFn } as unknown as EntityManager),
    }

    const chunkRepo = { manager } as unknown as Repository<KbChunkEmbeddingEntity>
    const embeddingProvider: IEmbeddingProvider = {
      getDimensions: () => 4,
      embedTexts: jest.fn((texts: string[]) => Promise.resolve(texts.map(() => [0.1, 0.2, 0.3, 0.4]))),
    }
    const rerankProvider: IRerankProvider = {
      isEnabled: () => false,
      rerank: jest.fn(() => Promise.resolve([])),
    }

    const service = new TenantVectorService(chunkRepo, embeddingProvider, rerankProvider)
    return { service, rows, executedSqls }
  }

  it('租户 A 与租户 B 入库相同关键词文档后，检索结果绝对隔离且 SQL 强制携带 tenant_id = $1', async () => {
    const { service, executedSqls } = createVectorHarness()

    await service.upsertDocumentChunks({
      tenantId: tenantA,
      documentId: docA,
      kbType: 'tech_doc',
      chunks: [{ chunkIndex: 0, headingPath: '第三章/施工工艺', content: '高标准农田渠道防渗施工核心机密方案A' }],
    })
    await service.upsertDocumentChunks({
      tenantId: tenantB,
      documentId: docB,
      kbType: 'tech_doc',
      chunks: [{ chunkIndex: 0, headingPath: '第三章/施工工艺', content: '高标准农田渠道防渗施工核心机密方案B' }],
    })

    const hitsA = await service.hybridSearch(tenantA, { query: '渠道防渗施工', topK: 5 })
    const hitsB = await service.hybridSearch(tenantB, { query: '渠道防渗施工', topK: 5 })

    expect(hitsA.length).toBe(1)
    expect(hitsA[0].documentId).toBe(docA)
    expect(hitsA[0].content).toContain('方案A')

    expect(hitsB.length).toBe(1)
    expect(hitsB[0].documentId).toBe(docB)
    expect(hitsB[0].content).toContain('方案B')

    // 校验所有 SELECT 检索 SQL 都强制携带 "tenant_id" = $1 与软删过滤
    const searchSqls = executedSqls.filter(s => s.sql.includes('SELECT') && s.sql.includes('FROM "kb_chunk_embedding"'))
    expect(searchSqls.length).toBe(4)
    for (const s of searchSqls) {
      expect(s.sql).toContain('"tenant_id" = $1')
      expect(s.sql).toContain('"deleted_at" IS NULL')
    }
  })

  it('空 tenantId 必须立即拒绝（VECTOR_TENANT_REQUIRED）', async () => {
    const { service } = createVectorHarness()
    await expect(service.hybridSearch('', { query: '测试' })).rejects.toMatchObject({
      code: InfraErrorCode.VECTOR_TENANT_REQUIRED.code,
    })
    await expect(service.deleteByDocument('   ', docA)).rejects.toMatchObject({
      code: InfraErrorCode.VECTOR_TENANT_REQUIRED.code,
    })
  })

  it('RRF 融合应将向量与关键词双命中的切片排在首位', () => {
    const { service } = createVectorHarness()
    const fused = service.fuseByRrf(
      [
        { id: 'c1', document_id: docA, kb_type: 'tech_doc', chunk_index: 0, heading_path: null, content: 'A', metadata: null, score: 0.9 },
        { id: 'c2', document_id: docA, kb_type: 'tech_doc', chunk_index: 1, heading_path: null, content: 'B', metadata: null, score: 0.85 },
      ],
      [
        { id: 'c2', document_id: docA, kb_type: 'tech_doc', chunk_index: 1, heading_path: null, content: 'B', metadata: null, score: 0.95 },
        { id: 'c3', document_id: docA, kb_type: 'tech_doc', chunk_index: 2, heading_path: null, content: 'C', metadata: null, score: 0.7 },
      ],
    )
    expect(fused[0].chunkId).toBe('c2')
  })
})
