/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户管理服务：实现 ITenantResolver 端口、租户 CRUD、初始化预设角色与免费套餐、个人租户原地升级企业
 */
import { Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import * as bcrypt from 'bcryptjs'
import { In, Like } from 'typeorm'
import type { EntityManager, FindOptionsWhere, Repository } from 'typeorm'

import type {
  TenantAiConfigDto,
  TenantAiConfigTestVo,
  TenantAiConfigVo,
  TenantCreateDto,
  TenantPageDto,
  TenantSimpleVo,
  TenantUpdateDto,
  TenantVo,
  UpgradeEnterpriseDto,
} from './dto/tenant.dto'
import {
  PLATFORM_TENANT_ID,
  TENANT_ADMIN_ROLE_CODE,
  TENANT_MEMBER_ROLE_CODE,
} from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import type { ITenantResolver, ResolvedTenant } from '../../../common/interfaces/tenant-resolver.interface'
import { AuthCacheService } from '../../../common/redis/auth-cache.service'
import { RolePermissionEntity } from '../../system/entities/role-permission.entity'
import { RoleEntity } from '../../system/entities/role.entity'
import { UserRoleEntity } from '../../system/entities/user-role.entity'
import { UserEntity } from '../../system/entities/user.entity'
import { SystemErrorCode } from '../../system/error-codes'
import { PermissionRegistry } from '../../system/permissions'
import { BCRYPT_COST } from '../../system/system.constants'
import { TenantConfigService } from '../config/tenant-config.service'
import { CreditAccountEntity } from '../entities/credit-account.entity'
import { PlanEntity } from '../entities/plan.entity'
import { SubscriptionEntity } from '../entities/subscription.entity'
import { TenantEntity } from '../entities/tenant.entity'
import { TenantErrorCode } from '../error-codes'
import { SubscriptionService } from '../subscription/subscription.service'
import { FREE_PLAN_CODE, PLAN_FREE_ID } from '../tenant.constants'

@Injectable()
export class TenantService implements ITenantResolver {
  constructor(
    @InjectRepository(TenantEntity)
    private readonly tenantRepository: Repository<TenantEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(SubscriptionEntity)
    private readonly subscriptionRepository: Repository<SubscriptionEntity>,
    @InjectRepository(CreditAccountEntity)
    private readonly creditAccountRepository: Repository<CreditAccountEntity>,
    private readonly permissionRegistry: PermissionRegistry,
    private readonly subscriptionService: SubscriptionService,
    @Optional()
    private readonly authCache?: AuthCacheService,
    @Optional()
    private readonly tenantConfigService?: TenantConfigService,
  ) {}

  /** 实现 ITenantResolver 端口：供 JwtAuthGuard 与 AuthService 按 id 查询租户基础态（支持热缓存 + 变更失效） */
  async findById(id: string): Promise<ResolvedTenant | null> {
    if (this.authCache) {
      const cached = await this.authCache.getTenant(id)
      if (cached !== undefined)
        return cached
    }
    const tenant = await this.tenantRepository.findOne({ where: { id } })
    const resolved: ResolvedTenant | null = tenant
      ? {
          id: tenant.id,
          code: tenant.code,
          name: tenant.name,
          tenantType: tenant.tenantType,
          status: tenant.status,
          isPlatform: tenant.isPlatform,
        }
      : null
    if (this.authCache)
      await this.authCache.setTenant(id, resolved)
    return resolved
  }

  /** 租户分页（聚合当前套餐、到期时间、用户数、共享积分总余额） */
  async getPage(dto: TenantPageDto): Promise<PageResult<TenantVo>> {
    const where: FindOptionsWhere<TenantEntity> = {}
    if (dto.name !== undefined && dto.name !== '')
      where.name = Like(`%${dto.name}%`)
    if (dto.code !== undefined && dto.code !== '')
      where.code = Like(`%${dto.code}%`)
    if (dto.tenantType !== undefined)
      where.tenantType = dto.tenantType
    if (dto.status !== undefined)
      where.status = dto.status
    const [list, total] = await this.tenantRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { isPlatform: 'DESC', createTime: 'DESC' },
    })
    return { list: await this.decorateList(list), total }
  }

  /** 启用租户下拉列表（平台管理员顶栏切换器使用） */
  async listEnabled(): Promise<TenantSimpleVo[]> {
    const list = await this.tenantRepository.find({
      where: { status: true },
      order: { isPlatform: 'DESC', createTime: 'ASC' },
    })
    return list.map(tenant => ({
      id: tenant.id,
      code: tenant.code,
      name: tenant.name,
      tenantType: tenant.tenantType,
      isPlatform: tenant.isPlatform,
    }))
  }

  /**
   * 平台代开租户：
   * 事务内创建租户 + 预设 tenant_admin/member 角色 + 永久免费套餐 + 积分账本；
   * 若传入 adminUsername 则同步创建初始管理员并绑定 tenant_admin 角色。
   */
  async create(dto: TenantCreateDto): Promise<string> {
    const duplicated = await this.tenantRepository.findOne({ where: { code: dto.code } })
    if (duplicated)
      throw businessError(TenantErrorCode.TENANT_CODE_DUPLICATE.message, {
        code: TenantErrorCode.TENANT_CODE_DUPLICATE,
      })
    if (dto.adminUsername) {
      const existedUser = await this.userRepository.findOne({ where: { username: dto.adminUsername } })
      if (existedUser)
        throw businessError(SystemErrorCode.USER_USERNAME_DUPLICATE.message, {
          code: SystemErrorCode.USER_USERNAME_DUPLICATE,
        })
    }

    return this.tenantRepository.manager.transaction(async (manager) => {
      const tenant = await manager.save(
        TenantEntity,
        manager.create(TenantEntity, {
          code: dto.code,
          name: dto.name,
          tenantType: dto.tenantType ?? 'enterprise',
          status: true,
          isPlatform: false,
          contactName: dto.contactName ?? null,
          contactPhone: dto.contactPhone ?? null,
          contactEmail: dto.contactEmail ?? null,
          remark: dto.remark ?? null,
        }),
      )

      const { adminRole } = await this.initializeTenantInTransaction(manager, tenant)

      if (dto.adminUsername) {
        const password = await bcrypt.hash(dto.adminPassword ?? 'admin123', BCRYPT_COST)
        const adminUser = await manager.save(
          UserEntity,
          manager.create(UserEntity, {
            tenantId: tenant.id,
            username: dto.adminUsername,
            email: dto.contactEmail ?? null,
            nickname: dto.contactName ?? dto.adminUsername,
            password,
            deptId: null,
            status: true,
          }),
        )
        await manager.insert(UserRoleEntity, { userId: adminUser.id, roleId: adminRole.id })
      }

      return tenant.id
    })
  }

  /** 更新租户（编码不可改；平台租户禁止停用） */
  async update(dto: TenantUpdateDto): Promise<void> {
    const tenant = await this.getExistsTenant(dto.id)
    if (tenant.isPlatform && dto.status === false)
      throw businessError(TenantErrorCode.TENANT_PLATFORM_FORBIDDEN.message, {
        code: TenantErrorCode.TENANT_PLATFORM_FORBIDDEN,
      })
    tenant.name = dto.name
    if (dto.tenantType !== undefined && !tenant.isPlatform)
      tenant.tenantType = dto.tenantType
    tenant.status = dto.status
    tenant.contactName = dto.contactName ?? null
    tenant.contactPhone = dto.contactPhone ?? null
    tenant.contactEmail = dto.contactEmail ?? null
    tenant.remark = dto.remark ?? null
    await this.tenantRepository.save(tenant)
    await this.authCache?.invalidateTenant(tenant.id)
  }

  /** 软删空租户（平台租户禁删；存在未删除用户时只允许停用，禁止删除） */
  async remove(id: string): Promise<void> {
    const tenant = await this.getExistsTenant(id)
    if (tenant.isPlatform || tenant.id === PLATFORM_TENANT_ID)
      throw businessError(TenantErrorCode.TENANT_PLATFORM_FORBIDDEN.message, {
        code: TenantErrorCode.TENANT_PLATFORM_FORBIDDEN,
      })
    const userCount = await this.userRepository.count({ where: { tenantId: tenant.id } })
    if (userCount > 0)
      throw businessError(TenantErrorCode.TENANT_HAS_USERS.message, {
        code: TenantErrorCode.TENANT_HAS_USERS,
      })
    await this.tenantRepository.softRemove(tenant)
    await this.authCache?.invalidateTenant(tenant.id)
  }

  /**
   * 个人租户原地升级为企业租户（保留原数据与成员，升级套餐后即可放开人数上限）。
   */
  async upgradeToEnterprise(
    dto: UpgradeEnterpriseDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<TenantVo> {
    const tenant = await this.getExistsTenant(tenantId)
    if (tenant.isPlatform)
      throw businessError(TenantErrorCode.TENANT_PLATFORM_FORBIDDEN.message, {
        code: TenantErrorCode.TENANT_PLATFORM_FORBIDDEN,
      })
    if (tenant.tenantType === 'enterprise')
      throw businessError(TenantErrorCode.TENANT_ALREADY_ENTERPRISE.message, {
        code: TenantErrorCode.TENANT_ALREADY_ENTERPRISE,
      })
    tenant.tenantType = 'enterprise'
    if (dto.name && dto.name.trim() !== '')
      tenant.name = dto.name.trim()
    const saved = await this.tenantRepository.save(tenant)
    await this.authCache?.invalidateTenant(saved.id)
    return this.toVo(saved)
  }

  /**
   * 事务内初始化新租户资源（注册与平台代开共用）：
   * 1. 创建租户预设角色 tenant_admin（授予全部非 platformOnly 权限）与 member；
   * 2. 绑定永久免费套餐并初始化双池积分账户与首月免费积分。
   */
  async initializeTenantInTransaction(
    manager: EntityManager,
    tenant: TenantEntity,
  ): Promise<{ adminRole: RoleEntity, memberRole: RoleEntity }> {
    const adminRole = await manager.save(
      RoleEntity,
      manager.create(RoleEntity, {
        tenantId: tenant.id,
        name: '租户管理员',
        code: TENANT_ADMIN_ROLE_CODE,
        sort: 1,
        status: true,
        remark: '租户内置管理员角色，拥有本租户全部非平台专属权限',
      }),
    )
    const memberRole = await manager.save(
      RoleEntity,
      manager.create(RoleEntity, {
        tenantId: tenant.id,
        name: '普通成员',
        code: TENANT_MEMBER_ROLE_CODE,
        sort: 2,
        status: true,
        remark: '租户默认成员角色',
      }),
    )

    const tenantPermCodes = this.permissionRegistry.tenantCodes()
    if (tenantPermCodes.length > 0) {
      await manager.insert(
        RolePermissionEntity,
        tenantPermCodes.map(permission => ({ roleId: adminRole.id, permission })),
      )
    }

    // 绑定永久免费套餐（优先按固定 id 查，再按编码兜底）
    const freePlan = await manager.findOne(PlanEntity, { where: { id: PLAN_FREE_ID } })
      ?? await manager.findOne(PlanEntity, { where: { code: FREE_PLAN_CODE } })
    if (freePlan) {
      await this.subscriptionService.activateOrRenewInTransaction(manager, {
        tenantId: tenant.id,
        plan: freePlan,
        now: new Date(),
        idempotencyKey: `init:${tenant.id}`,
        allowDowngrade: false,
      })
    }

    return { adminRole, memberRole }
  }

  private async getExistsTenant(id: string): Promise<TenantEntity> {
    const tenant = await this.tenantRepository.findOne({ where: { id } })
    if (!tenant)
      throw businessError(TenantErrorCode.TENANT_NOT_EXISTS.message, {
        code: TenantErrorCode.TENANT_NOT_EXISTS,
      })
    return tenant
  }

  /** 获取指定租户的平台级 AI 网关 / New-API 多模态配置（API Key 仅返回脱敏摘要） */
  async getAiConfig(tenantId: string): Promise<TenantAiConfigVo> {
    await this.getExistsTenant(tenantId)
    const raw = await this.readGatewayConfig(tenantId)
    return this.toAiConfigVo(tenantId, raw)
  }

  /** 平台管理员配置指定租户的 AI 网关 / New-API 多模态密钥（AES-256-GCM 加密落库） */
  async saveAiConfig(tenantId: string, dto: TenantAiConfigDto): Promise<TenantAiConfigVo> {
    await this.getExistsTenant(tenantId)
    if (!this.tenantConfigService)
      throw businessError('租户配置服务不可用')

    const existing = await this.readGatewayConfig(tenantId)

    const nextApiKey = dto.clearApiKey
      ? ''
      : (dto.apiKey?.trim() ? dto.apiKey.trim() : (existing?.apiKey ?? ''))
    const nextImageApiKey = dto.clearImageApiKey
      ? ''
      : (dto.imageApiKey?.trim() ? dto.imageApiKey.trim() : (existing?.imageApiKey ?? ''))
    const nextEmbeddingApiKey = dto.clearEmbeddingApiKey
      ? ''
      : (dto.embeddingApiKey?.trim() ? dto.embeddingApiKey.trim() : (existing?.embeddingApiKey ?? ''))

    const nextValue = {
      baseUrl: dto.baseUrl !== undefined ? dto.baseUrl.trim() : (existing?.baseUrl ?? ''),
      apiKey: nextApiKey,
      model: dto.model !== undefined ? dto.model.trim() : (existing?.model ?? ''),
      reasoningModel: dto.reasoningModel !== undefined ? dto.reasoningModel.trim() : (existing?.reasoningModel ?? ''),
      imageModel: dto.imageModel !== undefined ? dto.imageModel.trim() : (existing?.imageModel ?? ''),
      imageSize: dto.imageSize !== undefined ? dto.imageSize.trim() : (existing?.imageSize ?? ''),
      imageBaseUrl: dto.imageBaseUrl !== undefined ? dto.imageBaseUrl.trim() : (existing?.imageBaseUrl ?? ''),
      imageApiKey: nextImageApiKey,
      embeddingModel: dto.embeddingModel !== undefined ? dto.embeddingModel.trim() : (existing?.embeddingModel ?? ''),
      embeddingBaseUrl: dto.embeddingBaseUrl !== undefined ? dto.embeddingBaseUrl.trim() : (existing?.embeddingBaseUrl ?? ''),
      embeddingApiKey: nextEmbeddingApiKey,
    }

    await this.tenantConfigService.upsert(
      {
        configKey: 'ai.llm.gateway',
        configValue: nextValue,
        isSecret: true,
        remark: '平台管理员配置的多模态 AI 网关（New-API / OpenAI 兼容）',
      },
      tenantId,
    )

    return this.toAiConfigVo(tenantId, nextValue)
  }

  /** 测试指定租户 AI 网关连通性（支持传入未保存草稿直接探测） */
  async testAiConfig(tenantId: string, dto?: TenantAiConfigDto): Promise<TenantAiConfigTestVo> {
    await this.getExistsTenant(tenantId)
    const existing = await this.readGatewayConfig(tenantId)
    const pickNonEmpty = (...vals: (string | undefined)[]): string => {
      for (const v of vals) {
        const t = v?.trim()
        if (t && t.length > 0)
          return t
      }
      return ''
    }
    const baseUrl = pickNonEmpty(dto?.baseUrl, existing?.baseUrl, process.env.OPENAI_BASE_URL, 'https://api.openai.com/v1').replace(/\/$/, '')
    const apiKey = dto?.clearApiKey
      ? ''
      : pickNonEmpty(dto?.apiKey, existing?.apiKey, process.env.OPENAI_API_KEY)

    const startedAt = Date.now()
    if (!apiKey) {
      return {
        ok: true,
        mode: 'mock',
        latencyMs: Date.now() - startedAt,
        message: '当前未配置 API Key，系统将使用本地确定性 Mock 降级模式运行',
      }
    }

    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8000)
      const resp = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      })
      clearTimeout(timer)
      const latencyMs = Date.now() - startedAt
      if (!resp.ok) {
        return {
          ok: false,
          mode: 'live',
          latencyMs,
          message: `网关响应异常（HTTP ${resp.status}），请检查 Base URL 或 API Key`,
        }
      }
      const json = await resp.json().catch(() => ({})) as { data?: unknown[] }
      const modelsCount = Array.isArray(json.data) ? json.data.length : undefined
      return {
        ok: true,
        mode: 'live',
        latencyMs,
        modelsCount,
        message: modelsCount !== undefined
          ? `连通成功（${latencyMs}ms），检测到 ${modelsCount} 个可用模型`
          : `连通成功（${latencyMs}ms）`,
      }
    }
    catch (err) {
      return {
        ok: false,
        mode: 'live',
        latencyMs: Date.now() - startedAt,
        message: `无法连接网关：${(err as Error).message}`,
      }
    }
  }

  private async readGatewayConfig(tenantId: string): Promise<{
    baseUrl?: string
    apiKey?: string
    model?: string
    reasoningModel?: string
    imageModel?: string
    imageSize?: string
    imageBaseUrl?: string
    imageApiKey?: string
    embeddingModel?: string
    embeddingBaseUrl?: string
    embeddingApiKey?: string
  } | null> {
    return (await this.tenantConfigService
      ?.getDecryptedValue<{
      baseUrl?: string
      apiKey?: string
      model?: string
      reasoningModel?: string
      imageModel?: string
      imageSize?: string
      imageBaseUrl?: string
      imageApiKey?: string
      embeddingModel?: string
      embeddingBaseUrl?: string
      embeddingApiKey?: string
    }>(tenantId, 'ai.llm.gateway')
      .catch(() => null)) ?? null
  }

  private toAiConfigVo(
    tenantId: string,
    raw: {
      baseUrl?: string
      apiKey?: string
      model?: string
      reasoningModel?: string
      imageModel?: string
      imageSize?: string
      imageBaseUrl?: string
      imageApiKey?: string
      embeddingModel?: string
      embeddingBaseUrl?: string
      embeddingApiKey?: string
    } | null,
  ): TenantAiConfigVo {
    const apiKey = raw?.apiKey?.trim() ?? ''
    const imageApiKey = raw?.imageApiKey?.trim() ?? ''
    const embeddingApiKey = raw?.embeddingApiKey?.trim() ?? ''
    return {
      tenantId,
      baseUrl: raw?.baseUrl ?? '',
      model: raw?.model ?? '',
      reasoningModel: raw?.reasoningModel ?? '',
      hasApiKey: apiKey.length > 0,
      maskedApiKey: apiKey ? this.maskApiKey(apiKey) : '',
      imageModel: raw?.imageModel ?? '',
      imageSize: raw?.imageSize ?? '',
      imageBaseUrl: raw?.imageBaseUrl ?? '',
      hasImageApiKey: imageApiKey.length > 0,
      maskedImageApiKey: imageApiKey ? this.maskApiKey(imageApiKey) : '',
      embeddingModel: raw?.embeddingModel ?? '',
      embeddingBaseUrl: raw?.embeddingBaseUrl ?? '',
      hasEmbeddingApiKey: embeddingApiKey.length > 0,
      maskedEmbeddingApiKey: embeddingApiKey ? this.maskApiKey(embeddingApiKey) : '',
    }
  }

  private maskApiKey(key: string): string {
    if (key.length <= 8)
      return '****'
    return `${key.slice(0, 4)}****${key.slice(-4)}`
  }

  private async decorateList(list: TenantEntity[]): Promise<TenantVo[]> {
    if (list.length === 0)
      return []
    const ids = list.map(t => t.id)
    const [subs, accounts, userCounts] = await Promise.all([
      this.subscriptionRepository.find({ where: { tenantId: In(ids) } }),
      this.creditAccountRepository.find({ where: { tenantId: In(ids) } }),
      this.userRepository
        .createQueryBuilder('u')
        .select('u.tenant_id', 'tenantId')
        .addSelect('COUNT(*)', 'cnt')
        .where('u.tenant_id IN (:...ids)', { ids })
        .groupBy('u.tenant_id')
        .getRawMany<{ tenantId: string, cnt: string }>(),
    ])
    const subMap = new Map(subs.map(s => [s.tenantId, s]))
    const accountMap = new Map(accounts.map(a => [a.tenantId, a]))
    const userCountMap = new Map(userCounts.map(r => [r.tenantId, Number(r.cnt)]))

    return list.map((tenant) => {
      const sub = subMap.get(tenant.id)
      const acc = accountMap.get(tenant.id)
      return {
        ...this.toVo(tenant),
        planName: sub?.planName ?? null,
        expireAt: sub?.expireAt ?? null,
        userCount: userCountMap.get(tenant.id) ?? 0,
        creditBalance: acc ? acc.periodBalance + acc.bonusBalance : 0,
      }
    })
  }

  private toVo(tenant: TenantEntity): TenantVo {
    return {
      id: tenant.id,
      code: tenant.code,
      name: tenant.name,
      tenantType: tenant.tenantType,
      status: tenant.status,
      isPlatform: tenant.isPlatform,
      contactName: tenant.contactName,
      contactPhone: tenant.contactPhone,
      contactEmail: tenant.contactEmail,
      remark: tenant.remark,
      createTime: tenant.createTime,
    }
  }
}
