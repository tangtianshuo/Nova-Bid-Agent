/*
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 全局 JWT 认证守卫：@Public 豁免 → 解析 Bearer token → 用户存在性校验（ADR-003）→ 激活审计上下文
 */
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import type { Request } from 'express'

import { PLATFORM_TENANT_ID, TENANT_ID_HEADER } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import { REQUEST_USER_KEY, type AuthUser } from '../../../common/decorators/current-user.decorator'
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator'
import { businessError } from '../../../common/exceptions/business-error'
import {
  TENANT_RESOLVER,
  type ITenantResolver,
  type ResolvedTenant,
} from '../../../common/interfaces/tenant-resolver.interface'
import { AuthService } from '../auth/auth.service'
import { PermissionService } from '../permission.service'

/** 跨租户查询权限串（仅平台管理员具备此权限时允许携带 X-Tenant-Id） */
const CROSS_TENANT_QUERY_PERMISSION = 'tenant:tenant:query'

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
    @Optional()
    private readonly permissionService?: PermissionService,
    @Optional()
    @Inject(TENANT_RESOLVER)
    private readonly tenantResolver?: ITenantResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // @Public 豁免（方法级优先于控制器级）：登录、注册、健康检查等对外免登录接口
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic)
      return true

    const request = context.switchToHttp().getRequest<Request & Record<string, unknown>>()

    // 解析 Authorization: Bearer <token>（ADR-003 定稿形态）
    const header = request.headers.authorization
    if (!header?.startsWith('Bearer '))
      throw new UnauthorizedException('账号未登录')
    const token = header.slice('Bearer '.length).trim()
    if (!token)
      throw new UnauthorizedException('账号未登录')

    // 验签与有效期：失败统一 401，不给探测者区分「签名错 / 过期 / 格式错」
    let payload: { sub?: string, username?: string }
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>('jwt.secret'),
      })
    }
    catch {
      throw new UnauthorizedException('登录已过期，请重新登录')
    }
    if (!payload.sub || !payload.username)
      throw new UnauthorizedException('登录状态无效')

    // 用户存在性校验（ADR-003）：禁用 / 删除的已发 token 即时失效；租户以 DB 用户记录为唯一事实源
    const user = await this.authService.getActiveUserById(payload.sub)
    if (!user)
      throw new UnauthorizedException('登录状态已失效，请重新登录')

    const userTenantId = user.tenantId ?? PLATFORM_TENANT_ID
    let userTenant: ResolvedTenant | null = null
    if (this.tenantResolver) {
      userTenant = await this.tenantResolver.findById(userTenantId)
      if (!userTenant?.status)
        throw new UnauthorizedException('所属租户已停用或不存在')
    }
    const isPlatformAdmin = userTenant ? userTenant.isPlatform : userTenantId === PLATFORM_TENANT_ID

    // 平台管理员跨租户代管：X-Tenant-Id 仅对「平台租户 + 具备 tenant:tenant:query」生效，租户用户携带一律 403
    let effectiveTenantId = userTenantId
    let effectiveTenantType = userTenant?.tenantType
    const rawTenantHeader = request.headers[TENANT_ID_HEADER]
    const headerTenantId = Array.isArray(rawTenantHeader) ? rawTenantHeader[0]?.trim() : rawTenantHeader?.trim()
    if (headerTenantId) {
      if (!isPlatformAdmin)
        throw new ForbiddenException('无权跨租户访问')
      if (this.permissionService) {
        const owned = await this.permissionService.getUserPermissionCodes(user.id, userTenantId)
        if (!owned.includes(CROSS_TENANT_QUERY_PERMISSION))
          throw new ForbiddenException('缺少跨租户查询权限')
      }
      if (headerTenantId !== userTenantId) {
        if (this.tenantResolver) {
          const targetTenant = await this.tenantResolver.findById(headerTenantId)
          if (!targetTenant?.status)
            throw businessError('目标租户不存在或已停用')
          effectiveTenantId = targetTenant.id
          effectiveTenantType = targetTenant.tenantType
        }
        else {
          effectiveTenantId = headerTenantId
        }
      }
    }

    // 激活审计与多租户上下文：后续 Repository 写入与服务查询读取此上下文
    requestContext.setUserId(user.id)
    requestContext.setTenantContext({
      tenantId: effectiveTenantId,
      userTenantId,
      isPlatformAdmin,
      tenantType: effectiveTenantType,
    })
    request[REQUEST_USER_KEY] = {
      id: user.id,
      username: user.username,
      tenantId: effectiveTenantId,
      userTenantId,
      isPlatformAdmin,
    } satisfies AuthUser
    return true
  }
}
