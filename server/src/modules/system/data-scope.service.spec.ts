import { describe, expect, it, jest } from '@jest/globals'
import type { Repository } from 'typeorm'

import { DataScopeService } from './data-scope.service'
import type { DeptEntity } from './entities/dept.entity'
import type { RoleEntity } from './entities/role.entity'
import type { UserRoleEntity } from './entities/user-role.entity'
import type { UserEntity } from './entities/user.entity'
import { DataScopeType } from '../../common/data-scope/data-scope.constants'

describe('DataScopeService（租户内部门/本人数据范围权限）', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111'
  const deptRoot = 'dept-root'
  const deptA = 'dept-a'
  const deptA1 = 'dept-a1'
  const deptB = 'dept-b'

  function createService(params: {
    userDeptId: string | null
    roles: { id: string, code: string, dataScope: DataScopeType }[]
  }) {
    const userRepo = {
      findOne: jest.fn(() => Promise.resolve({ id: 'u1', tenantId, deptId: params.userDeptId })),
    } as unknown as Repository<UserEntity>
    const userRoleRepo = {
      find: jest.fn(() => Promise.resolve(params.roles.map(r => ({ userId: 'u1', roleId: r.id })))),
    } as unknown as Repository<UserRoleEntity>
    const roleRepo = {
      find: jest.fn(() => Promise.resolve(params.roles.map(r => ({ ...r, tenantId, status: true })))),
    } as unknown as Repository<RoleEntity>
    const deptRepo = {
      find: jest.fn(() => Promise.resolve([
        { id: deptRoot, parentId: null, tenantId },
        { id: deptA, parentId: deptRoot, tenantId },
        { id: deptA1, parentId: deptA, tenantId },
        { id: deptB, parentId: deptRoot, tenantId },
      ])),
    } as unknown as Repository<DeptEntity>

    return new DataScopeService(userRepo, userRoleRepo, roleRepo, deptRepo)
  }

  it('DEPT_AND_CHILD 应递归包含本部门及所有子部门，并隔离兄弟部门', async () => {
    const service = createService({
      userDeptId: deptA,
      roles: [{ id: 'r1', code: 'dept_mgr', dataScope: DataScopeType.DEPT_AND_CHILD }],
    })

    const resolved = await service.resolveScope('u1', tenantId)
    expect(resolved.scope).toBe(DataScopeType.DEPT_AND_CHILD)
    expect(resolved.allowedDeptIds).toEqual(expect.arrayContaining([deptA, deptA1]))
    expect(resolved.allowedDeptIds).not.toContain(deptB)

    expect(service.matchesRecord(resolved, { deptId: deptA1, creator: 'u-other' })).toBe(true)
    expect(service.matchesRecord(resolved, { deptId: deptB, creator: 'u-other' })).toBe(false)
    expect(service.matchesRecord(resolved, { deptId: deptB, creator: 'u1' })).toBe(true)
  })

  it('多角色取并集最大范围（DEPT_ONLY + ALL → ALL）', async () => {
    const service = createService({
      userDeptId: deptA,
      roles: [
        { id: 'r1', code: 'member', dataScope: DataScopeType.DEPT_ONLY },
        { id: 'r2', code: 'admin', dataScope: DataScopeType.ALL },
      ],
    })

    const resolved = await service.resolveScope('u1', tenantId)
    expect(resolved.scope).toBe(DataScopeType.ALL)
    expect(service.matchesRecord(resolved, { deptId: deptB, creator: 'u-other' })).toBe(true)
  })

  it('SELF 角色仅允许访问本人创建记录，不可见同部门他人记录', async () => {
    const service = createService({
      userDeptId: deptA,
      roles: [{ id: 'r1', code: 'writer', dataScope: DataScopeType.SELF }],
    })

    const resolved = await service.resolveScope('u1', tenantId)
    expect(resolved.scope).toBe(DataScopeType.SELF)
    expect(service.matchesRecord(resolved, { deptId: deptA, creator: 'u1' })).toBe(true)
    expect(service.matchesRecord(resolved, { deptId: deptA, creator: 'u2' })).toBe(false)
  })
})
