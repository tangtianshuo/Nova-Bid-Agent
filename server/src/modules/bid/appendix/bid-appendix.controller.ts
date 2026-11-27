/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 工程专项附表控制器：预设表样、方案附表查询、批量异步生成、编辑/删除与一键插入章节
 */
import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { CurrentUser, type AuthUser } from '../../../common/decorators/current-user.decorator'
import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import { BID_PERMISSION_CODES } from '../permissions'
import { BidAppendixService } from './bid-appendix.service'
import {
  BidAppendixGenerateBatchDto,
  BidAppendixInsertChapterDto,
  BidAppendixUpdateDto,
  type BidAppendixTableVo,
} from './dto/bid-appendix.dto'

@ApiTags('工程专项附表')
@Controller('bid')
export class BidAppendixController {
  constructor(private readonly appendixService: BidAppendixService) {}

  @ApiOperation({ summary: '查询 5 类工程专项附表系统预设表样' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get('appendix/presets')
  getPresets() {
    return this.appendixService.getPresets()
  }

  @ApiOperation({ summary: '查询方案下全部已生成工程附表' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get('proposal/:id/appendix/list')
  async listByProposal(@Param('id') proposalId: string): Promise<BidAppendixTableVo[]> {
    return this.appendixService.listByProposal(proposalId)
  }

  @ApiOperation({ summary: '批量生成工程专项附表（异步入队 Worker）' })
  @OperateLog('工程附表', '批量生成工程附表')
  @RequirePermissions(BID_PERMISSION_CODES.APPENDIX_MANAGE)
  @Post('proposal/:id/appendix/generate')
  async generate(
    @Param('id') proposalId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BidAppendixGenerateBatchDto,
  ): Promise<{ taskId: string }> {
    return this.appendixService.enqueueGenerate(proposalId, user.id, dto)
  }

  @ApiOperation({ summary: '更新工程附表表头与行数据' })
  @OperateLog('工程附表', '修改工程附表')
  @RequirePermissions(BID_PERMISSION_CODES.APPENDIX_MANAGE)
  @Put('appendix/:id')
  async update(
    @Param('id') id: string,
    @Body() dto: BidAppendixUpdateDto,
  ): Promise<BidAppendixTableVo> {
    return this.appendixService.update(id, dto)
  }

  @ApiOperation({ summary: '删除工程附表' })
  @OperateLog('工程附表', '删除工程附表')
  @RequirePermissions(BID_PERMISSION_CODES.APPENDIX_MANAGE)
  @Delete('appendix/:id')
  async remove(@Param('id') id: string): Promise<void> {
    await this.appendixService.remove(id)
  }

  @ApiOperation({ summary: '一键将工程附表插入指定章节正文' })
  @OperateLog('工程附表', '附表插入章节')
  @RequirePermissions(BID_PERMISSION_CODES.APPENDIX_MANAGE)
  @Post('appendix/:id/insert-to-chapter')
  async insertToChapter(
    @Param('id') id: string,
    @Body() dto: BidAppendixInsertChapterDto,
  ): Promise<void> {
    await this.appendixService.insertToChapter(id, dto.chapterId)
  }
}
