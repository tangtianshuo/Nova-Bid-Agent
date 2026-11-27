/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书业务模块：单向依赖 system / tenant / infra / kb 实体，装配项目、多方案、暗标样式方案与 Worker 异步解析处理器
 */
import { Module, OnModuleInit } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { FileAssetEntity } from '../infra/entities/file-asset.entity'
import { KbDocumentEntity } from '../kb/entities/kb-document.entity'
import { KbProductEntity } from '../kb/entities/kb-product.entity'
import { PermissionRegistry } from '../system/permissions'
import { BidProjectEntity } from './entities/bid-project.entity'
import { BidProposalEntity } from './entities/bid-proposal.entity'
import { BidStylePresetEntity } from './entities/bid-style-preset.entity'
import { BID_MODULE_NAME, BID_PERMISSIONS } from './permissions'
import { BidProjectController } from './project/bid-project.controller'
import { BidProjectService } from './project/bid-project.service'
import { BidProposalController } from './proposal/bid-proposal.controller'
import { BidProposalService } from './proposal/bid-proposal.service'
import { BidStylePresetController } from './style-preset/bid-style-preset.controller'
import { BidStylePresetService } from './style-preset/bid-style-preset.service'
import { BidTaskHandler } from './worker/bid-task.handler'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      BidProjectEntity,
      BidProposalEntity,
      BidStylePresetEntity,
      FileAssetEntity,
      KbDocumentEntity,
      KbProductEntity,
    ]),
  ],
  controllers: [
    BidProjectController,
    BidProposalController,
    BidStylePresetController,
  ],
  providers: [
    BidProjectService,
    BidProposalService,
    BidStylePresetService,
    BidTaskHandler,
  ],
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
