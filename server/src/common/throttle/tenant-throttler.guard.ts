/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户级分布式 API 限流守卫：已登录请求按 tenantId 维度隔离限流，公开请求按客户端 IP 限流，超限抛 429
 */

import { ExecutionContext, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'
import {
  getOptionsToken,
  getStorageToken,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler'
import type { Request } from 'express'

import { requestContext } from '../context/request-context'
import { GlobalErrorCode } from '../errors/error-code'
import { getClientInfo } from '../utils/client-info'

@Injectable()
export class TenantThrottlerGuard extends ThrottlerGuard {
  private readonly enabled: boolean

  constructor(
    @Inject(getOptionsToken())
    options: ThrottlerModuleOptions,
    @Inject(getStorageToken())
    storageService: ThrottlerStorage,
    reflector: Reflector,
    configService: ConfigService,
  ) {
    super(options, storageService, reflector)
    this.enabled = configService.get<boolean>('throttle.enabled') ?? true
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.enabled)
      return true
    return super.canActivate(context)
  }

  /** 已认证请求按生效租户隔离限流（防止单租户打满全站），未认证公开接口按客户端 IP 限流 */
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const tenantId = requestContext.tenantId
    if (tenantId)
      return Promise.resolve(`tenant:${tenantId}`)
    const client = getClientInfo(req as unknown as Request)
    return Promise.resolve(`ip:${client.ip ?? 'unknown'}`)
  }

  protected override throwThrottlingException(): Promise<void> {
    throw new HttpException(GlobalErrorCode.TOO_MANY_REQUESTS.message, HttpStatus.TOO_MANY_REQUESTS)
  }
}
