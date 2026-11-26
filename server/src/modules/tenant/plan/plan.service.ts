/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 套餐服务：平台级订阅套餐 CRUD 与在售套餐列表（下架不影响存量订阅）
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Like } from 'typeorm'
import type { FindOptionsWhere, Repository } from 'typeorm'

import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { PlanEntity } from '../entities/plan.entity'
import { TenantErrorCode } from '../error-codes'
import { PLAN_PLATFORM_ID, type QuotasSnapshot } from '../tenant.constants'
import type { PlanCreateDto, PlanPageDto, PlanUpdateDto, PlanVo } from './dto/plan.dto'

@Injectable()
export class PlanService {
  constructor(
    @InjectRepository(PlanEntity)
    private readonly planRepository: Repository<PlanEntity>,
  ) {}

  /** 套餐分页（平台管理） */
  async getPage(dto: PlanPageDto): Promise<PageResult<PlanVo>> {
    const where: FindOptionsWhere<PlanEntity> = {}
    if (dto.name !== undefined && dto.name !== '')
      where.name = Like(`%${dto.name}%`)
    if (dto.tierCode !== undefined)
      where.tierCode = dto.tierCode
    if (dto.status !== undefined)
      where.status = dto.status
    const [list, total] = await this.planRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { sort: 'ASC', createTime: 'DESC' },
    })
    return { list: list.map(item => this.toVo(item)), total }
  }

  /** 在售套餐列表（租户自助订阅页消费，排除平台内部专属套餐） */
  async listActive(): Promise<PlanVo[]> {
    const list = await this.planRepository.find({
      where: { status: 'on' },
      order: { sort: 'ASC', createTime: 'ASC' },
    })
    return list.filter(plan => plan.id !== PLAN_PLATFORM_ID).map(item => this.toVo(item))
  }

  /** 新增套餐 */
  async create(dto: PlanCreateDto): Promise<string> {
    const duplicated = await this.planRepository.findOne({ where: { code: dto.code } })
    if (duplicated)
      throw businessError(TenantErrorCode.PLAN_CODE_DUPLICATE.message, {
        code: TenantErrorCode.PLAN_CODE_DUPLICATE,
      })
    const plan = await this.planRepository.save(
      this.planRepository.create({
        code: dto.code,
        name: dto.name,
        tierCode: dto.tierCode,
        periodType: dto.periodType,
        durationMonths: dto.durationMonths,
        price: dto.price,
        originalPrice: dto.originalPrice ?? dto.price,
        maxUsers: dto.maxUsers,
        maxDepts: dto.maxDepts,
        maxStorageMb: dto.maxStorageMb ?? -1,
        creditsPerPeriod: dto.creditsPerPeriod,
        featureApi: dto.featureApi ?? false,
        featureSso: dto.featureSso ?? false,
        featureExport: dto.featureExport ?? true,
        featureBranding: dto.featureBranding ?? false,
        status: dto.status ?? 'on',
        sort: dto.sort ?? 0,
        remark: dto.remark ?? null,
      }),
    )
    return plan.id
  }

  /** 更新套餐（不影响存量订阅已冻结的 quotas_snapshot） */
  async update(dto: PlanUpdateDto): Promise<void> {
    const plan = await this.getExistsPlan(dto.id)
    plan.name = dto.name
    plan.price = dto.price
    plan.originalPrice = dto.originalPrice ?? plan.originalPrice
    plan.maxUsers = dto.maxUsers
    plan.maxDepts = dto.maxDepts
    plan.maxStorageMb = dto.maxStorageMb ?? plan.maxStorageMb
    plan.creditsPerPeriod = dto.creditsPerPeriod
    plan.featureApi = dto.featureApi ?? plan.featureApi
    plan.featureSso = dto.featureSso ?? plan.featureSso
    plan.featureExport = dto.featureExport ?? plan.featureExport
    plan.featureBranding = dto.featureBranding ?? plan.featureBranding
    plan.status = dto.status
    plan.sort = dto.sort ?? plan.sort
    plan.remark = dto.remark ?? null
    await this.planRepository.save(plan)
  }

  /** 软删套餐（推荐使用 status=off 下架，存量订阅仍保留快照） */
  async remove(id: string): Promise<void> {
    const plan = await this.getExistsPlan(id)
    await this.planRepository.softRemove(plan)
  }

  /** 按 id 查套餐（不存在抛 PLAN_NOT_EXISTS） */
  async getExistsPlan(id: string): Promise<PlanEntity> {
    const plan = await this.planRepository.findOne({ where: { id } })
    if (!plan)
      throw businessError(TenantErrorCode.PLAN_NOT_EXISTS.message, { code: TenantErrorCode.PLAN_NOT_EXISTS })
    return plan
  }

  /** 抽取套餐配额快照 */
  toQuotasSnapshot(plan: PlanEntity): QuotasSnapshot {
    return {
      maxUsers: plan.maxUsers,
      maxDepts: plan.maxDepts,
      maxStorageMb: plan.maxStorageMb,
      creditsPerPeriod: plan.creditsPerPeriod,
      featureApi: plan.featureApi,
      featureSso: plan.featureSso,
      featureExport: plan.featureExport,
      featureBranding: plan.featureBranding,
    }
  }

  private toVo(plan: PlanEntity): PlanVo {
    return {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      tierCode: plan.tierCode,
      periodType: plan.periodType,
      durationMonths: plan.durationMonths,
      price: plan.price,
      originalPrice: plan.originalPrice,
      maxUsers: plan.maxUsers,
      maxDepts: plan.maxDepts,
      maxStorageMb: plan.maxStorageMb,
      creditsPerPeriod: plan.creditsPerPeriod,
      featureApi: plan.featureApi,
      featureSso: plan.featureSso,
      featureExport: plan.featureExport,
      featureBranding: plan.featureBranding,
      status: plan.status,
      sort: plan.sort,
      remark: plan.remark,
      createTime: plan.createTime,
    }
  }
}
