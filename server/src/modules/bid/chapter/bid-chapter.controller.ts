/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 标书目录与章节正文控制器：覆盖 Step 3 量化目录编排与 Step 4 流式写作、划词微调、版本回溯及单章 Word 导出
 */
import { Body, Controller, Get, Param, Post, Put, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'

import { CurrentUser, type AuthUser } from '../../../common/decorators/current-user.decorator'
import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import { BID_PERMISSION_CODES } from '../permissions'
import { BidChapterService } from './bid-chapter.service'
import {
  BidChapterBatchSaveDto,
  BidChapterGenerateDto,
  BidChapterGenerateImageDto,
  BidChapterSaveContentDto,
  BidInlineEditDto,
  BidOutlineGenerateDto,
  BidProposalGenerateAllDto,
  type BidChapterDetailVo,
  type BidChapterGeneratedImageVo,
  type BidChapterTreeResultVo,
  type BidChapterVersionVo,
} from './dto/bid-chapter.dto'

@ApiTags('标书目录与章节正文')
@Controller('bid')
export class BidChapterController {
  constructor(private readonly chapterService: BidChapterService) {}

  @ApiOperation({ summary: 'AI 生成量化标书目录树（入队 Worker 异步执行）' })
  @OperateLog('标书目录', 'AI 生成标书目录')
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_GENERATE)
  @Post('proposal/:id/outline/generate')
  async generateOutline(
    @Param('id') proposalId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BidOutlineGenerateDto,
  ): Promise<{ taskId: string }> {
    return this.chapterService.enqueueOutlineGenerate(proposalId, user.id, dto)
  }

  @ApiOperation({ summary: '查询方案完整标书目录树及体量汇总' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get('proposal/:id/chapters/tree')
  async getChaptersTree(@Param('id') proposalId: string): Promise<BidChapterTreeResultVo> {
    return this.chapterService.getTree(proposalId)
  }

  @ApiOperation({ summary: '批量保存标书目录树（增删改、排序、自动编序号、按比例重设总页数）' })
  @OperateLog('标书目录', '批量保存目录树')
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_MANAGE)
  @Put('proposal/:id/chapters/batch')
  async batchSaveChapters(
    @Param('id') proposalId: string,
    @Body() dto: BidChapterBatchSaveDto,
  ): Promise<BidChapterTreeResultVo> {
    return this.chapterService.batchSaveChapters(proposalId, dto)
  }

  @ApiOperation({ summary: '全篇一键分章生成正文（预冻结全部待写章积分，Worker 逐章分步核销）' })
  @OperateLog('标书正文', '全篇一键生成正文')
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_GENERATE)
  @Post('proposal/:id/generate-all')
  async generateAll(
    @Param('id') proposalId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BidProposalGenerateAllDto,
  ): Promise<{ taskId: string, chapterCount: number }> {
    return this.chapterService.enqueueGenerateAll(proposalId, user.id, dto)
  }

  @ApiOperation({ summary: '单查标书章节正文详情与最新 RAG 溯源' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get('chapter/:id')
  async getChapter(@Param('id') id: string): Promise<BidChapterDetailVo> {
    return this.chapterService.getChapter(id)
  }

  @ApiOperation({ summary: '手工保存章节 Tiptap 正文并生成历史版本快照' })
  @OperateLog('标书正文', '手工保存章节正文')
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_MANAGE)
  @Put('chapter/:id')
  async saveChapter(
    @Param('id') id: string,
    @Body() dto: BidChapterSaveContentDto,
  ): Promise<BidChapterDetailVo> {
    return this.chapterService.saveChapterContent(id, dto)
  }

  @ApiOperation({ summary: '触发单章 AI 流式生成/重写（返回 taskId 供前端建连 SSE）' })
  @OperateLog('标书正文', 'AI 生成单章正文')
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_GENERATE)
  @Post('chapter/:id/generate')
  async generateChapter(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BidChapterGenerateDto,
  ): Promise<{ taskId: string }> {
    return this.chapterService.enqueueChapterGenerate(id, user.id, dto)
  }

  @ApiOperation({ summary: 'Tiptap 划词 AI 微调（改写/扩写 150%/缩写 50%/转表格/流程图）' })
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_GENERATE)
  @Post('chapter/:id/inline-edit')
  async inlineEdit(
    @Param('id') id: string,
    @Body() dto: BidInlineEditDto,
  ): Promise<{ resultText: string, wordCount: number }> {
    return this.chapterService.inlineEdit(id, dto)
  }

  @ApiOperation({ summary: 'AI 生成当前章节工程配图并沉淀至企业图库' })
  @OperateLog('标书正文', 'AI 生成章节配图')
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_GENERATE)
  @Post('chapter/:id/generate-image')
  async generateImage(
    @Param('id') id: string,
    @Body() dto: BidChapterGenerateImageDto,
  ): Promise<BidChapterGeneratedImageVo> {
    return this.chapterService.generateChapterImage(id, dto)
  }

  @ApiOperation({ summary: '查询章节历史版本与 RAG 溯源记录' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Get('chapter/:id/versions')
  async listVersions(@Param('id') id: string): Promise<BidChapterVersionVo[]> {
    return this.chapterService.listVersions(id)
  }

  @ApiOperation({ summary: '回滚章节至指定历史版本' })
  @OperateLog('标书正文', '回滚章节历史版本')
  @RequirePermissions(BID_PERMISSION_CODES.CHAPTER_MANAGE)
  @Post('chapter/:id/versions/:versionId/restore')
  async restoreVersion(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ): Promise<BidChapterDetailVo> {
    return this.chapterService.restoreVersion(id, versionId)
  }

  @ApiOperation({ summary: '单章导出 Word (.docx)' })
  @RequirePermissions(BID_PERMISSION_CODES.PROJECT_QUERY)
  @Post('chapter/:id/export-docx')
  async exportChapterDocx(
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, buffer } = await this.chapterService.exportChapterDocx(id)
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`)
    res.send(buffer)
  }
}
