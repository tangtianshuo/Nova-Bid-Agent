/*
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 登录日志服务：认证服务异步入库入口 + 分页查询与删除（「在线用户」最近活跃视角，ADR-003）
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { FindOptionsWhere } from 'typeorm'
import { Like, Repository } from 'typeorm'

import { AsyncTaskQueue } from '../../../common/async/async-task-queue'
import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { LoginLogEntity } from '../entities/login-log.entity'
import type { LoginLogPageDto, LoginLogVo } from './dto/login-log.dto'

@Injectable()
export class LoginLogService {
  constructor(
    @InjectRepository(LoginLogEntity)
    private readonly logRepository: Repository<LoginLogEntity>,
    private readonly taskQueue: AsyncTaskQueue,
  ) {}

  /**
   * 异步记录一条登录 / 登出日志：实体为认证服务组装完的纯数据，
   * 经异步队列入库，失败仅告警、**任何情况下不阻断登录链路**。
   */
  record(entity: LoginLogEntity): void {
    // async 体丢弃 InsertResult：任务契约固定 Promise<void>
    this.taskQueue.submit(async () => {
      await this.logRepository.insert(entity)
    })
  }

  /** 分页查询（最近活跃倒序；普通租户按租户过滤，平台管理员未切换时可跨租户查询） */
  async getPage(dto: LoginLogPageDto): Promise<PageResult<LoginLogVo>> {
    const where: FindOptionsWhere<LoginLogEntity> = {}
    const tenantId = requestContext.tenantId
    const isPlatformViewAll = requestContext.isPlatformAdmin && tenantId === PLATFORM_TENANT_ID
    if (tenantId && !isPlatformViewAll)
      where.tenantId = tenantId
    if (dto.username !== undefined && dto.username !== '')
      where.username = Like(`%${dto.username}%`)
    if (dto.logType !== undefined)
      where.logType = dto.logType
    const [list, total] = await this.logRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(item => this.toVo(item)), total }
  }

  /** 删除单条（物理删除；非平台全量视角下按租户隔离） */
  async remove(id: string): Promise<void> {
    const tenantId = requestContext.tenantId
    const isPlatformViewAll = requestContext.isPlatformAdmin && tenantId === PLATFORM_TENANT_ID
    if (tenantId && !isPlatformViewAll) {
      await this.logRepository.delete({ id, tenantId })
      return
    }
    await this.logRepository.delete(id)
  }

  private toVo(entity: LoginLogEntity): LoginLogVo {
    return {
      id: entity.id,
      tenantId: entity.tenantId ?? null,
      logType: entity.logType,
      userId: entity.userId,
      username: entity.username,
      ip: entity.ip,
      userAgent: entity.userAgent,
      resultCode: entity.resultCode,
      resultMsg: entity.resultMsg,
      loginTime: entity.loginTime,
      createTime: entity.createTime,
    }
  }
}
