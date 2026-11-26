/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户对象存储服务：强制 {tenantId}/ 前缀隔离、S3 预签名直传与下载、实时计量并拦截 Plan.max_storage_mb 配额
 */

import { Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { randomUUID } from 'node:crypto'
import * as path from 'node:path'
import { LessThan } from 'typeorm'
import type { EntityManager, FindOptionsWhere, Repository } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { EntitlementService } from '../../tenant/entitlement/entitlement.service'
import {
  FileAssetEntity,
  type FileAssetCategory,
} from '../entities/file-asset.entity'
import { StorageUsageEntity } from '../entities/storage-usage.entity'
import { InfraErrorCode } from '../error-codes'
import type {
  FileAssetVo,
  StoragePageDto,
  StoragePresignDownloadVo,
  StoragePresignUploadDto,
  StoragePresignUploadVo,
  StorageUsageVo,
} from './dto/storage.dto'
import { S3_STORAGE_ADAPTER, type IS3StorageAdapter } from './s3-storage.adapter'

/** 单文件硬上限：200 MB */
const MAX_SINGLE_FILE_BYTES = 200 * 1024 * 1024
/** 套餐未配置存储配额时的安全默认上限（1024 MB = 1 GB） */
const DEFAULT_STORAGE_QUOTA_MB = 1024
/** 允许上传的安全扩展名白名单（覆盖招投标文档、清单、图纸与图片） */
const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.txt',
  '.md',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.dwg',
  '.dxf',
  '.zip',
  '.rar',
  '.7z',
  '.zf',
  '.cf',
  '.tbzf',
  '.zbzf',
])

@Injectable()
export class TenantStorageService {
  private readonly logger = new Logger(TenantStorageService.name)

  constructor(
    @InjectRepository(FileAssetEntity)
    private readonly fileRepo: Repository<FileAssetEntity>,
    @InjectRepository(StorageUsageEntity)
    private readonly usageRepo: Repository<StorageUsageEntity>,
    private readonly entitlementService: EntitlementService,
    @Inject(S3_STORAGE_ADAPTER)
    private readonly s3Adapter: IS3StorageAdapter,
  ) {}

  /**
   * 签发预签名直传 URL：
   * 1. 校验扩展名与单文件上限；
   * 2. 事务内加租户建议锁校验 Plan.max_storage_mb 配额，并预占 reservedBytes；
   * 3. 生成严格 {tenantId}/{category}/{yyyyMM}/{uuid}{ext} 对象键并签发短时 PUT URL。
   */
  async presignUpload(
    dto: StoragePresignUploadDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<StoragePresignUploadVo> {
    if (dto.sizeBytes > MAX_SINGLE_FILE_BYTES) {
      throw businessError(InfraErrorCode.FILE_SIZE_EXCEEDED.message, {
        code: InfraErrorCode.FILE_SIZE_EXCEEDED,
      })
    }
    const ext = this.extractSafeExtension(dto.originalName)
    if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
      throw businessError(`${InfraErrorCode.FILE_TYPE_NOT_ALLOWED.message}：${ext || '无扩展名'}`, {
        code: InfraErrorCode.FILE_TYPE_NOT_ALLOWED,
      })
    }

    const objectKey = this.buildObjectKey(tenantId, dto.category, ext)
    const expiresIn = this.s3Adapter.getPresignExpiresSec()
    const expiresAt = new Date(Date.now() + expiresIn * 1000)
    const maxStorageBytes = await this.resolveMaxStorageBytes(tenantId)

    const saved = await this.runInTransaction(async (manager) => {
      await this.lockTenantStorage(manager, tenantId)
      const usage = await this.getOrCreateUsage(manager, tenantId)
      const used = Number(usage.usedBytes)
      const reserved = Number(usage.reservedBytes)
      if (maxStorageBytes >= 0 && used + reserved + dto.sizeBytes > maxStorageBytes) {
        throw businessError(InfraErrorCode.STORAGE_QUOTA_EXCEEDED.message, {
          code: InfraErrorCode.STORAGE_QUOTA_EXCEEDED,
        })
      }
      usage.reservedBytes = String(reserved + dto.sizeBytes)
      await manager.save(StorageUsageEntity, usage)

      const entity = manager.create(FileAssetEntity, {
        tenantId,
        objectKey,
        bucket: this.s3Adapter.getBucket(),
        category: dto.category,
        originalName: path.basename(dto.originalName),
        mimeType: dto.mimeType,
        sizeBytes: String(dto.sizeBytes),
        sha256: dto.sha256 ?? null,
        status: 'uploading',
        bizType: dto.bizType ?? null,
        bizId: dto.bizId ?? null,
        expiresAt,
      })
      return manager.save(FileAssetEntity, entity)
    })

    const uploadUrl = await this.s3Adapter.presignPutObject({
      key: objectKey,
      mimeType: dto.mimeType,
      contentLength: dto.sizeBytes,
      expiresSec: expiresIn,
    })

    return {
      fileId: saved.id,
      objectKey,
      uploadUrl,
      expiresIn,
      headers: {
        'Content-Type': dto.mimeType,
      },
    }
  }

  /**
   * 确认直传完成：
   * 校验租户归属 → HeadObject 验真与实测字节数 → 事务将 reservedBytes 转为 usedBytes。
   */
  async confirmUpload(
    fileId: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<FileAssetVo> {
    const asset = await this.fileRepo.findOne({ where: { id: fileId, tenantId } })
    if (!asset) {
      throw businessError(InfraErrorCode.FILE_NOT_EXISTS.message, {
        code: InfraErrorCode.FILE_NOT_EXISTS,
      })
    }
    if (asset.status === 'ready')
      return this.toVo(asset)
    if (asset.status !== 'uploading') {
      throw businessError(InfraErrorCode.FILE_STATUS_INVALID.message, {
        code: InfraErrorCode.FILE_STATUS_INVALID,
      })
    }

    const head = await this.s3Adapter.headObject(asset.objectKey)
    if (!head.exists) {
      throw businessError(InfraErrorCode.FILE_OBJECT_NOT_UPLOADED.message, {
        code: InfraErrorCode.FILE_OBJECT_NOT_UPLOADED,
      })
    }

    const actualSize = head.contentLength > 0 ? head.contentLength : Number(asset.sizeBytes)
    const maxStorageBytes = await this.resolveMaxStorageBytes(tenantId)

    const updated = await this.runInTransaction(async (manager) => {
      await this.lockTenantStorage(manager, tenantId)
      const current = await manager.findOne(FileAssetEntity, { where: { id: fileId, tenantId } })
      if (!current) {
        throw businessError(InfraErrorCode.FILE_NOT_EXISTS.message, {
          code: InfraErrorCode.FILE_NOT_EXISTS,
        })
      }
      if (current.status === 'ready')
        return current

      const usage = await this.getOrCreateUsage(manager, tenantId)
      const declaredSize = Number(current.sizeBytes)
      const nextReserved = Math.max(0, Number(usage.reservedBytes) - declaredSize)
      const nextUsed = Number(usage.usedBytes) + actualSize

      if (maxStorageBytes >= 0 && nextUsed + nextReserved > maxStorageBytes) {
        throw businessError(InfraErrorCode.STORAGE_QUOTA_EXCEEDED.message, {
          code: InfraErrorCode.STORAGE_QUOTA_EXCEEDED,
        })
      }

      usage.reservedBytes = String(nextReserved)
      usage.usedBytes = String(nextUsed)
      usage.fileCount = usage.fileCount + 1
      await manager.save(StorageUsageEntity, usage)

      current.sizeBytes = String(actualSize)
      current.status = 'ready'
      current.expiresAt = null
      return manager.save(FileAssetEntity, current)
    })

    return this.toVo(updated)
  }

  /**
   * 服务端内部上传（供 Worker 生成导出 Word/PDF 或抽图入库使用，同样遵循租户前缀与配额拦截）
   */
  async saveBuffer(params: {
    tenantId: string
    category: FileAssetCategory
    originalName: string
    mimeType: string
    buffer: Buffer
    bizType?: string
    bizId?: string
  }): Promise<FileAssetVo> {
    const ext = this.extractSafeExtension(params.originalName) || '.bin'
    const objectKey = this.buildObjectKey(params.tenantId, params.category, ext)
    const sizeBytes = params.buffer.byteLength
    const maxStorageBytes = await this.resolveMaxStorageBytes(params.tenantId)

    await this.s3Adapter.putObjectBuffer({
      key: objectKey,
      body: params.buffer,
      mimeType: params.mimeType,
    })

    const saved = await this.runInTransaction(async (manager) => {
      await this.lockTenantStorage(manager, params.tenantId)
      const usage = await this.getOrCreateUsage(manager, params.tenantId)
      const nextUsed = Number(usage.usedBytes) + sizeBytes
      if (maxStorageBytes >= 0 && nextUsed + Number(usage.reservedBytes) > maxStorageBytes) {
        throw businessError(InfraErrorCode.STORAGE_QUOTA_EXCEEDED.message, {
          code: InfraErrorCode.STORAGE_QUOTA_EXCEEDED,
        })
      }
      usage.usedBytes = String(nextUsed)
      usage.fileCount = usage.fileCount + 1
      await manager.save(StorageUsageEntity, usage)

      const entity = manager.create(FileAssetEntity, {
        tenantId: params.tenantId,
        objectKey,
        bucket: this.s3Adapter.getBucket(),
        category: params.category,
        originalName: path.basename(params.originalName),
        mimeType: params.mimeType,
        sizeBytes: String(sizeBytes),
        sha256: null,
        status: 'ready',
        bizType: params.bizType ?? null,
        bizId: params.bizId ?? null,
        expiresAt: null,
      })
      return manager.save(FileAssetEntity, entity)
    })

    return this.toVo(saved)
  }

  /** 签发短时下载链接（强制租户隔离，跨租户统一返回 FILE_NOT_EXISTS） */
  async presignDownload(
    fileId: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<StoragePresignDownloadVo> {
    const asset = await this.fileRepo.findOne({ where: { id: fileId, tenantId } })
    if (!asset) {
      throw businessError(InfraErrorCode.FILE_NOT_EXISTS.message, {
        code: InfraErrorCode.FILE_NOT_EXISTS,
      })
    }
    if (asset.status !== 'ready') {
      throw businessError(InfraErrorCode.FILE_STATUS_INVALID.message, {
        code: InfraErrorCode.FILE_STATUS_INVALID,
      })
    }
    const expiresIn = this.s3Adapter.getPresignExpiresSec()
    const downloadUrl = await this.s3Adapter.presignGetObject({
      key: asset.objectKey,
      downloadFilename: asset.originalName,
      expiresSec: expiresIn,
    })
    return {
      fileId: asset.id,
      originalName: asset.originalName,
      mimeType: asset.mimeType,
      sizeBytes: Number(asset.sizeBytes),
      downloadUrl,
      expiresIn,
    }
  }

  /** 读取文件原始内容（供 Worker 解析招标书/知识库文档使用，强制租户校验） */
  async readBuffer(fileId: string, tenantId: string): Promise<{ asset: FileAssetVo, buffer: Buffer }> {
    const asset = await this.fileRepo.findOne({ where: { id: fileId, tenantId } })
    if (asset?.status !== 'ready') {
      throw businessError(InfraErrorCode.FILE_NOT_EXISTS.message, {
        code: InfraErrorCode.FILE_NOT_EXISTS,
      })
    }
    const buffer = await this.s3Adapter.getObjectBuffer(asset.objectKey)
    return { asset: this.toVo(asset), buffer }
  }

  /** 软删文件并即时回收租户配额（异步尽力删除对象存储底层对象） */
  async remove(
    fileId: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<void> {
    const objectKey = await this.runInTransaction(async (manager) => {
      await this.lockTenantStorage(manager, tenantId)
      const asset = await manager.findOne(FileAssetEntity, { where: { id: fileId, tenantId } })
      if (!asset) {
        throw businessError(InfraErrorCode.FILE_NOT_EXISTS.message, {
          code: InfraErrorCode.FILE_NOT_EXISTS,
        })
      }
      const usage = await this.getOrCreateUsage(manager, tenantId)
      const size = Number(asset.sizeBytes)
      if (asset.status === 'ready') {
        usage.usedBytes = String(Math.max(0, Number(usage.usedBytes) - size))
        usage.fileCount = Math.max(0, usage.fileCount - 1)
      }
      else if (asset.status === 'uploading') {
        usage.reservedBytes = String(Math.max(0, Number(usage.reservedBytes) - size))
      }
      await manager.save(StorageUsageEntity, usage)

      asset.status = 'deleted'
      await manager.save(FileAssetEntity, asset)
      await manager.softRemove(FileAssetEntity, asset)
      return asset.objectKey
    })

    try {
      await this.s3Adapter.deleteObject(objectKey)
    }
    catch (err) {
      this.logger.warn(`删除 S3 对象失败（key=${objectKey}，可由 GC 补偿）：${(err as Error).message}`)
    }
  }

  /** 查询当前租户存储空间用量与套餐上限 */
  async getUsage(tenantId: string = requestContext.getTenantIdOrPlatform()): Promise<StorageUsageVo> {
    const [usage, maxStorageMb] = await Promise.all([
      this.usageRepo.findOne({ where: { tenantId } }),
      this.resolveMaxStorageMb(tenantId),
    ])
    return {
      usedBytes: Number(usage?.usedBytes ?? 0),
      reservedBytes: Number(usage?.reservedBytes ?? 0),
      fileCount: usage?.fileCount ?? 0,
      maxStorageMb,
      maxStorageBytes: maxStorageMb < 0 ? -1 : maxStorageMb * 1024 * 1024,
    }
  }

  /** 分页查询本租户已就绪文件资产 */
  async getPage(
    dto: StoragePageDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<PageResult<FileAssetVo>> {
    const where: FindOptionsWhere<FileAssetEntity> = { tenantId, status: 'ready' }
    if (dto.category)
      where.category = dto.category
    if (dto.bizType)
      where.bizType = dto.bizType
    if (dto.bizId)
      where.bizId = dto.bizId
    const [list, total] = await this.fileRepo.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(item => this.toVo(item)), total }
  }

  /** 定时兜底：回收已过期的 uploading 占位记录与 reservedBytes */
  async reclaimExpiredUploads(now: Date = new Date()): Promise<number> {
    const expired = await this.fileRepo.find({
      where: {
        status: 'uploading',
        expiresAt: LessThan(now),
      },
      take: 100,
    })
    let reclaimed = 0
    for (const item of expired) {
      try {
        await this.remove(item.id, item.tenantId)
        reclaimed++
      }
      catch (err) {
        this.logger.warn(`回收过期上传占位失败（id=${item.id}）：${(err as Error).message}`)
      }
    }
    return reclaimed
  }

  /** 生成强租户前缀隔离对象键：{tenantId}/{category}/{yyyyMM}/{uuid}{ext} */
  buildObjectKey(tenantId: string, category: FileAssetCategory, ext: string): string {
    const now = new Date()
    const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    return `${tenantId}/${category}/${ym}/${randomUUID()}${ext}`
  }

  private extractSafeExtension(originalName: string): string {
    const base = path.basename(originalName.trim())
    const ext = path.extname(base).toLowerCase()
    return ext
  }

  private async resolveMaxStorageMb(tenantId: string): Promise<number> {
    if (tenantId === PLATFORM_TENANT_ID)
      return -1
    const quotas = await this.entitlementService.getQuotas(tenantId)
    if (quotas?.maxStorageMb === undefined || quotas.maxStorageMb === null)
      return DEFAULT_STORAGE_QUOTA_MB
    return quotas.maxStorageMb
  }

  private async resolveMaxStorageBytes(tenantId: string): Promise<number> {
    const mb = await this.resolveMaxStorageMb(tenantId)
    return mb < 0 ? -1 : mb * 1024 * 1024
  }

  private async getOrCreateUsage(manager: EntityManager, tenantId: string): Promise<StorageUsageEntity> {
    let usage = await manager.findOne(StorageUsageEntity, { where: { tenantId } })
    if (!usage) {
      usage = manager.create(StorageUsageEntity, {
        tenantId,
        usedBytes: '0',
        reservedBytes: '0',
        fileCount: 0,
      })
      usage = await manager.save(StorageUsageEntity, usage)
    }
    return usage
  }

  private async lockTenantStorage(manager: EntityManager, tenantId: string): Promise<void> {
    if (typeof manager.query === 'function') {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`storage:${tenantId}`])
    }
  }

  private async runInTransaction<T>(fn: (manager: EntityManager) => Promise<T>): Promise<T> {
    if (typeof this.fileRepo.manager?.transaction === 'function') {
      return this.fileRepo.manager.transaction(fn)
    }
    return fn(this.fileRepo.manager)
  }

  private toVo(entity: FileAssetEntity): FileAssetVo {
    return {
      id: entity.id,
      category: entity.category,
      originalName: entity.originalName,
      mimeType: entity.mimeType,
      sizeBytes: Number(entity.sizeBytes),
      sha256: entity.sha256,
      status: entity.status,
      bizType: entity.bizType,
      bizId: entity.bizId,
      createTime: entity.createTime,
    }
  }
}
