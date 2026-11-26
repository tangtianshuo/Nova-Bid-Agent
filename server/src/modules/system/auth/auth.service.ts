/*
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 认证服务：登录发 token（无状态 JWT，ADR-003）、用户存在性校验、权限信息下发、登录/登出日志埋点
 */
import { Inject, Injectable, Logger, Optional } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import * as bcrypt from 'bcryptjs'
import type { Repository } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import type { AuthUser } from '../../../common/decorators/current-user.decorator'
import type { ErrorCode } from '../../../common/errors/error-code'
import { businessError } from '../../../common/exceptions/business-error'
import { TENANT_RESOLVER, type ITenantResolver } from '../../../common/interfaces/tenant-resolver.interface'
import { AuthCacheService } from '../../../common/redis/auth-cache.service'
import type { ClientInfo } from '../../../common/utils/client-info'
import { LoginLogEntity } from '../entities/login-log.entity'
import { UserEntity } from '../entities/user.entity'
import { SystemErrorCode } from '../error-codes'
import { LoginLogService } from '../login-log/login-log.service'
import { PermissionService } from '../permission.service'
import { BCRYPT_COST, LOGIN_LOG_TYPE_LOGIN, LOGIN_LOG_TYPE_LOGOUT } from '../system.constants'
import type { PermissionInfoVo } from './dto/permission-info.dto'

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly jwtService: JwtService,
    private readonly permissionService: PermissionService,
    private readonly loginLogService: LoginLogService,
    @Optional()
    @Inject(TENANT_RESOLVER)
    private readonly tenantResolver?: ITenantResolver,
    @Optional()
    private readonly authCache?: AuthCacheService,
  ) {}

  /** 登录：全局唯一账号校验口令与所属租户启用态后签发 JWT；登录日志在请求线程显式填 tenantId */
  async login(username: string, password: string, client: ClientInfo): Promise<{ token: string }> {
    const user = await this.userRepository.findOne({ where: { username } })
    if (!user || !bcrypt.compareSync(password, user.password)) {
      // 失败路径：userId 与 tenantId 无法确定或不宜回填，统一记 null
      this.recordLoginLog(LOGIN_LOG_TYPE_LOGIN, null, null, username, client, SystemErrorCode.AUTH_LOGIN_FAILED)
      throw businessError(SystemErrorCode.AUTH_LOGIN_FAILED.message, {
        code: SystemErrorCode.AUTH_LOGIN_FAILED,
      })
    }
    const tenantId = user.tenantId ?? PLATFORM_TENANT_ID
    if (this.tenantResolver) {
      const tenant = await this.tenantResolver.findById(tenantId)
      if (!tenant?.status) {
        // 租户停用统一返回「账号或密码不正确」防止枚举（设计 §7.5）
        this.recordLoginLog(LOGIN_LOG_TYPE_LOGIN, tenantId, user.id, username, client, SystemErrorCode.AUTH_LOGIN_FAILED)
        throw businessError(SystemErrorCode.AUTH_LOGIN_FAILED.message, {
          code: SystemErrorCode.AUTH_LOGIN_FAILED,
        })
      }
    }
    if (!user.status) {
      this.recordLoginLog(LOGIN_LOG_TYPE_LOGIN, tenantId, user.id, username, client, SystemErrorCode.AUTH_LOGIN_DISABLED)
      throw businessError(SystemErrorCode.AUTH_LOGIN_DISABLED.message, {
        code: SystemErrorCode.AUTH_LOGIN_DISABLED,
      })
    }
    // payload 只放身份标识（不放 tenantId，避免换租户/停用后陈旧 claim 双源）
    const token = await this.jwtService.signAsync({ sub: user.id, username: user.username })
    this.recordLoginLog(LOGIN_LOG_TYPE_LOGIN, tenantId, user.id, username, client)
    return { token }
  }

  /** 登出：无状态 JWT 无服务端态可清（前端清令牌承担），仅记录登出日志（logType 20） */
  logout(user: AuthUser, client: ClientInfo): void {
    this.recordLoginLog(LOGIN_LOG_TYPE_LOGOUT, user.tenantId ?? null, user.id, user.username, client)
  }

  /** 修改密码：验旧设新（个人中心自助）；成功后由前端清令牌重新登录（其他设备存量 token 至多存续签发有效期） */
  async changePassword(userId: string, oldPassword: string, newPassword: string): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: userId } })
    if (!user)
      throw businessError(SystemErrorCode.USER_NOT_EXISTS.message, { code: SystemErrorCode.USER_NOT_EXISTS })
    if (!bcrypt.compareSync(oldPassword, user.password))
      throw businessError(SystemErrorCode.AUTH_OLD_PASSWORD_MISMATCH.message, {
        code: SystemErrorCode.AUTH_OLD_PASSWORD_MISMATCH,
      })
    if (oldPassword === newPassword)
      throw businessError(SystemErrorCode.AUTH_PASSWORD_SAME.message, { code: SystemErrorCode.AUTH_PASSWORD_SAME })
    user.password = await bcrypt.hash(newPassword, BCRYPT_COST)
    await this.userRepository.save(user)
  }

  /** 按有效 token 中的用户 id 查启用用户：支持 Redis 短期热缓存 + 变更即时失效（ADR-003 / ADR-102） */
  async getActiveUserById(id: string): Promise<UserEntity | null> {
    if (this.authCache) {
      const cached = await this.authCache.getActiveUser(id)
      if (cached !== undefined) {
        if (!cached)
          return null
        return Object.assign(new UserEntity(), cached)
      }
    }
    const user = await this.userRepository.findOne({ where: { id } })
    const active = user?.status ? user : null
    if (this.authCache) {
      await this.authCache.setActiveUser(
        id,
        active
          ? {
              id: active.id,
              username: active.username,
              nickname: active.nickname,
              status: active.status,
              tenantId: active.tenantId ?? PLATFORM_TENANT_ID,
              deptId: active.deptId ?? null,
            }
          : null,
      )
    }
    return active
  }

  /** 权限信息：前端守卫登录后一次拉齐（用户 + 角色 + 权限集合 + 当前生效租户与平台管理员标记） */
  async getPermissionInfo(userId: string, activeTenantId?: string): Promise<PermissionInfoVo> {
    const user = await this.userRepository.findOne({ where: { id: userId } })
    if (!user)
      throw businessError(SystemErrorCode.USER_NOT_EXISTS.message, { code: SystemErrorCode.USER_NOT_EXISTS })
    const userTenantId = user.tenantId ?? PLATFORM_TENANT_ID
    const effectiveTenantId = activeTenantId ?? userTenantId
    const [roles, permissions, tenant] = await Promise.all([
      this.permissionService.getUserRoleCodes(userId, userTenantId),
      this.permissionService.getUserPermissionCodes(userId, userTenantId),
      this.tenantResolver ? this.tenantResolver.findById(effectiveTenantId) : Promise.resolve(null),
    ])
    const isPlatformAdmin = userTenantId === PLATFORM_TENANT_ID
    return {
      user: { id: user.id, username: user.username, nickname: user.nickname },
      roles,
      permissions,
      ...(tenant
        ? {
            tenant: {
              id: tenant.id,
              code: tenant.code,
              name: tenant.name,
              tenantType: tenant.tenantType,
              isPlatform: tenant.isPlatform,
            },
          }
        : {}),
      isPlatformAdmin,
    }
  }

  /**
   * 组装并异步入库一条登录日志：任何失败仅告警，**不阻断登录 / 登出主链路**。
   * 必须在请求线程显式赋 tenantId（AsyncTaskQueue 任务体禁止读 ALS）。
   */
  private recordLoginLog(
    logType: number,
    tenantId: string | null,
    userId: string | null,
    username: string,
    client: ClientInfo,
    errorCode?: ErrorCode,
  ): void {
    try {
      const entity = new LoginLogEntity()
      entity.tenantId = tenantId
      entity.logType = logType
      entity.userId = userId
      entity.username = username
      entity.ip = client.ip
      entity.userAgent = client.userAgent
      entity.resultCode = errorCode?.code ?? 0
      entity.resultMsg = errorCode?.message ?? null
      entity.loginTime = new Date()
      this.loginLogService.record(entity)
    }
    catch (err) {
      this.logger.warn(`登录日志组装失败：${(err as Error)?.message ?? err}`)
    }
  }
}
