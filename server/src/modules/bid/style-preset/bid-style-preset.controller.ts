/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 暗标排版样式方案控制器：租户级样式预设列表与增删改
 */
import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import { BID_PERMISSION_CODES } from '../permissions'
import { BidStylePresetService } from './bid-style-preset.service'
import {
  BidStylePresetCreateDto,
  BidStylePresetUpdateDto,
  type BidStylePresetVo,
} from './dto/bid-style-preset.dto'

@ApiTags('暗标样式方案')
@Controller('bid/style-preset')
export class BidStylePresetController {
  constructor(private readonly stylePresetService: BidStylePresetService) {}

  @ApiOperation({ summary: '查询当前租户全部暗标样式方案' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get()
  async list(): Promise<BidStylePresetVo[]> {
    return this.stylePresetService.list()
  }

  @ApiOperation({ summary: '新增暗标样式方案' })
  @OperateLog('暗标样式方案', '新增样式方案')
  @RequirePermissions(BID_PERMISSION_CODES.STYLE_MANAGE)
  @Post()
  async create(@Body() dto: BidStylePresetCreateDto): Promise<BidStylePresetVo> {
    return this.stylePresetService.create(dto)
  }

  @ApiOperation({ summary: '更新暗标样式方案' })
  @OperateLog('暗标样式方案', '修改样式方案')
  @RequirePermissions(BID_PERMISSION_CODES.STYLE_MANAGE)
  @Put()
  async update(@Body() dto: BidStylePresetUpdateDto): Promise<BidStylePresetVo> {
    return this.stylePresetService.update(dto)
  }

  @ApiOperation({ summary: '删除暗标样式方案' })
  @OperateLog('暗标样式方案', '删除样式方案')
  @RequirePermissions(BID_PERMISSION_CODES.STYLE_MANAGE)
  @Delete(':id')
  async remove(@Param('id') id: string): Promise<void> {
    await this.stylePresetService.remove(id)
  }
}
