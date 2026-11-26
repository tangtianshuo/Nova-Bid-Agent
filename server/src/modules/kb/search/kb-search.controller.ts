/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 企业知识库混合检索控制器
 */

import { Body, Controller, Post } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { RequirePermissions } from '../../system/permissions'
import { KB_PERMISSION_CODES } from '../permissions'
import { KbSearchDto, type KbSearchHitVo } from './dto/kb-search.dto'
import { KbSearchService } from './kb-search.service'

@ApiTags('知识库混合检索')
@Controller('kb/search')
export class KbSearchController {
  constructor(private readonly searchService: KbSearchService) {}

  @ApiOperation({ summary: '多租户向量 + 全文混合检索' })
  @RequirePermissions(KB_PERMISSION_CODES.SEARCH_QUERY)
  @Post()
  async search(@Body() dto: KbSearchDto): Promise<KbSearchHitVo[]> {
    return this.searchService.search(dto)
  }
}
