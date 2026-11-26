/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户异步任务控制器：提供分页、详情、取消及 SSE 实时进度流式订阅端点
 */

import { Controller, Get, type MessageEvent, Param, ParseUUIDPipe, Post, Query, Sse } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import type { Observable } from 'rxjs'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import { INFRA_PERMISSION_CODES } from '../permissions'
import { AsyncTaskPageDto } from './dto/task.dto'
import { TenantTaskService } from './tenant-task.service'

@ApiTags('基础设施 - 异步任务中心')
@Controller('infra/tasks')
export class TenantTaskController {
  constructor(private readonly taskService: TenantTaskService) {}

  @Get('page')
  @ApiOperation({ summary: '分页查询当前租户异步任务' })
  @RequirePermissions(INFRA_PERMISSION_CODES.TASK_QUERY)
  getPage(@Query() dto: AsyncTaskPageDto) {
    return this.taskService.getPage(dto)
  }

  @Get(':id')
  @ApiOperation({ summary: '查询异步任务详情（强租户隔离）' })
  @RequirePermissions(INFRA_PERMISSION_CODES.TASK_QUERY)
  getDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.taskService.getDetail(id)
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: '取消排队中或执行中的异步任务并解冻积分' })
  @RequirePermissions(INFRA_PERMISSION_CODES.TASK_CANCEL)
  @OperateLog('异步任务', '取消任务')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.taskService.cancel(id)
  }

  @Sse(':id/stream')
  @ApiOperation({ summary: 'SSE 实时订阅任务进度与 AI 流式输出（路由尾缀 /stream 匹配网关禁缓冲规则）' })
  @RequirePermissions(INFRA_PERMISSION_CODES.TASK_QUERY)
  stream(@Param('id', ParseUUIDPipe) id: string): Promise<Observable<MessageEvent>> {
    return this.taskService.createTaskStream(id)
  }
}
