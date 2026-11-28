/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书业务模块：装配项目、多方案、暗标样式方案、章节与版本、工程附表、导出审批、Agent + 可插拔 Skill 及 Worker 处理器
 */
import { Module, OnModuleInit } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { FileAssetEntity } from '../infra/entities/file-asset.entity'
import { KbDocumentEntity } from '../kb/entities/kb-document.entity'
import { KbImageEntity } from '../kb/entities/kb-image.entity'
import { KbProductEntity } from '../kb/entities/kb-product.entity'
import { DeptEntity } from '../system/entities/dept.entity'
import { UserEntity } from '../system/entities/user.entity'
import { PermissionRegistry } from '../system/permissions'
import { BidInlineEditAgent } from './agent/orchestrator/bid-inline-edit.agent'
import { BidOutlineAgent } from './agent/orchestrator/bid-outline.agent'
import { BidWriterAgent } from './agent/orchestrator/bid-writer.agent'
import { AppendixTableSkill } from './agent/skills/appendix-table.skill'
import { ChapterIdeaSkill } from './agent/skills/chapter-idea.skill'
import { ChapterIllustrationSkill } from './agent/skills/chapter-illustration.skill'
import { ChapterWriteSkill } from './agent/skills/chapter-write.skill'
import { DarkBidAuditSkill } from './agent/skills/dark-bid-audit.skill'
import { OutlinePlanSkill } from './agent/skills/outline-plan.skill'
import { OutlineRefineSkill } from './agent/skills/outline-refine.skill'
import { SelectionEditSkill } from './agent/skills/selection-edit.skill'
import { BidAppendixController } from './appendix/bid-appendix.controller'
import { BidAppendixService } from './appendix/bid-appendix.service'
import { BidAuditController } from './audit/bid-audit.controller'
import { BidAuditService } from './audit/bid-audit.service'
import { BidChapterController } from './chapter/bid-chapter.controller'
import { BidChapterService } from './chapter/bid-chapter.service'
import { BidDashboardController } from './dashboard/bid-dashboard.controller'
import { BidDashboardService } from './dashboard/bid-dashboard.service'
import { BidAppendixTableEntity } from './entities/bid-appendix-table.entity'
import { BidChapterVersionEntity } from './entities/bid-chapter-version.entity'
import { BidChapterEntity } from './entities/bid-chapter.entity'
import { BidExportApprovalEntity } from './entities/bid-export-approval.entity'
import { BidProjectEntity } from './entities/bid-project.entity'
import { BidProposalEntity } from './entities/bid-proposal.entity'
import { BidStylePresetEntity } from './entities/bid-style-preset.entity'
import { BidExportApprovalController } from './export-approval/bid-export-approval.controller'
import { BidExportApprovalService } from './export-approval/bid-export-approval.service'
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
      BidChapterEntity,
      BidChapterVersionEntity,
      BidAppendixTableEntity,
      BidExportApprovalEntity,
      FileAssetEntity,
      KbDocumentEntity,
      KbImageEntity,
      KbProductEntity,
      DeptEntity,
      UserEntity,
    ]),
  ],
  controllers: [
    BidProjectController,
    BidProposalController,
    BidStylePresetController,
    BidChapterController,
    BidAppendixController,
    BidAuditController,
    BidExportApprovalController,
    BidDashboardController,
  ],
  providers: [
    BidProjectService,
    BidProposalService,
    BidStylePresetService,
    OutlinePlanSkill,
    OutlineRefineSkill,
    ChapterIdeaSkill,
    ChapterWriteSkill,
    SelectionEditSkill,
    AppendixTableSkill,
    ChapterIllustrationSkill,
    DarkBidAuditSkill,
    BidOutlineAgent,
    BidWriterAgent,
    BidInlineEditAgent,
    BidChapterService,
    BidAppendixService,
    BidAuditService,
    BidExportApprovalService,
    BidDashboardService,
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
