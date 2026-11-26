/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 多租户写入订阅器——继承 TenantBaseEntity 的实体在 insert 时自动填充 tenantId（显式传入优先，异步队列不依赖此兜底）
 */
import { type EntitySubscriberInterface, type InsertEvent } from 'typeorm'

import { requestContext } from '../context/request-context'
import { TenantBaseEntity } from '../orm/tenant-base.entity'

export class TenantSubscriber implements EntitySubscriberInterface<TenantBaseEntity> {
  /** 仅监听 TenantBaseEntity 及其子类 */
  listenTo(): typeof TenantBaseEntity {
    return TenantBaseEntity
  }

  beforeInsert(event: InsertEvent<TenantBaseEntity>): void {
    if (!event.entity)
      return
    // 显式传入优先（如注册建租户、平台代开、异步任务）；为空且存在请求上下文时自动填充
    if (!event.entity.tenantId && requestContext.tenantId)
      event.entity.tenantId = requestContext.tenantId
  }
}
