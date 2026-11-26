/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库目录树控制器
 */

import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import { KB_PERMISSION_CODES } from '../permissions'
import {
  KbCategoryCreateDto,
  KbCategoryTreeQueryDto,
  KbCategoryUpdateDto,
  type KbCategoryTreeNodeVo,
} from './dto/kb-category.dto'
import { KbCategoryService } from './kb-category.service'

@ApiTags('知识库目录')
@Controller('kb/categories')
export class KbCategoryController {
  constructor(private readonly categoryService: KbCategoryService) {}

  @ApiOperation({ summary: '获取指定知识库类型的目录树' })
  @RequirePermissions(
    KB_PERMISSION_CODES.CATEGORY_MANAGE,
    KB_PERMISSION_CODES.DOC_QUERY,
    KB_PERMISSION_CODES.IMAGE_QUERY,
    KB_PERMISSION_CODES.PRODUCT_QUERY,
  )
  @Get('tree')
  async getTree(@Query() query: KbCategoryTreeQueryDto): Promise<KbCategoryTreeNodeVo[]> {
    return this.categoryService.getTree(query.kbType)
  }

  @ApiOperation({ summary: '新增知识库目录' })
  @OperateLog('知识库目录', '新增知识库目录')
  @RequirePermissions(KB_PERMISSION_CODES.CATEGORY_MANAGE)
  @Post()
  async create(@Body() dto: KbCategoryCreateDto): Promise<KbCategoryTreeNodeVo> {
    return this.categoryService.create(dto)
  }

  @ApiOperation({ summary: '更新知识库目录' })
  @OperateLog('知识库目录', '更新知识库目录')
  @RequirePermissions(KB_PERMISSION_CODES.CATEGORY_MANAGE)
  @Put()
  async update(@Body() dto: KbCategoryUpdateDto): Promise<KbCategoryTreeNodeVo> {
    return this.categoryService.update(dto)
  }

  @ApiOperation({ summary: '删除知识库目录' })
  @OperateLog('知识库目录', '删除知识库目录')
  @RequirePermissions(KB_PERMISSION_CODES.CATEGORY_MANAGE)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.categoryService.remove(id)
  }
}
