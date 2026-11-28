/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户自助注册服务：邮箱验证码签发与校验（IP/邮箱频率限制，开发态日志兜底）+ 事务内创建租户/管理员/免费套餐与积分账户
 */
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import * as bcrypt from 'bcryptjs'
import { randomBytes, randomInt } from 'node:crypto'
import type { Repository } from 'typeorm'

import type { RegisterTenantDto, RegisterTenantVo, SendEmailCodeDto } from './dto/register.dto'
import { businessError } from '../../../common/exceptions/business-error'
import { UserRoleEntity } from '../../system/entities/user-role.entity'
import { UserEntity } from '../../system/entities/user.entity'
import { SystemErrorCode } from '../../system/error-codes'
import { BCRYPT_COST } from '../../system/system.constants'
import { TenantEntity } from '../entities/tenant.entity'
import { TenantErrorCode } from '../error-codes'
import { TenantService } from '../tenant/tenant.service'
import { EMAIL_CODE_COOLDOWN_MS, EMAIL_CODE_TTL_MS } from '../tenant.constants'

interface EmailCodeRecord {
  code: string
  expiresAt: number
  sentAt: number
}

/** 单 IP 每小时最大注册/发码次数 */
const IP_WINDOW_MS = 60 * 60 * 1000
const IP_MAX_ATTEMPTS = 20

@Injectable()
export class RegisterService {
  private readonly logger = new Logger(RegisterService.name)
  /** 邮箱验证码内存存储（单体部署适用；多实例部署时可切换 Redis） */
  private readonly emailCodes = new Map<string, EmailCodeRecord>()
  /** IP 频率限制滑动窗口记录 */
  private readonly ipAttempts = new Map<string, number[]>()

  constructor(
    @InjectRepository(TenantEntity)
    private readonly tenantRepository: Repository<TenantEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly tenantService: TenantService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * 发送注册邮箱验证码（IP + 邮箱双重限流）：
   * - 生产环境接入邮件服务商时替换为 SMTP 发送；
   * - 非生产环境在服务端日志输出验证码，便于联调与自动化测试。
   */
  sendEmailCode(dto: SendEmailCodeDto, clientIp: string | null): { devCode?: string } {
    const email = dto.email.trim().toLowerCase()
    const now = Date.now()
    this.assertIpRateLimit(clientIp, now)

    const existed = this.emailCodes.get(email)
    if (existed && now - existed.sentAt < EMAIL_CODE_COOLDOWN_MS)
      throw businessError(TenantErrorCode.REGISTER_RATE_LIMITED.message, {
        code: TenantErrorCode.REGISTER_RATE_LIMITED,
      })

    const code = String(randomInt(100000, 1000000))
    this.emailCodes.set(email, {
      code,
      sentAt: now,
      expiresAt: now + EMAIL_CODE_TTL_MS,
    })

    const env = this.configService.get<string>('env') ?? 'development'
    const exposeDevCode = env !== 'production' || process.env.REGISTER_DEV_CODE_ENABLED === 'true'
    this.logger.log(`注册邮箱验证码已签发：email=${email}，code=${exposeDevCode ? code : '******'}`)
    // 非生产环境（或本地联调显式开启 REGISTER_DEV_CODE_ENABLED=true）返回 devCode 方便联调与测试；生产环境不返回
    return exposeDevCode ? { devCode: code } : {}
  }

  /**
   * 租户自助注册：
   * 1. 校验 IP 频控与邮箱验证码；
   * 2. 全局唯一用户名查重；
   * 3. 事务内创建租户 + 预设角色 + 永久免费套餐 + 双池积分账户 + 首个管理员账号并签发 JWT。
   */
  async register(dto: RegisterTenantDto, clientIp: string | null): Promise<RegisterTenantVo> {
    const email = dto.email.trim().toLowerCase()
    const now = Date.now()
    this.assertIpRateLimit(clientIp, now)
    this.verifyEmailCode(email, dto.emailCode, now)

    const duplicatedUser = await this.userRepository.findOne({ where: { username: dto.username } })
    if (duplicatedUser)
      throw businessError(SystemErrorCode.USER_USERNAME_DUPLICATE.message, {
        code: SystemErrorCode.USER_USERNAME_DUPLICATE,
      })

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST)
    const tenantCode = this.generateTenantCode(dto.tenantType)

    const { tenant, user } = await this.tenantRepository.manager.transaction(async (manager) => {
      const createdTenant = await manager.save(
        TenantEntity,
        manager.create(TenantEntity, {
          code: tenantCode,
          name: dto.tenantName.trim(),
          tenantType: dto.tenantType,
          status: true,
          isPlatform: false,
          contactName: dto.username,
          contactPhone: null,
          contactEmail: email,
          remark: '用户自助注册',
        }),
      )

      const { adminRole } = await this.tenantService.initializeTenantInTransaction(manager, createdTenant)

      const createdUser = await manager.save(
        UserEntity,
        manager.create(UserEntity, {
          tenantId: createdTenant.id,
          username: dto.username,
          email,
          nickname: dto.username,
          password: passwordHash,
          deptId: null,
          status: true,
        }),
      )
      await manager.insert(UserRoleEntity, { userId: createdUser.id, roleId: adminRole.id })

      return { tenant: createdTenant, user: createdUser }
    })

    // 注册成功后销毁一次性邮箱验证码
    this.emailCodes.delete(email)

    const token = await this.jwtService.signAsync({ sub: user.id, username: user.username })
    return { token, tenantId: tenant.id, userId: user.id }
  }

  /** 校验邮箱验证码（过期或错误统一抛 REGISTER_EMAIL_CODE_INVALID） */
  private verifyEmailCode(email: string, code: string, now: number): void {
    const record = this.emailCodes.get(email)
    if (!record || now > record.expiresAt || record.code !== code)
      throw businessError(TenantErrorCode.REGISTER_EMAIL_CODE_INVALID.message, {
        code: TenantErrorCode.REGISTER_EMAIL_CODE_INVALID,
      })
  }

  /** IP 滑动窗口频控 */
  private assertIpRateLimit(clientIp: string | null, now: number): void {
    if (!clientIp)
      return
    const history = (this.ipAttempts.get(clientIp) ?? []).filter(ts => now - ts < IP_WINDOW_MS)
    if (history.length >= IP_MAX_ATTEMPTS)
      throw businessError(TenantErrorCode.REGISTER_RATE_LIMITED.message, {
        code: TenantErrorCode.REGISTER_RATE_LIMITED,
      })
    history.push(now)
    this.ipAttempts.set(clientIp, history)
  }

  private generateTenantCode(tenantType: 'personal' | 'enterprise'): string {
    const prefix = tenantType === 'personal' ? 'per' : 'ent'
    return `${prefix}_${randomBytes(4).toString('hex')}`
  }
}
