/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 基础设施核心模块（@Global）：承载对象存储（M2）、任务中心与 SSE（M3）、向量检索（M4）及 LLM/文档解析/暗标 Word 渲染适配器
 */

import { Global, Module, OnModuleInit } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { PermissionRegistry } from '../system/permissions'
import { ImageGenService } from './ai/image-gen.service'
import { LlmService } from './ai/llm.service'
import { DocumentParserService } from './doc/document-parser.service'
import { GotenbergClient } from './doc/gotenberg.client'
import { WordRenderService } from './doc/word-render.service'
import { AsyncTaskEntity } from './entities/async-task.entity'
import { FileAssetEntity } from './entities/file-asset.entity'
import { KbChunkEmbeddingEntity } from './entities/kb-chunk-embedding.entity'
import { StorageUsageEntity } from './entities/storage-usage.entity'
import { INFRA_MODULE_NAME, INFRA_PERMISSIONS } from './permissions'
import { S3StorageAdapter, S3_STORAGE_ADAPTER } from './storage/s3-storage.adapter'
import { TenantStorageController } from './storage/tenant-storage.controller'
import { TenantStorageService } from './storage/tenant-storage.service'
import { TaskQueueAdapter } from './task/task-queue.adapter'
import { TenantTaskController } from './task/tenant-task.controller'
import { TenantTaskService } from './task/tenant-task.service'
import {
  EMBEDDING_PROVIDER,
  OpenAiCompatibleEmbeddingProvider,
  OpenAiCompatibleRerankProvider,
  RERANK_PROVIDER,
} from './vector/embedding.provider'
import { TenantVectorService } from './vector/tenant-vector.service'

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      FileAssetEntity,
      StorageUsageEntity,
      AsyncTaskEntity,
      KbChunkEmbeddingEntity,
    ]),
  ],
  controllers: [TenantStorageController, TenantTaskController],
  providers: [
    S3StorageAdapter,
    { provide: S3_STORAGE_ADAPTER, useExisting: S3StorageAdapter },
    TenantStorageService,
    TaskQueueAdapter,
    TenantTaskService,
    OpenAiCompatibleEmbeddingProvider,
    { provide: EMBEDDING_PROVIDER, useExisting: OpenAiCompatibleEmbeddingProvider },
    OpenAiCompatibleRerankProvider,
    { provide: RERANK_PROVIDER, useExisting: OpenAiCompatibleRerankProvider },
    TenantVectorService,
    LlmService,
    ImageGenService,
    DocumentParserService,
    GotenbergClient,
    WordRenderService,
  ],
  exports: [
    S3_STORAGE_ADAPTER,
    TenantStorageService,
    TaskQueueAdapter,
    TenantTaskService,
    EMBEDDING_PROVIDER,
    RERANK_PROVIDER,
    TenantVectorService,
    LlmService,
    ImageGenService,
    DocumentParserService,
    GotenbergClient,
    WordRenderService,
  ],
})
export class InfraModule implements OnModuleInit {
  constructor(private readonly permissionRegistry: PermissionRegistry) {}

  onModuleInit(): void {
    this.permissionRegistry.registerModule({
      module: INFRA_MODULE_NAME,
      points: INFRA_PERMISSIONS,
    })
  }
}
