/*
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 操作日志服务：拦截器异步入库入口 + 分页查询与删除
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { FindOptionsWhere } from 'typeorm'
import { Like, Repository } from 'typeorm'

import { AsyncTaskQueue } from '../../../common/async/async-task-queue'
import { PLATFORM_TENANT_ID } from '../../../common/constants/tenant.constants'
import { requestContext } from '../../../common/context/request-context'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { OperateLogEntity } from '../entities/operate-log.entity'
import type { OperateLogPageDto, OperateLogVo } from './dto/operate-log.dto'

@Injectable()
export class OperateLogService {
  constructor(
    @InjectRepository(OperateLogEntity)
    private readonly logRepository: Repository<OperateLogEntity>,
    private readonly taskQueue: AsyncTaskQueue,
  ) {}

  /**
   * 异步记录一条操作日志：实体为拦截器组装完的纯数据（无请求上下文依赖），
   * 经异步队列入库，失败仅告警、不反噬业务。
   */
  record(entity: OperateLogEntity): void {
    // async 体丢弃 InsertResult：任务契约固定 Promise<void>
    this.taskQueue.submit(async () => {
      await this.logRepository.insert(entity)
    })
  }

  /** 分页查询（时间倒序流水；普通租户仅看本租户，平台管理员未切换时可跨租户查询） */
  async getPage(dto: OperateLogPageDto): Promise<PageResult<OperateLogVo>> {
    const where: FindOptionsWhere<OperateLogEntity> = {}
    const tenantId = requestContext.tenantId
    const isPlatformViewAll = requestContext.isPlatformAdmin && tenantId === PLATFORM_TENANT_ID
    if (tenantId && !isPlatformViewAll)
      where.tenantId = tenantId
    if (dto.userName !== undefined && dto.userName !== '')
      where.userName = Like(`%${dto.userName}%`)
    if (dto.module !== undefined && dto.module !== '')
      where.module = dto.module
    const [list, total] = await this.logRepository.findAndCount({
      where,
      skip: (dto.pageNo - 1) * dto.pageSize,
      take: dto.pageSize,
      order: { createTime: 'DESC' },
    })
    return { list: list.map(item => this.toVo(item)), total }
  }

  /** 删除单条（物理删除；非平台全量视角下按租户隔离，防跨租户删日志） */
  async remove(id: string): Promise<void> {
    const tenantId = requestContext.tenantId
    const isPlatformViewAll = requestContext.isPlatformAdmin && tenantId === PLATFORM_TENANT_ID
    if (tenantId && !isPlatformViewAll) {
      await this.logRepository.delete({ id, tenantId })
      return
    }
    await this.logRepository.delete(id)
  }

  private toVo(entity: OperateLogEntity): OperateLogVo {
    return {
      id: entity.id,
      tenantId: entity.tenantId ?? null,
      userId: entity.userId,
      userName: entity.userName,
      module: entity.module,
      name: entity.name,
      requestMethod: entity.requestMethod,
      requestUrl: entity.requestUrl,
      requestParams: entity.requestParams,
      ip: entity.ip,
      userAgent: entity.userAgent,
      startTime: entity.startTime,
      durationMs: entity.durationMs,
      resultCode: entity.resultCode,
      resultMsg: entity.resultMsg,
      createTime: entity.createTime,
    }
  }
}
