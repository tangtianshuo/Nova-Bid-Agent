/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 全局配额守卫：拦截 @Quota('users' | 'depts') 写接口，校验目标租户人数（含停用）与部门上限
 */
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { InjectRepository } from '@nestjs/typeorm'
import type { Request } from 'express'
import type { Repository } from 'typeorm'

import { PLATFORM_TENANT_ID, type QuotaResource } from '../../../common/constants/tenant.constants'
import { REQUEST_USER_KEY, type AuthUser } from '../../../common/decorators/current-user.decorator'
import { QUOTA_RESOURCE_KEY } from '../../../common/decorators/quota.decorator'
import { businessError } from '../../../common/exceptions/business-error'
import { DeptEntity } from '../../system/entities/dept.entity'
import { UserEntity } from '../../system/entities/user.entity'
import { SubscriptionEntity } from '../entities/subscription.entity'
import { TenantEntity } from '../entities/tenant.entity'
import { TenantErrorCode } from '../error-codes'

@Injectable()
export class QuotaGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(TenantEntity)
    private readonly tenantRepository: Repository<TenantEntity>,
    @InjectRepository(SubscriptionEntity)
    private readonly subscriptionRepository: Repository<SubscriptionEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepository: Repository<DeptEntity>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const resource = this.reflector.getAllAndOverride<QuotaResource | undefined>(QUOTA_RESOURCE_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (!resource)
      return true

    const request = context.switchToHttp().getRequest<Request & Record<string, unknown>>()
    const user = request[REQUEST_USER_KEY] as AuthUser | undefined
    if (!user)
      return true

    // 平台租户自身操作不限配额；平台管理员切入具体业务租户（X-Tenant-Id）时仍校验目标租户配额
    const tenantId = user.tenantId
    if (!tenantId || tenantId === PLATFORM_TENANT_ID)
      return true

    const [tenant, sub] = await Promise.all([
      this.tenantRepository.findOne({ where: { id: tenantId } }),
      this.subscriptionRepository.findOne({ where: { tenantId } }),
    ])

    if (resource === 'users') {
      const currentUsers = await this.userRepository.count({ where: { tenantId } })
      // 个人租户固定上限 1 人（升级为企业租户后按套餐 maxUsers 放开）
      if (tenant?.tenantType === 'personal' && currentUsers >= 1)
        throw businessError('个人租户仅限 1 名成员，请升级为企业租户后再添加成员', {
          code: TenantErrorCode.QUOTA_EXCEEDED,
        })
      const maxUsers = sub?.quotasSnapshot?.maxUsers ?? -1
      if (maxUsers >= 0 && currentUsers >= maxUsers)
        throw businessError(`当前套餐最多支持 ${maxUsers} 名成员，已达配额上限`, {
          code: TenantErrorCode.QUOTA_EXCEEDED,
        })
    }

    if (resource === 'depts') {
      const maxDepts = sub?.quotasSnapshot?.maxDepts ?? -1
      if (maxDepts >= 0) {
        const currentDepts = await this.deptRepository.count({ where: { tenantId } })
        if (currentDepts >= maxDepts)
          throw businessError(`当前套餐最多支持 ${maxDepts} 个部门，已达配额上限`, {
            code: TenantErrorCode.QUOTA_EXCEEDED,
          })
      }
    }

    return true
  }
}
