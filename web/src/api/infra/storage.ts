/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户 S3 对象存储接口封装：预签名直传、确认落库、安全下载、空间用量查询与分页删除
 */

import axios from 'axios'

import { http } from '@/api/http'
import type { PageParam, PageResult } from '@/api/http'

export type FileAssetCategory = 'tender' | 'boq' | 'drawing' | 'kb_doc' | 'kb_img' | 'export' | 'temp'

export interface FileAssetVO {
  id: string
  category: FileAssetCategory
  originalName: string
  mimeType: string
  sizeBytes: number
  sha256: string | null
  status: 'uploading' | 'ready' | 'deleted'
  bizType: string | null
  bizId: string | null
  createTime: number
}

export interface StoragePresignUploadVO {
  fileId: string
  objectKey: string
  uploadUrl: string
  expiresIn: number
  headers: Record<string, string>
}

export interface StoragePresignDownloadVO {
  fileId: string
  originalName: string
  mimeType: string
  sizeBytes: number
  downloadUrl: string
  expiresIn: number
}

export interface StorageUsageVO {
  usedBytes: number
  reservedBytes: number
  fileCount: number
  maxStorageBytes: number
  maxStorageMb: number
}

export interface StoragePageParam extends Partial<PageParam> {
  category?: FileAssetCategory
  bizType?: string
  bizId?: string
}

export async function presignUpload(payload: {
  category: FileAssetCategory
  originalName: string
  mimeType: string
  sizeBytes: number
  bizType?: string
  bizId?: string
}): Promise<StoragePresignUploadVO> {
  const { data } = await http.post<StoragePresignUploadVO>('/infra/storage/presign-upload', payload)
  return data!
}

export async function confirmUpload(fileId: string): Promise<FileAssetVO> {
  const { data } = await http.post<FileAssetVO>(`/infra/storage/${fileId}/confirm`, {})
  return data!
}

export async function presignDownload(fileId: string): Promise<StoragePresignDownloadVO> {
  const { data } = await http.get<StoragePresignDownloadVO>(`/infra/storage/${fileId}/presign-download`)
  return data!
}

export async function getStorageUsage(): Promise<StorageUsageVO> {
  const { data } = await http.get<StorageUsageVO>('/infra/storage/usage')
  return data!
}

export async function getStoragePage(params: StoragePageParam): Promise<PageResult<FileAssetVO>> {
  const { data } = await http.get<PageResult<FileAssetVO>>('/infra/storage/page', { params })
  return data!
}

export async function deleteFileAsset(fileId: string): Promise<void> {
  await http.delete<null>(`/infra/storage/${fileId}`)
}

/**
 * 浏览器直传 S3/RustFS/OSS 完整三步封装：签发预签名 → 直传对象存储（带进度回调）→ 回调确认计入配额
 */
export async function uploadFileDirectToS3(params: {
  file: File
  category: FileAssetCategory
  bizType?: string
  bizId?: string
  onProgress?: (percent: number) => void
}): Promise<FileAssetVO> {
  const mimeType = params.file.type || 'application/octet-stream'
  const presigned = await presignUpload({
    category: params.category,
    originalName: params.file.name,
    mimeType,
    sizeBytes: params.file.size,
    bizType: params.bizType,
    bizId: params.bizId,
  })

  // 直传对象存储不经业务 http 实例（无业务签名头与鉴权头，凭预签名参数鉴权）
  await axios.put(presigned.uploadUrl, params.file, {
    headers: { 'Content-Type': mimeType },
    onUploadProgress(ev) {
      if (ev.total && ev.total > 0) {
        params.onProgress?.(Math.min(99, Math.round((ev.loaded / ev.total) * 100)))
      }
    },
  })

  const confirmed = await confirmUpload(presigned.fileId)
  params.onProgress?.(100)
  return confirmed
}
