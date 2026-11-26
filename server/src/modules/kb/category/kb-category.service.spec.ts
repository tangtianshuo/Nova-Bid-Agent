import { describe, expect, it, jest } from '@jest/globals'
import type { Repository } from 'typeorm'

import { KbCategoryEntity } from '../entities/kb-category.entity'
import { KbErrorCode } from '../error-codes'
import { KbCategoryService } from './kb-category.service'

const TENANT_A = '00000000-0000-4000-8000-0000000000a1'

function createRepoMock(store: KbCategoryEntity[]): Repository<KbCategoryEntity> {
  return {
    find: jest.fn((opts?: { where?: Record<string, unknown> }) => {
      const where = opts?.where ?? {}
      const matched = store
        .filter(item => Object.entries(where).every(([k, v]) => {
          if (v && typeof v === 'object' && '_type' in v && (v as { _type: string })._type === 'isNull')
            return item[k as keyof KbCategoryEntity] === null
          return item[k as keyof KbCategoryEntity] === v
        }))
        .sort((a, b) => a.sort - b.sort)
      return Promise.resolve(matched)
    }),
    findOne: jest.fn((opts?: { where?: Record<string, unknown> }) => {
      const where = opts?.where ?? {}
      const found = store.find(item => Object.entries(where).every(([k, v]) => {
        if (v && typeof v === 'object' && '_type' in v && (v as { _type: string })._type === 'isNull')
          return item[k as keyof KbCategoryEntity] === null
        return item[k as keyof KbCategoryEntity] === v
      })) ?? null
      return Promise.resolve(found)
    }),
    count: jest.fn((opts?: { where?: Record<string, unknown> }) => {
      const where = opts?.where ?? {}
      const total = store.filter(item => Object.entries(where).every(([k, v]) => item[k as keyof KbCategoryEntity] === v)).length
      return Promise.resolve(total)
    }),
    create: jest.fn((data: Partial<KbCategoryEntity>) => Object.assign(new KbCategoryEntity(), { id: `cat-${store.length + 1}`, sort: 0, ...data })),
    save: jest.fn((entity: KbCategoryEntity) => {
      const idx = store.findIndex(item => item.id === entity.id)
      if (idx >= 0)
        store[idx] = entity
      else
        store.push(entity)
      return Promise.resolve(entity)
    }),
    softRemove: jest.fn((entity: KbCategoryEntity) => {
      const idx = store.findIndex(item => item.id === entity.id)
      if (idx >= 0)
        store.splice(idx, 1)
      return Promise.resolve(entity)
    }),
  } as unknown as Repository<KbCategoryEntity>
}

describe('KbCategoryService（企业知识库目录树）', () => {
  it('getTree 按当前租户与 kbType 组装多级树结构并按 sort 排序', async () => {
    const store: KbCategoryEntity[] = [
      Object.assign(new KbCategoryEntity(), { id: 'c1', tenantId: TENANT_A, kbType: 'doc', parentId: null, name: '施工组织', sort: 2 }),
      Object.assign(new KbCategoryEntity(), { id: 'c2', tenantId: TENANT_A, kbType: 'doc', parentId: null, name: '企业资质', sort: 1 }),
      Object.assign(new KbCategoryEntity(), { id: 'c3', tenantId: TENANT_A, kbType: 'doc', parentId: 'c1', name: '土建工艺', sort: 1 }),
      Object.assign(new KbCategoryEntity(), { id: 'c4', tenantId: TENANT_A, kbType: 'image', parentId: null, name: '施工图', sort: 1 }),
    ]
    const service = new KbCategoryService(createRepoMock(store))

    const tree = await service.getTree('doc', TENANT_A)
    expect(tree.map(n => n.name)).toEqual(['企业资质', '施工组织'])
    expect(tree[1].children.map(n => n.name)).toEqual(['土建工艺'])
  })

  it('create 根节点（parentId=null）重名时抛出 CATEGORY_NAME_DUPLICATE', async () => {
    const store: KbCategoryEntity[] = [
      Object.assign(new KbCategoryEntity(), { id: 'c1', tenantId: TENANT_A, kbType: 'doc', parentId: null, name: '技术方案', sort: 0 }),
    ]
    const service = new KbCategoryService(createRepoMock(store))

    await expect(service.create({ kbType: 'doc', name: '技术方案' }, TENANT_A))
      .rejects.toMatchObject({ code: KbErrorCode.CATEGORY_NAME_DUPLICATE.code })
  })

  it('update 将父目录指向自身或子孙目录时抛出 CATEGORY_CYCLE_DETECTED', async () => {
    const store: KbCategoryEntity[] = [
      Object.assign(new KbCategoryEntity(), { id: 'c1', tenantId: TENANT_A, kbType: 'doc', parentId: null, name: '根', sort: 0 }),
      Object.assign(new KbCategoryEntity(), { id: 'c2', tenantId: TENANT_A, kbType: 'doc', parentId: 'c1', name: '子', sort: 0 }),
    ]
    const service = new KbCategoryService(createRepoMock(store))

    await expect(service.update({ id: 'c1', parentId: 'c1' }, TENANT_A))
      .rejects.toMatchObject({ code: KbErrorCode.CATEGORY_CYCLE_DETECTED.code })
    await expect(service.update({ id: 'c1', parentId: 'c2' }, TENANT_A))
      .rejects.toMatchObject({ code: KbErrorCode.CATEGORY_CYCLE_DETECTED.code })
  })

  it('remove 存在子目录时拒绝删除并抛出 CATEGORY_HAS_CHILDREN', async () => {
    const store: KbCategoryEntity[] = [
      Object.assign(new KbCategoryEntity(), { id: 'c1', tenantId: TENANT_A, kbType: 'doc', parentId: null, name: '根', sort: 0 }),
      Object.assign(new KbCategoryEntity(), { id: 'c2', tenantId: TENANT_A, kbType: 'doc', parentId: 'c1', name: '子', sort: 0 }),
    ]
    const service = new KbCategoryService(createRepoMock(store))

    await expect(service.remove('c1', TENANT_A))
      .rejects.toMatchObject({ code: KbErrorCode.CATEGORY_HAS_CHILDREN.code })
  })

  it('assertCategoryExists 校验跨租户与跨 kbType 挂载', async () => {
    const store: KbCategoryEntity[] = [
      Object.assign(new KbCategoryEntity(), { id: 'c1', tenantId: TENANT_A, kbType: 'image', parentId: null, name: '图库目录', sort: 0 }),
    ]
    const service = new KbCategoryService(createRepoMock(store))

    await expect(service.assertCategoryExists('c1', 'doc', TENANT_A))
      .rejects.toMatchObject({ code: KbErrorCode.CATEGORY_TYPE_MISMATCH.code })
    await expect(service.assertCategoryExists('c1', 'image', '00000000-0000-4000-8000-0000000000b2'))
      .rejects.toMatchObject({ code: KbErrorCode.CATEGORY_NOT_EXISTS.code })
  })
})
