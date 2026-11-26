/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户内数据范围权限服务（DataScope）：按用户启用的角色最大权限解析可见部门树，为业务查询附加部门/本人过滤
 */

import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { Repository, SelectQueryBuilder } from 'typeorm'

import { DeptEntity } from './entities/dept.entity'
import { RoleEntity } from './entities/role.entity'
import { UserRoleEntity } from './entities/user-role.entity'
import { UserEntity } from './entities/user.entity'
import { SUPER_ADMIN_ROLE_CODE } from './system.constants'
import { PLATFORM_TENANT_ID } from '../../common/constants/tenant.constants'
import { requestContext } from '../../common/context/request-context'
import { DataScopeType, type ResolvedDataScope } from '../../common/data-scope/data-scope.constants'

@Injectable()
export class DataScopeService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(UserRoleEntity)
    private readonly userRoleRepo: Repository<UserRoleEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
  ) {}

  /** 查询用户所属部门 ID（创建标书等业务记录时自动回填 deptId） */
  async getUserDeptId(userId: string, tenantId: string): Promise<string | null> {
    const user = await this.userRepo.findOne({ where: { id: userId, tenantId } })
    return user?.deptId ?? null
  }

  /**
   * 解析当前用户在生效租户内的数据范围权限：
   * - 平台管理员跨租户代管或平台 super_admin 默认拥有 ALL；
   * - 多角色取并集最大范围（数值越小权限越大：1 ALL < 2 DEPT_AND_CHILD < 3 DEPT_ONLY < 4 SELF）；
   * - 无启用角色兜底为 SELF。
   */
  async resolveScope(
    userId: string | undefined = requestContext.userId,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<ResolvedDataScope> {
    if (!userId || requestContext.isPlatformAdmin) {
      return {
        scope: DataScopeType.ALL,
        userId: userId ?? '',
        tenantId,
        userDeptId: null,
        allowedDeptIds: [],
      }
    }

    const user = await this.userRepo.findOne({ where: { id: userId, tenantId } })
    const userDeptId = user?.deptId ?? null

    const relations = await this.userRoleRepo.find({ where: { userId } })
    if (relations.length === 0) {
      return {
        scope: DataScopeType.SELF,
        userId,
        tenantId,
        userDeptId,
        allowedDeptIds: [],
      }
    }

    const roles = await this.roleRepo.find({
      where: {
        id: In(relations.map(r => r.roleId)),
        tenantId,
        status: true,
      },
    })
    if (roles.length === 0) {
      return {
        scope: DataScopeType.SELF,
        userId,
        tenantId,
        userDeptId,
        allowedDeptIds: [],
      }
    }

    if (tenantId === PLATFORM_TENANT_ID && roles.some(r => r.code === SUPER_ADMIN_ROLE_CODE)) {
      return {
        scope: DataScopeType.ALL,
        userId,
        tenantId,
        userDeptId,
        allowedDeptIds: [],
      }
    }

    // 数值越小范围越大，多角色取最小值（并集最大权限）
    const widestNum = Math.min(...roles.map(r => Number(r.dataScope ?? DataScopeType.ALL)))
    const widestScope: DataScopeType = widestNum <= Number(DataScopeType.ALL)
      ? DataScopeType.ALL
      : widestNum === Number(DataScopeType.DEPT_AND_CHILD)
        ? DataScopeType.DEPT_AND_CHILD
        : widestNum === Number(DataScopeType.DEPT_ONLY)
          ? DataScopeType.DEPT_ONLY
          : DataScopeType.SELF

    if (widestScope === DataScopeType.ALL) {
      return { scope: DataScopeType.ALL, userId, tenantId, userDeptId, allowedDeptIds: [] }
    }

    if (widestScope === DataScopeType.DEPT_ONLY) {
      return {
        scope: DataScopeType.DEPT_ONLY,
        userId,
        tenantId,
        userDeptId,
        allowedDeptIds: userDeptId ? [userDeptId] : [],
      }
    }

    if (widestScope === DataScopeType.DEPT_AND_CHILD) {
      const allowedDeptIds = userDeptId
        ? await this.collectDeptSubtreeIds(tenantId, userDeptId)
        : []
      return {
        scope: DataScopeType.DEPT_AND_CHILD,
        userId,
        tenantId,
        userDeptId,
        allowedDeptIds,
      }
    }

    return {
      scope: DataScopeType.SELF,
      userId,
      tenantId,
      userDeptId,
      allowedDeptIds: [],
    }
  }

  /** 判断单条业务记录是否处于当前数据范围内（用于单查 / 更新 / 删除校验） */
  matchesRecord(
    resolved: ResolvedDataScope,
    record: { deptId?: string | null, creator?: string | null },
  ): boolean {
    if (resolved.scope === DataScopeType.ALL)
      return true
    if (record.creator && record.creator === resolved.userId)
      return true
    if (resolved.scope === DataScopeType.DEPT_ONLY || resolved.scope === DataScopeType.DEPT_AND_CHILD) {
      return Boolean(record.deptId && resolved.allowedDeptIds.includes(record.deptId))
    }
    return false
  }

  /** 向 TypeORM SelectQueryBuilder 附加租户内数据范围过滤条件 */
  applyToQueryBuilder<T extends object>(
    qb: SelectQueryBuilder<T>,
    alias: string,
    resolved: ResolvedDataScope,
    options?: { deptColumn?: string, creatorColumn?: string },
  ): SelectQueryBuilder<T> {
    if (resolved.scope === DataScopeType.ALL)
      return qb
    const deptCol = options?.deptColumn ?? 'dept_id'
    const creatorCol = options?.creatorColumn ?? 'creator'

    if (
      (resolved.scope === DataScopeType.DEPT_ONLY || resolved.scope === DataScopeType.DEPT_AND_CHILD)
      && resolved.allowedDeptIds.length > 0
    ) {
      return qb.andWhere(
        `(${alias}.${deptCol} IN (:...dsDeptIds) OR ${alias}.${creatorCol} = :dsUserId)`,
        {
          dsDeptIds: resolved.allowedDeptIds,
          dsUserId: resolved.userId,
        },
      )
    }

    return qb.andWhere(`${alias}.${creatorCol} = :dsUserId`, { dsUserId: resolved.userId })
  }

  /** BFS 收集租户内某部门及其全部后代部门 ID（防环保护） */
  private async collectDeptSubtreeIds(tenantId: string, rootDeptId: string): Promise<string[]> {
    const depts = await this.deptRepo.find({ where: { tenantId } })
    const childrenMap = new Map<string, string[]>()
    for (const dept of depts) {
      if (dept.parentId) {
        const list = childrenMap.get(dept.parentId) ?? []
        list.push(dept.id)
        childrenMap.set(dept.parentId, list)
      }
    }
    const visited = new Set<string>([rootDeptId])
    const queue = [rootDeptId]
    while (queue.length > 0) {
      const current = queue.shift()!
      for (const childId of childrenMap.get(current) ?? []) {
        if (!visited.has(childId)) {
          visited.add(childId)
          queue.push(childId)
        }
      }
    }
    return [...visited]
  }
}
