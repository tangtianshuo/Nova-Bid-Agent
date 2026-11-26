/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业文档素材控制器
 */

import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { KB_PERMISSION_CODES } from '../permissions'
import {
  KbDocumentCreateDto,
  KbDocumentPageDto,
  KbDocumentReparseDto,
  type KbDocumentChunkVo,
  type KbDocumentVo,
} from './dto/kb-document.dto'
import { KbDocumentService } from './kb-document.service'

@ApiTags('知识库文档素材')
@Controller('kb/documents')
export class KbDocumentController {
  constructor(private readonly docService: KbDocumentService) {}

  @ApiOperation({ summary: '文档素材分页列表' })
  @RequirePermissions(KB_PERMISSION_CODES.DOC_QUERY)
  @Get('page')
  async getPage(@Query() dto: KbDocumentPageDto): Promise<PageResult<KbDocumentVo>> {
    return this.docService.getPage(dto)
  }

  @ApiOperation({ summary: '创建文档素材并触发异步解析切片' })
  @OperateLog('知识库文档', '新增文档素材')
  @RequirePermissions(KB_PERMISSION_CODES.DOC_CREATE)
  @Post()
  async create(@Body() dto: KbDocumentCreateDto): Promise<KbDocumentVo> {
    return this.docService.create(dto)
  }

  @ApiOperation({ summary: '重新解析文档素材' })
  @OperateLog('知识库文档', '重解析文档素材')
  @RequirePermissions(KB_PERMISSION_CODES.DOC_CREATE)
  @Post(':id/reparse')
  async reparse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: KbDocumentReparseDto,
  ): Promise<KbDocumentVo> {
    return this.docService.reparse(id, dto)
  }

  @ApiOperation({ summary: '预览文档解析切片' })
  @RequirePermissions(KB_PERMISSION_CODES.DOC_QUERY)
  @Get(':id/chunks')
  async getChunks(@Param('id', ParseUUIDPipe) id: string): Promise<KbDocumentChunkVo[]> {
    return this.docService.getChunks(id)
  }

  @ApiOperation({ summary: '删除文档素材（联动清理向量切片）' })
  @OperateLog('知识库文档', '删除文档素材')
  @RequirePermissions(KB_PERMISSION_CODES.DOC_DELETE)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.docService.remove(id)
  }
}
