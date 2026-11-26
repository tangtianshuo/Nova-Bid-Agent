/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书业务模块：单向依赖 system / tenant 底座，接入权限点多模块聚合
 */
import { Module, OnModuleInit } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { PermissionRegistry } from '../system/permissions'
import { BidProjectEntity } from './entities/bid-project.entity'
import { BID_MODULE_NAME, BID_PERMISSIONS } from './permissions'
import { BidProjectController } from './project/bid-project.controller'
import { BidProjectService } from './project/bid-project.service'

@Module({
  imports: [TypeOrmModule.forFeature([BidProjectEntity])],
  controllers: [BidProjectController],
  providers: [BidProjectService],
})
export class BidModule implements OnModuleInit {
  constructor(private readonly permissionRegistry: PermissionRegistry) {}

  onModuleInit(): void {
    this.permissionRegistry.registerModule({
      module: BID_MODULE_NAME,
      points: BID_PERMISSIONS,
    })
  }
}
