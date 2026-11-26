/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目服务：演示业务模块消费多租户底座（tenantId 隔离 + 租户内编号唯一 + 积分预扣/退还 + 权益开关）
 */
import { Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { randomUUID } from 'node:crypto'
import { Like, Not } from 'typeorm'
import type { FindOptionsWhere, Repository } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import { DataScopeType } from '../../../common/data-scope/data-scope.constants'
import { businessError } from '../../../common/exceptions/business-error'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { DataScopeService } from '../../system/data-scope.service'
import { CreditService } from '../../tenant/credit/credit.service'
import { EntitlementService } from '../../tenant/entitlement/entitlement.service'
import { BidProjectEntity } from '../entities/bid-project.entity'
import { BidErrorCode } from '../error-codes'
import type {
  BidExportVo,
  BidGenerateResultVo,
  BidProjectCreateDto,
  BidProjectGenerateDto,
  BidProjectPageDto,
  BidProjectUpdateDto,
  BidProjectVo,
} from './dto/bid-project.dto'

/** 每次 AI 生成标书大纲消耗的租户共享积分 */
export const BID_OUTLINE_CREDIT_COST = 10

@Injectable()
export class BidProjectService {
  constructor(
    @InjectRepository(BidProjectEntity)
    private readonly projectRepository: Repository<BidProjectEntity>,
    private readonly creditService: CreditService,
    private readonly entitlementService: EntitlementService,
    @Optional()
    private readonly dataScopeService?: DataScopeService,
  ) {}

  /** 分页查询（严格按当前生效租户隔离，并叠加租户内 DataScope 部门/本人数据权限） */
  async getPage(dto: BidProjectPageDto): Promise<PageResult<BidProjectVo>> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const resolvedScope = this.dataScopeService && requestContext.userId
      ? await this.dataScopeService.resolveScope(requestContext.userId, tenantId)
      : null

    if (resolvedScope && resolvedScope.scope !== DataScopeType.ALL && typeof this.projectRepository.createQueryBuilder === 'function') {
      const qb = this.projectRepository
        .createQueryBuilder('p')
        .where('p.tenant_id = :tenantId', { tenantId })
      if (dto.title !== undefined && dto.title !== '')
        qb.andWhere('p.title LIKE :title', { title: `%${dto.title}%` })
      if (dto.projectCode !== undefined && dto.projectCode !== '')
        qb.andWhere('p.project_code LIKE :projectCode', { projectCode: `%${dto.projectCode}%` })
      if (dto.status !== undefined)
        qb.andWhere('p.status = :status', { status: dto.status })

      this.dataScopeService!.applyToQueryBuilder(qb, 'p', resolvedScope)
      const [list, total] = await qb
        .orderBy('p.create_time', 'DESC')
        .skip((dto.pageNo - 1) * dto.pageSize)
        .take(dto.pageSize)
        .getManyAndCount()
      return { list: list.map(item => this.toVo(item)), total }
    }

    const where: FindOptionsWhere<BidProjectEntity> = { tenantId }
    if (dto.title !== undefined && dto.title !== '')
      where.title = Like(`%${dto.title}%`)
    if (dto.projectCode !== undefined && dto.projectCode !== '')
      where.projectCode = Like(`%${dto.projectCode}%`)
    if (dto.status !== undefined)
      where.status = dto.status

    const [list, total] = await this.projectRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(item => this.toVo(item)), total }
  }

  /** 单查标书项目（跨租户按 id 访问返回 PROJECT_NOT_EXISTS） */
  async get(id: string): Promise<BidProjectVo> {
    return this.toVo(await this.getExistsProject(id, requestContext.getTenantIdOrPlatform()))
  }

  /** 新建标书项目（租户内编号查重，不同租户允许相同编号；自动回填创建人所属部门用于 DataScope 隔离） */
  async create(dto: BidProjectCreateDto): Promise<string> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    await this.validateCodeAvailable(dto.projectCode, tenantId)
    const deptId = this.dataScopeService && requestContext.userId
      ? await this.dataScopeService.getUserDeptId(requestContext.userId, tenantId)
      : null
    const saved = await this.projectRepository.save(
      this.projectRepository.create({
        tenantId,
        deptId,
        projectCode: dto.projectCode.trim(),
        title: dto.title.trim(),
        customerName: dto.customerName.trim(),
        budget: dto.budget,
        status: 'draft',
        outlineContent: null,
        aiRunCount: 0,
      }),
    )
    return saved.id
  }

  /** 更新标书项目（仅限本租户，编号查重排除自身） */
  async update(dto: BidProjectUpdateDto): Promise<void> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getExistsProject(dto.id, tenantId)
    await this.validateCodeAvailable(dto.projectCode.trim(), tenantId, project.id)
    project.projectCode = dto.projectCode.trim()
    project.title = dto.title.trim()
    project.customerName = dto.customerName.trim()
    project.budget = dto.budget
    await this.projectRepository.save(project)
  }

  /** 软删标书项目（严格限定本租户） */
  async remove(id: string): Promise<void> {
    const project = await this.getExistsProject(id, requestContext.getTenantIdOrPlatform())
    await this.projectRepository.softRemove(project)
  }

  /**
   * AI 生成标书大纲（验证「预扣共享积分 + 异常失败原路退还」完整闭环）：
   * 1. 先按 tenantId 校验项目归属；
   * 2. 非平台租户预扣 10 共享积分（优先扣周期积分池，余额不足抛 300500001）；
   * 3. 模拟 AI 生成；若 simulateFail=true 或生成异常，立即按原扣减幂等键调用 refund 原路退还并抛 400100002。
   */
  async generateOutline(
    id: string,
    memberId: string,
    dto: BidProjectGenerateDto,
  ): Promise<BidGenerateResultVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const project = await this.getExistsProject(id, tenantId)
    const taskId = randomUUID()
    const consumeKey = `bid_outline:${project.id}:${taskId}`
    const shouldCharge = tenantId !== PLATFORM_TENANT_ID

    let remainingBalance: number | null = null
    if (shouldCharge) {
      const deducted = await this.creditService.consume({
        tenantId,
        memberId,
        amount: BID_OUTLINE_CREDIT_COST,
        bizType: 'bid_outline_generate',
        bizId: project.id,
        idempotencyKey: consumeKey,
        remark: `AI 生成标书大纲：${project.projectCode} ${project.title}`,
      })
      remainingBalance = deducted.totalBalance
    }

    try {
      if (dto.simulateFail)
        throw new Error('模拟大模型调用超时')

      project.outlineContent = this.buildMockOutline(project)
      project.status = 'completed'
      project.aiRunCount += 1
      const saved = await this.projectRepository.save(project)

      return {
        project: this.toVo(saved),
        creditsCharged: shouldCharge ? BID_OUTLINE_CREDIT_COST : 0,
        remainingBalance,
      }
    }
    catch {
      if (shouldCharge) {
        await this.creditService.refund({
          tenantId,
          memberId,
          origConsumeIdempotencyKey: consumeKey,
          refundIdempotencyKey: `refund:${consumeKey}`,
          remark: `标书大纲生成失败原路退还：${project.projectCode}`,
        })
      }
      project.status = 'failed'
      await this.projectRepository.save(project)
      throw businessError(BidErrorCode.AI_GENERATE_FAILED.message, {
        code: BidErrorCode.AI_GENERATE_FAILED,
      })
    }
  }

  /** 导出标书大纲（验证套餐功能开关 featureExport） */
  async exportMarkdown(id: string): Promise<BidExportVo> {
    const tenantId = requestContext.getTenantIdOrPlatform()
    const enabled = await this.entitlementService.hasFeature(tenantId, 'featureExport')
    if (!enabled)
      throw businessError(BidErrorCode.FEATURE_EXPORT_DISABLED.message, {
        code: BidErrorCode.FEATURE_EXPORT_DISABLED,
      })

    const project = await this.getExistsProject(id, tenantId)
    const content = project.outlineContent ?? this.buildMockOutline(project)
    return {
      filename: `${project.projectCode}-${project.title}.md`,
      content,
    }
  }

  /** 租户内编号查重（排除自身） */
  private async validateCodeAvailable(projectCode: string, tenantId: string, excludeId?: string): Promise<void> {
    const duplicated = await this.projectRepository.findOne({
      where: excludeId
        ? { projectCode, tenantId, id: Not(excludeId) }
        : { projectCode, tenantId },
    })
    if (duplicated)
      throw businessError(BidErrorCode.PROJECT_CODE_DUPLICATE.message, {
        code: BidErrorCode.PROJECT_CODE_DUPLICATE,
      })
  }

  /** 按主键与当前租户查标书项目：不存在、跨租户或超出租户内 DataScope 均统一抛 PROJECT_NOT_EXISTS */
  private async getExistsProject(id: string, tenantId: string): Promise<BidProjectEntity> {
    const project = await this.projectRepository.findOne({ where: { id, tenantId } })
    if (!project)
      throw businessError(BidErrorCode.PROJECT_NOT_EXISTS.message, {
        code: BidErrorCode.PROJECT_NOT_EXISTS,
      })
    if (this.dataScopeService && requestContext.userId) {
      const resolved = await this.dataScopeService.resolveScope(requestContext.userId, tenantId)
      if (!this.dataScopeService.matchesRecord(resolved, { deptId: project.deptId, creator: project.creator })) {
        throw businessError(BidErrorCode.PROJECT_NOT_EXISTS.message, {
          code: BidErrorCode.PROJECT_NOT_EXISTS,
        })
      }
    }
    return project
  }

  private buildMockOutline(project: BidProjectEntity): string {
    return [
      `# ${project.title} — 投标技术方案大纲`,
      '',
      `- **项目编号**：${project.projectCode}`,
      `- **招标单位**：${project.customerName}`,
      `- **预算规模**：${Number(project.budget).toFixed(2)} 万元`,
      `- **所属租户**：${project.tenantId}`,
      '',
      '## 一、项目理解与需求响应',
      '1. 招标核心目标与关键痛点拆解',
      '2. 评分标准逐条应答矩阵',
      '',
      '## 二、总体技术架构与实施方案',
      '1. 架构设计与高可用保障',
      '2. 数据安全与合规交付路径',
      '',
      '## 三、项目里程碑与售后服务承诺',
      '1. 实施进度计划与团队配置',
      '2. 培训、运维与 SLA 响应承诺',
    ].join('\n')
  }

  private toVo(project: BidProjectEntity): BidProjectVo {
    return {
      id: project.id,
      tenantId: project.tenantId,
      projectCode: project.projectCode,
      title: project.title,
      customerName: project.customerName,
      budget: Number(project.budget),
      status: project.status,
      outlineContent: project.outlineContent,
      aiRunCount: project.aiRunCount,
      createTime: project.createTime,
      updateTime: project.updateTime,
    }
  }
}
