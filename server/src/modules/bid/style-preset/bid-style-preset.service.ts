/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 租户级暗标排版样式方案服务：严格租户隔离、同租户重名校验与默认方案唯一性维护
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Not } from 'typeorm'
import type { Repository } from 'typeorm'

import { requestContext } from '../../../common/context/request-context'
import { businessError } from '../../../common/exceptions/business-error'
import { mergeBidStyleConfig } from '../bid.constants'
import { BidStylePresetEntity } from '../entities/bid-style-preset.entity'
import { BidErrorCode } from '../error-codes'
import type {
  BidStylePresetCreateDto,
  BidStylePresetUpdateDto,
  BidStylePresetVo,
} from './dto/bid-style-preset.dto'

@Injectable()
export class BidStylePresetService {
  constructor(
    @InjectRepository(BidStylePresetEntity)
    private readonly presetRepo: Repository<BidStylePresetEntity>,
  ) {}

  /** 查询当前租户全部暗标样式方案（默认方案优先，其次按更新时间倒序） */
  async list(): Promise<BidStylePresetVo[]> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const rows = await this.presetRepo.find({
      where: { tenantId },
      order: { isDefault: 'DESC', updateTime: 'DESC' },
    })
    return rows.map(row => this.toVo(row))
  }

  /** 新增样式方案（同租户重名拦截；设为默认时清除同租户其余默认标记） */
  async create(dto: BidStylePresetCreateDto): Promise<BidStylePresetVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const name = dto.name.trim()
    await this.validateNameAvailable(name, tenantId)

    const isDefault = dto.isDefault ?? false
    if (isDefault)
      await this.clearDefaultFlag(tenantId)

    const saved = await this.presetRepo.save(
      this.presetRepo.create({
        tenantId,
        name,
        isDefault,
        styleConfig: mergeBidStyleConfig(undefined, dto.styleConfig),
      }),
    )
    return this.toVo(saved)
  }

  /** 更新样式方案（跨租户拒绝，重名排除自身；设为默认时清除同租户其余默认标记） */
  async update(dto: BidStylePresetUpdateDto): Promise<BidStylePresetVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const entity = await this.getExistsPreset(dto.id, tenantId)
    const name = dto.name.trim()
    await this.validateNameAvailable(name, tenantId, entity.id)

    const nextDefault = dto.isDefault ?? entity.isDefault
    if (nextDefault)
      await this.clearDefaultFlag(tenantId, entity.id)

    entity.name = name
    entity.isDefault = nextDefault
    if (dto.styleConfig !== undefined)
      entity.styleConfig = mergeBidStyleConfig(entity.styleConfig, dto.styleConfig)

    const saved = await this.presetRepo.save(entity)
    return this.toVo(saved)
  }

  /** 软删样式方案（严格限定本租户） */
  async remove(id: string): Promise<void> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const entity = await this.getExistsPreset(id, tenantId)
    await this.presetRepo.softRemove(entity)
  }

  private async validateNameAvailable(name: string, tenantId: string, excludeId?: string): Promise<void> {
    const duplicated = await this.presetRepo.findOne({
      where: excludeId
        ? { tenantId, name, id: Not(excludeId) }
        : { tenantId, name },
    })
    if (duplicated) {
      throw businessError(BidErrorCode.STYLE_PRESET_NAME_DUPLICATE.message, {
        code: BidErrorCode.STYLE_PRESET_NAME_DUPLICATE,
      })
    }
  }

  private async clearDefaultFlag(tenantId: string, excludeId?: string): Promise<void> {
    await this.presetRepo.update(
      excludeId ? { tenantId, isDefault: true, id: Not(excludeId) } : { tenantId, isDefault: true },
      { isDefault: false },
    )
  }

  private async getExistsPreset(id: string, tenantId: string): Promise<BidStylePresetEntity> {
    const entity = await this.presetRepo.findOne({ where: { id, tenantId } })
    if (!entity) {
      throw businessError(BidErrorCode.STYLE_PRESET_NOT_EXISTS.message, {
        code: BidErrorCode.STYLE_PRESET_NOT_EXISTS,
      })
    }
    return entity
  }

  private toVo(entity: BidStylePresetEntity): BidStylePresetVo {
    return {
      id: entity.id,
      name: entity.name,
      isDefault: entity.isDefault,
      styleConfig: mergeBidStyleConfig(entity.styleConfig),
      createTime: entity.createTime,
      updateTime: entity.updateTime,
    }
  }
}
