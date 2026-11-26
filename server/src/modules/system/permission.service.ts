/*
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 权限集合查询服务：Guard 逐请求调用，收敛 super_admin 全集与停用角色剔除语义（权限设计 §4）
 */
import { Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { FindOptionsWhere, Repository } from 'typeorm'

import { RolePermissionEntity } from './entities/role-permission.entity'
import { RoleEntity } from './entities/role.entity'
import { UserRoleEntity } from './entities/user-role.entity'
import { PermissionRegistry } from './permissions'
import { SUPER_ADMIN_ROLE_CODE } from './system.constants'
import { PLATFORM_TENANT_ID } from '../../common/constants/tenant.constants'
import { AuthCacheService } from '../../common/redis/auth-cache.service'

@Injectable()
export class PermissionService {
  constructor(
    @InjectRepository(UserRoleEntity)
    private readonly userRoleRepository: Repository<UserRoleEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepository: Repository<RoleEntity>,
    @InjectRepository(RolePermissionEntity)
    private readonly rolePermissionRepository: Repository<RolePermissionEntity>,
    private readonly registry: PermissionRegistry,
    @Optional()
    private readonly authCache?: AuthCacheService,
  ) {}

  /**
   * 查用户权限串集合：停用角色即时剔除；仅当「平台租户用户 + 持有平台租户启用 super_admin 角色」时
   * 展开注册表全集（严防租户伪造 super_admin 提权）；读取侧不过滤注册表（读写不对称）。
   */
  async getUserPermissionCodes(userId: string, userTenantId?: string): Promise<string[]> {
    const cacheTenantId = userTenantId ?? PLATFORM_TENANT_ID
    if (this.authCache) {
      const cached = await this.authCache.getUserPermissions(userId, cacheTenantId)
      if (cached !== undefined)
        return cached
    }
    const roles = await this.getUserEnabledRoles(userId, userTenantId)
    const isPlatformUser = userTenantId === undefined || userTenantId === PLATFORM_TENANT_ID
    const hasPlatformSuperAdmin = isPlatformUser && roles.some(
      role => role.code === SUPER_ADMIN_ROLE_CODE
        && (role.tenantId === undefined || role.tenantId === PLATFORM_TENANT_ID),
    )
    let result: string[]
    if (hasPlatformSuperAdmin) {
      result = this.registry.allCodes()
    }
    else if (roles.length === 0) {
      result = []
    }
    else {
      const relations = await this.rolePermissionRepository.find({
        where: { roleId: In(roles.map(role => role.id)) },
      })
      const codes = [...new Set(relations.map(relation => relation.permission))]
      // 纵深防御：非平台用户即使存在历史脏数据，也不释放 platformOnly 权限
      result = !isPlatformUser
        ? codes.filter(code => !this.registry.isPlatformOnly(code))
        : codes
    }
    if (this.authCache)
      await this.authCache.setUserPermissions(userId, cacheTenantId, result)
    return result
  }

  /** 查用户启用角色的 code 列表（get-permission-info 的 roles 字段） */
  async getUserRoleCodes(userId: string, userTenantId?: string): Promise<string[]> {
    const roles = await this.getUserEnabledRoles(userId, userTenantId)
    return roles.map(role => role.code)
  }

  /** 查用户的启用角色实体（停用角色的权限即时失效，并按用户所属租户过滤） */
  private async getUserEnabledRoles(userId: string, userTenantId?: string): Promise<RoleEntity[]> {
    const relations = await this.userRoleRepository.find({ where: { userId } })
    if (relations.length === 0)
      return []
    const where: FindOptionsWhere<RoleEntity> = {
      id: In(relations.map(relation => relation.roleId)),
      status: true,
    }
    if (userTenantId)
      where.tenantId = userTenantId
    return this.roleRepository.find({ where })
  }
}
