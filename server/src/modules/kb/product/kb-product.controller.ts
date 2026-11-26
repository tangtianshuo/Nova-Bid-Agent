/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业结构化产品库控制器
 */

import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { KB_PERMISSION_CODES } from '../permissions'
import {
  KbProductAiImportDto,
  KbProductCreateDto,
  KbProductPageDto,
  KbProductUpdateDto,
  type KbProductVo,
} from './dto/kb-product.dto'
import { KbProductService } from './kb-product.service'

@ApiTags('知识库产品素材')
@Controller('kb/products')
export class KbProductController {
  constructor(private readonly productService: KbProductService) {}

  @ApiOperation({ summary: '产品素材分页列表' })
  @RequirePermissions(KB_PERMISSION_CODES.PRODUCT_QUERY)
  @Get('page')
  async getPage(@Query() dto: KbProductPageDto): Promise<PageResult<KbProductVo>> {
    return this.productService.getPage(dto)
  }

  @ApiOperation({ summary: '新增单条产品素材' })
  @OperateLog('知识库产品', '新增产品素材')
  @RequirePermissions(KB_PERMISSION_CODES.PRODUCT_CREATE)
  @Post()
  async create(@Body() dto: KbProductCreateDto): Promise<KbProductVo> {
    return this.productService.create(dto)
  }

  @ApiOperation({ summary: '更新产品素材' })
  @OperateLog('知识库产品', '更新产品素材')
  @RequirePermissions(KB_PERMISSION_CODES.PRODUCT_UPDATE)
  @Put(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: KbProductUpdateDto): Promise<KbProductVo> {
    return this.productService.update(id, dto)
  }

  @ApiOperation({ summary: '删除产品素材' })
  @OperateLog('知识库产品', '删除产品素材')
  @RequirePermissions(KB_PERMISSION_CODES.PRODUCT_DELETE)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.productService.remove(id)
  }

  @ApiOperation({ summary: 'AI 分析录入产品素材（异步抽取批量入库）' })
  @OperateLog('知识库产品', 'AI 分析录入产品')
  @RequirePermissions(KB_PERMISSION_CODES.PRODUCT_CREATE)
  @Post('ai-import')
  async aiImport(@Body() dto: KbProductAiImportDto): Promise<{ taskId: string }> {
    return this.productService.aiImport(dto)
  }
}
