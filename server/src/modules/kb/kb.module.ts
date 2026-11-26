/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识资产管理模块（M5）：目录树、文档素材、图库、产品库、混合检索与异步解析任务
 */

import { Module, OnModuleInit } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { FileAssetEntity } from '../infra/entities/file-asset.entity'
import { KbChunkEmbeddingEntity } from '../infra/entities/kb-chunk-embedding.entity'
import { PermissionRegistry } from '../system/permissions'
import { KbCategoryController } from './category/kb-category.controller'
import { KbCategoryService } from './category/kb-category.service'
import { KbDocumentController } from './document/kb-document.controller'
import { KbDocumentService } from './document/kb-document.service'
import { KbCategoryEntity } from './entities/kb-category.entity'
import { KbDocumentEntity } from './entities/kb-document.entity'
import { KbImageEntity } from './entities/kb-image.entity'
import { KbProductEntity } from './entities/kb-product.entity'
import { KbImageController } from './image/kb-image.controller'
import { KbImageService } from './image/kb-image.service'
import { KB_MODULE_NAME, KB_PERMISSIONS } from './permissions'
import { KbProductController } from './product/kb-product.controller'
import { KbProductService } from './product/kb-product.service'
import { KbSearchController } from './search/kb-search.controller'
import { KbSearchService } from './search/kb-search.service'
import { KbTaskHandler } from './worker/kb-task.handler'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      KbCategoryEntity,
      KbDocumentEntity,
      KbImageEntity,
      KbProductEntity,
      FileAssetEntity,
      KbChunkEmbeddingEntity,
    ]),
  ],
  controllers: [
    KbCategoryController,
    KbDocumentController,
    KbImageController,
    KbProductController,
    KbSearchController,
  ],
  providers: [
    KbCategoryService,
    KbDocumentService,
    KbImageService,
    KbProductService,
    KbSearchService,
    KbTaskHandler,
  ],
  exports: [
    KbCategoryService,
    KbDocumentService,
    KbImageService,
    KbProductService,
    KbSearchService,
  ],
})
export class KbModule implements OnModuleInit {
  constructor(private readonly permissionRegistry: PermissionRegistry) {}

  onModuleInit(): void {
    this.permissionRegistry.registerModule({
      module: KB_MODULE_NAME,
      points: KB_PERMISSIONS,
    })
  }
}
