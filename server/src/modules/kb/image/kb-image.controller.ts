/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业图库控制器
 */

import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { KB_PERMISSION_CODES } from '../permissions'
import {
  KbImageCreateDto,
  KbImageExtractFromDocDto,
  KbImagePageDto,
  KbImageUpdateDto,
  type KbImageVo,
} from './dto/kb-image.dto'
import { KbImageService } from './kb-image.service'

@ApiTags('知识库图片素材')
@Controller('kb/images')
export class KbImageController {
  constructor(private readonly imageService: KbImageService) {}

  @ApiOperation({ summary: '图片素材分页列表' })
  @RequirePermissions(KB_PERMISSION_CODES.IMAGE_QUERY)
  @Get('page')
  async getPage(@Query() dto: KbImagePageDto): Promise<PageResult<KbImageVo>> {
    return this.imageService.getPage(dto)
  }

  @ApiOperation({ summary: '上传图片入库' })
  @OperateLog('知识库图库', '新增图片素材')
  @RequirePermissions(KB_PERMISSION_CODES.IMAGE_CREATE)
  @Post()
  async create(@Body() dto: KbImageCreateDto): Promise<KbImageVo> {
    return this.imageService.create(dto)
  }

  @ApiOperation({ summary: '从已有文档素材异步抽图入库' })
  @OperateLog('知识库图库', '文档抽图')
  @RequirePermissions(KB_PERMISSION_CODES.IMAGE_CREATE)
  @Post('extract-from-doc')
  async extractFromDoc(@Body() dto: KbImageExtractFromDocDto): Promise<{ taskId: string }> {
    return this.imageService.extractFromDoc(dto)
  }

  @ApiOperation({ summary: '更新图片标题与图注' })
  @OperateLog('知识库图库', '更新图片素材')
  @RequirePermissions(KB_PERMISSION_CODES.IMAGE_CREATE)
  @Put(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: KbImageUpdateDto): Promise<KbImageVo> {
    return this.imageService.update(id, dto)
  }

  @ApiOperation({ summary: '删除图片素材' })
  @OperateLog('知识库图库', '删除图片素材')
  @RequirePermissions(KB_PERMISSION_CODES.IMAGE_DELETE)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.imageService.remove(id)
  }
}
