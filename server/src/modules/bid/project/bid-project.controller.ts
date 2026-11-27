/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 标书项目控制器：租户隔离 CRUD、多方案聚合、招标文件 AI 解析入队、要求校对与原文预览、大纲生成与权益导出
 */
import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { CurrentUser, type AuthUser } from '../../../common/decorators/current-user.decorator'
import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { BID_PERMISSION_CODES } from '../permissions'
import { BidProjectService } from './bid-project.service'
import {
  BidProjectCreateDto,
  BidProjectGenerateDto,
  BidProjectPageDto,
  BidProjectParseTenderDto,
  BidProjectRequirementsDto,
  BidProjectUpdateDto,
} from './dto/bid-project.dto'
import type {
  BidExportVo,
  BidGenerateResultVo,
  BidProjectVo,
  BidTenderParseEnqueueVo,
  BidTenderPreviewVo,
} from './dto/bid-project.dto'

@ApiTags('标书项目')
@Controller('bid/project')
export class BidProjectController {
  constructor(private readonly bidProjectService: BidProjectService) {}

  @ApiOperation({ summary: '标书项目分页列表（租户隔离，聚合下属方案摘要）' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get('page')
  async getPage(@Query() dto: BidProjectPageDto): Promise<PageResult<BidProjectVo>> {
    return this.bidProjectService.getPage(dto)
  }

  @ApiOperation({ summary: '单查标书项目详情（租户隔离）' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get('get')
  async get(@Query('id') id: string): Promise<BidProjectVo> {
    return this.bidProjectService.get(id)
  }

  @ApiOperation({ summary: '新建标书项目（租户内编号唯一）' })
  @OperateLog('标书项目', '新增标书项目')
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_CREATE)
  @Post('create')
  async create(@Body() dto: BidProjectCreateDto): Promise<string> {
    return this.bidProjectService.create(dto)
  }

  @ApiOperation({ summary: '更新标书项目（支持附件与项目类型更新）' })
  @OperateLog('标书项目', '修改标书项目')
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_UPDATE)
  @Put('update')
  async update(@Body() dto: BidProjectUpdateDto): Promise<void> {
    await this.bidProjectService.update(dto)
  }

  @ApiOperation({ summary: '删除标书项目' })
  @OperateLog('标书项目', '删除标书项目')
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_DELETE)
  @Delete('delete/:id')
  async remove(@Param('id') id: string): Promise<void> {
    await this.bidProjectService.remove(id)
  }

  @ApiOperation({ summary: '触发招标文件/清单/图纸 AI 异步解析（预冻结积分并入队 Worker）' })
  @OperateLog('标书项目', '发起招标文件 AI 解析')
  @RequirePermissions(BID_PERMISSION_CODES.TENDER_PARSE)
  @Post(':id/parse-tender')
  async parseTender(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BidProjectParseTenderDto,
  ): Promise<BidTenderParseEnqueueVo> {
    return this.bidProjectService.parseTender(id, user.id, dto)
  }

  @ApiOperation({ summary: '人工校对并保存招标要求、组成目录、评分标准与清单/图纸摘要' })
  @OperateLog('标书项目', '校对保存招标要求')
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_UPDATE)
  @Put(':id/requirements')
  async updateRequirements(
    @Param('id') id: string,
    @Body() dto: BidProjectRequirementsDto,
  ): Promise<BidProjectVo> {
    return this.bidProjectService.updateRequirements(id, dto)
  }

  @ApiOperation({ summary: '获取招标文件预签名预览 URL 与解析 Markdown 原文（Step 2 左栏对照）' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get(':id/tender-preview-url')
  async getTenderPreview(@Param('id') id: string): Promise<BidTenderPreviewVo> {
    return this.bidProjectService.getTenderPreview(id)
  }

  @ApiOperation({ summary: 'AI 生成标书大纲（预扣 10 共享积分；simulateFail=true 测失败退还）' })
  @OperateLog('标书项目', 'AI 生成标书大纲')
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_GENERATE)
  @Post(':id/generate')
  async generate(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BidProjectGenerateDto,
  ): Promise<BidGenerateResultVo> {
    return this.bidProjectService.generateOutline(id, user.id, dto)
  }

  @ApiOperation({ summary: '导出标书大纲（校验套餐 featureExport 开关）' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get(':id/export')
  async exportMarkdown(@Param('id') id: string): Promise<BidExportVo> {
    return this.bidProjectService.exportMarkdown(id)
  }
}
