/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库共用目录树服务：租户隔离树形查询、同级重名校验（含根节点）、环检测与子目录删除保护
 */

import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { IsNull, type Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import { KbCategoryEntity } from '../entities/kb-category.entity'
import { KbErrorCode } from '../error-codes'
import type { KbType } from '../kb.constants'
import type {
  KbCategoryCreateDto,
  KbCategoryTreeNodeVo,
  KbCategoryUpdateDto,
} from './dto/kb-category.dto'

@Injectable()
export class KbCategoryService {
  constructor(
    @InjectRepository(KbCategoryEntity)
    private readonly categoryRepo: Repository<KbCategoryEntity>,
  ) {}

  /** 查询当前租户指定知识库类型的完整目录树 */
  async getTree(
    kbType: KbType,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbCategoryTreeNodeVo[]> {
    const rows = await this.categoryRepo.find({
      where: { tenantId, kbType },
      order: { sort: 'ASC', createTime: 'ASC' },
    })
    return this.buildTree(rows)
  }

  /** 新增目录节点 */
  async create(
    dto: KbCategoryCreateDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbCategoryTreeNodeVo> {
    const parentId = dto.parentId ?? null
    if (parentId) {
      await this.assertCategoryExists(parentId, dto.kbType, tenantId)
    }

    const trimmedName = dto.name.trim()
    await this.assertUniqueName(tenantId, dto.kbType, parentId, trimmedName)

    const entity = this.categoryRepo.create({
      tenantId,
      kbType: dto.kbType,
      parentId,
      name: trimmedName,
      sort: dto.sort ?? 0,
    })
    const saved = await this.categoryRepo.save(entity)
    return this.toNodeVo(saved)
  }

  /** 更新目录名称、排序或父级（含循环父级检测） */
  async update(
    dto: KbCategoryUpdateDto,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<KbCategoryTreeNodeVo> {
    const current = await this.categoryRepo.findOne({ where: { id: dto.id, tenantId } })
    if (!current) {
      throw businessError(KbErrorCode.CATEGORY_NOT_EXISTS.message, {
        code: KbErrorCode.CATEGORY_NOT_EXISTS,
      })
    }

    const nextParentId = dto.parentId !== undefined ? dto.parentId : current.parentId
    const nextName = dto.name !== undefined ? dto.name.trim() : current.name

    if (nextParentId !== null) {
      if (nextParentId === current.id) {
        throw businessError(KbErrorCode.CATEGORY_CYCLE_DETECTED.message, {
          code: KbErrorCode.CATEGORY_CYCLE_DETECTED,
        })
      }
      await this.assertCategoryExists(nextParentId, current.kbType, tenantId)
      await this.assertNoCycle(tenantId, current.kbType, current.id, nextParentId)
    }

    if (nextParentId !== current.parentId || nextName !== current.name) {
      await this.assertUniqueName(tenantId, current.kbType, nextParentId, nextName, current.id)
    }

    current.parentId = nextParentId
    current.name = nextName
    if (dto.sort !== undefined)
      current.sort = dto.sort

    const saved = await this.categoryRepo.save(current)
    return this.toNodeVo(saved)
  }

  /** 删除目录（若存在子目录则拒绝） */
  async remove(
    id: string,
    tenantId: string = requestContext.getTenantIdOrPlatform(),
  ): Promise<void> {
    const current = await this.categoryRepo.findOne({ where: { id, tenantId } })
    if (!current) {
      throw businessError(KbErrorCode.CATEGORY_NOT_EXISTS.message, {
        code: KbErrorCode.CATEGORY_NOT_EXISTS,
      })
    }

    const childCount = await this.categoryRepo.count({ where: { tenantId, parentId: id } })
    if (childCount > 0) {
      throw businessError(KbErrorCode.CATEGORY_HAS_CHILDREN.message, {
        code: KbErrorCode.CATEGORY_HAS_CHILDREN,
      })
    }

    await this.categoryRepo.softRemove(current)
  }

  /** 校验目录归属当前租户且类型匹配（供文档/图片/产品服务复用） */
  async assertCategoryExists(categoryId: string, kbType: KbType, tenantId: string): Promise<void> {
    const category = await this.categoryRepo.findOne({ where: { id: categoryId, tenantId } })
    if (!category) {
      throw businessError(KbErrorCode.CATEGORY_NOT_EXISTS.message, {
        code: KbErrorCode.CATEGORY_NOT_EXISTS,
      })
    }
    if (category.kbType !== kbType) {
      throw businessError(KbErrorCode.CATEGORY_TYPE_MISMATCH.message, {
        code: KbErrorCode.CATEGORY_TYPE_MISMATCH,
      })
    }
  }

  private async assertUniqueName(
    tenantId: string,
    kbType: KbType,
    parentId: string | null,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.categoryRepo.findOne({
      where: {
        tenantId,
        kbType,
        parentId: parentId ?? IsNull(),
        name,
      },
    })
    if (existing && existing.id !== excludeId) {
      throw businessError(KbErrorCode.CATEGORY_NAME_DUPLICATE.message, {
        code: KbErrorCode.CATEGORY_NAME_DUPLICATE,
      })
    }
  }

  private async assertNoCycle(
    tenantId: string,
    kbType: KbType,
    nodeId: string,
    candidateParentId: string,
  ): Promise<void> {
    const all = await this.categoryRepo.find({ where: { tenantId, kbType } })
    const parentMap = new Map(all.map(item => [item.id, item.parentId]))
    let cursor: string | null | undefined = candidateParentId
    const visited = new Set<string>()

    while (cursor) {
      if (cursor === nodeId) {
        throw businessError(KbErrorCode.CATEGORY_CYCLE_DETECTED.message, {
          code: KbErrorCode.CATEGORY_CYCLE_DETECTED,
        })
      }
      if (visited.has(cursor))
        break
      visited.add(cursor)
      cursor = parentMap.get(cursor)
    }
  }

  private buildTree(rows: KbCategoryEntity[]): KbCategoryTreeNodeVo[] {
    const nodeMap = new Map<string, KbCategoryTreeNodeVo>()
    for (const row of rows) {
      nodeMap.set(row.id, this.toNodeVo(row))
    }

    const roots: KbCategoryTreeNodeVo[] = []
    for (const row of rows) {
      const node = nodeMap.get(row.id)!
      if (row.parentId && nodeMap.has(row.parentId)) {
        nodeMap.get(row.parentId)!.children.push(node)
      }
      else {
        roots.push(node)
      }
    }
    return roots
  }

  private toNodeVo(entity: KbCategoryEntity): KbCategoryTreeNodeVo {
    return {
      id: entity.id,
      kbType: entity.kbType,
      parentId: entity.parentId,
      name: entity.name,
      sort: entity.sort,
      children: [],
    }
  }
}
