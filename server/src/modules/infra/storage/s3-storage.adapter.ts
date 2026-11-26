/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 通用 S3 协议对象存储适配器（兼容 AWS S3 / 阿里云 OSS S3 端点 / 腾讯云 COS / MinIO）
 */

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

export const S3_STORAGE_ADAPTER = Symbol('S3_STORAGE_ADAPTER')

export interface HeadObjectResult {
  exists: boolean
  contentLength: number
  contentType?: string
  etag?: string
}

export interface IS3StorageAdapter {
  getBucket(): string
  getPresignExpiresSec(): number
  presignPutObject(params: {
    key: string
    mimeType: string
    contentLength: number
    expiresSec?: number
  }): Promise<string>
  presignGetObject(params: {
    key: string
    downloadFilename?: string
    expiresSec?: number
  }): Promise<string>
  headObject(key: string): Promise<HeadObjectResult>
  deleteObject(key: string): Promise<void>
  putObjectBuffer(params: { key: string, body: Buffer, mimeType: string }): Promise<void>
  getObjectBuffer(key: string): Promise<Buffer>
}

@Injectable()
export class S3StorageAdapter implements IS3StorageAdapter, OnModuleInit {
  private readonly logger = new Logger(S3StorageAdapter.name)
  private readonly bucket: string
  private readonly presignExpiresSec: number
  private readonly autoCreateBucket: boolean
  private readonly internalClient: S3Client
  private readonly publicClient: S3Client

  constructor(private readonly configService: ConfigService) {
    const endpoint = this.configService.get<string>('s3.endpoint') ?? 'http://localhost:9000'
    const publicEndpoint = this.configService.get<string>('s3.publicEndpoint') ?? endpoint
    const region = this.configService.get<string>('s3.region') ?? 'us-east-1'
    const accessKeyId = this.configService.get<string>('s3.accessKeyId') ?? ''
    const secretAccessKey = this.configService.get<string>('s3.secretAccessKey') ?? ''
    const forcePathStyle = this.configService.get<boolean>('s3.forcePathStyle') ?? true

    this.bucket = this.configService.get<string>('s3.bucket') ?? 'nova-bid'
    this.presignExpiresSec = this.configService.get<number>('s3.presignExpiresSec') ?? 900
    this.autoCreateBucket = this.configService.get<boolean>('s3.autoCreateBucket') ?? false

    const credentials = accessKeyId && secretAccessKey
      ? { accessKeyId, secretAccessKey }
      : undefined

    this.internalClient = new S3Client({
      region,
      endpoint,
      forcePathStyle,
      credentials,
    })
    // 浏览器直传/下载预签名 URL 采用对外可达的 publicEndpoint（兼容内网/公网端点分离部署）
    this.publicClient = publicEndpoint === endpoint
      ? this.internalClient
      : new S3Client({
          region,
          endpoint: publicEndpoint,
          forcePathStyle,
          credentials,
        })
  }

  async onModuleInit(): Promise<void> {
    if (!this.autoCreateBucket)
      return
    try {
      await this.internalClient.send(new HeadBucketCommand({ Bucket: this.bucket }))
    }
    catch {
      try {
        await this.internalClient.send(new CreateBucketCommand({ Bucket: this.bucket }))
        this.logger.log(`对象存储桶已自动创建：${this.bucket}`)
      }
      catch (err) {
        this.logger.warn(`自动创建存储桶 ${this.bucket} 失败（如已存在可忽略）：${(err as Error).message}`)
      }
    }
  }

  getBucket(): string {
    return this.bucket
  }

  getPresignExpiresSec(): number {
    return this.presignExpiresSec
  }

  async presignPutObject(params: {
    key: string
    mimeType: string
    contentLength: number
    expiresSec?: number
  }): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ContentType: params.mimeType,
      ContentLength: params.contentLength,
    })
    return getSignedUrl(this.publicClient, command, {
      expiresIn: params.expiresSec ?? this.presignExpiresSec,
    })
  }

  async presignGetObject(params: {
    key: string
    downloadFilename?: string
    expiresSec?: number
  }): Promise<string> {
    const disposition = params.downloadFilename
      ? `attachment; filename*=UTF-8''${encodeURIComponent(params.downloadFilename)}`
      : undefined
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ResponseContentDisposition: disposition,
    })
    return getSignedUrl(this.publicClient, command, {
      expiresIn: params.expiresSec ?? this.presignExpiresSec,
    })
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    try {
      const res = await this.internalClient.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      )
      return {
        exists: true,
        contentLength: Number(res.ContentLength ?? 0),
        contentType: res.ContentType,
        etag: res.ETag,
      }
    }
    catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode
      if (status === 404)
        return { exists: false, contentLength: 0 }
      this.logger.warn(`S3 HeadObject 失败（key=${key}）：${(err as Error).message}`)
      return { exists: false, contentLength: 0 }
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.internalClient.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    )
  }

  async putObjectBuffer(params: { key: string, body: Buffer, mimeType: string }): Promise<void> {
    await this.internalClient.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: params.key,
        Body: params.body,
        ContentType: params.mimeType,
        ContentLength: params.body.byteLength,
      }),
    )
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const res = await this.internalClient.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    )
    const bytes = await res.Body?.transformToByteArray()
    return bytes ? Buffer.from(bytes) : Buffer.alloc(0)
  }
}
