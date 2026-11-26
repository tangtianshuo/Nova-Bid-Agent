/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库多租户混合检索服务：封装 TenantVectorService.hybridSearch 并补齐来源标题
 */

import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, type Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { TenantVectorService } from '../../infra/vector/tenant-vector.service'
import { KbDocumentEntity } from '../entities/kb-document.entity'
import { KbImageEntity } from '../entities/kb-image.entity'
import { KbProductEntity } from '../entities/kb-product.entity'
import type { KbSearchDto, KbSearchHitVo } from './dto/kb-search.dto'

@Injectable()
export class KbSearchService {
  constructor(
    private readonly vectorService: TenantVectorService,
    @InjectRepository(KbDocumentEntity)
    private readonly docRepo: Repository<KbDocumentEntity>,
    @InjectRepository(KbProductEntity)
    private readonly productRepo: Repository<KbProductEntity>,
    @InjectRepository(KbImageEntity)
    private readonly imageRepo: Repository<KbImageEntity>,
  ) {}

  async search(
    dto: KbSearchDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbSearchHitVo[]> {
    const hits = await this.vectorService.hybridSearch(tenantId, {
      query: dto.query.trim(),
      kbTypes: dto.kbTypes,
      documentIds: dto.documentIds,
      topK: dto.topK ?? 8,
    })

    if (hits.length === 0)
      return []

    const docIds = [...new Set(hits.filter(h => h.kbType === 'tech_doc').map(h => h.documentId))]
    const productIds = [...new Set(hits.filter(h => h.kbType === 'product').map(h => h.documentId))]
    const imageIds = [...new Set(hits.filter(h => h.kbType === 'image_caption').map(h => h.documentId))]

    const [docs, products, images] = await Promise.all([
      docIds.length > 0 ? this.docRepo.find({ where: { tenantId, id: In(docIds) } }) : Promise.resolve<KbDocumentEntity[]>([]),
      productIds.length > 0 ? this.productRepo.find({ where: { tenantId, id: In(productIds) } }) : Promise.resolve<KbProductEntity[]>([]),
      imageIds.length > 0 ? this.imageRepo.find({ where: { tenantId, id: In(imageIds) } }) : Promise.resolve<KbImageEntity[]>([]),
    ])

    const titleMap = new Map<string, string>()
    docs.forEach(d => titleMap.set(d.id, d.title))
    products.forEach(p => titleMap.set(p.id, p.name))
    images.forEach(i => titleMap.set(i.id, i.title))

    return hits.map(hit => ({
      ...hit,
      sourceTitle: titleMap.get(hit.documentId) ?? (typeof hit.metadata?.title === 'string' ? hit.metadata.title : null),
    }))
  }
}
