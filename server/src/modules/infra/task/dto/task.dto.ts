/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户异步任务查询 DTO 与视图对象
 */

import { ApiPropertyOptional } from '@nestjs/swagger'
import { IsIn, IsOptional, IsString } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { AsyncTaskStatus } from '../../entities/async-task.entity'

export class AsyncTaskPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '任务类型筛选' })
  @IsOptional()
  @IsString()
  taskType?: string

  @ApiPropertyOptional({ description: '任务状态筛选', enum: ['pending', 'running', 'completed', 'failed', 'cancelled'] })
  @IsOptional()
  @IsIn(['pending', 'running', 'completed', 'failed', 'cancelled'])
  status?: AsyncTaskStatus

  @ApiPropertyOptional({ description: '关联业务类型' })
  @IsOptional()
  @IsString()
  bizType?: string

  @ApiPropertyOptional({ description: '关联业务 ID' })
  @IsOptional()
  @IsString()
  bizId?: string
}

export interface AsyncTaskVo {
  id: string
  operatorId: string | null
  taskType: string
  bizType: string | null
  bizId: string | null
  status: AsyncTaskStatus
  progress: number
  stageMessage: string | null
  resultSummary: Record<string, unknown> | null
  errorCode: string | null
  errorMessage: string | null
  creditReservationId: string | null
  startedAt: Date | null
  finishedAt: Date | null
  createTime: Date
}
