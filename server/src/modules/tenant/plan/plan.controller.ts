/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 套餐控制器：平台管理 CRUD（@PlatformOnly）与租户自助在售列表（@SkipSubscriptionCheck）
 */
import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { PlatformOnly } from '../../../common/decorators/platform-only.decorator'
import { SkipSubscriptionCheck } from '../../../common/decorators/skip-subscription.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { TENANT_PERMISSION_CODES } from '../permissions'
import { PlanCreateDto, PlanPageDto, PlanUpdateDto } from './dto/plan.dto'
import type { PlanVo } from './dto/plan.dto'
import { PlanService } from './plan.service'

@ApiTags('订阅套餐')
@Controller('tenant/plan')
export class PlanController {
  constructor(private readonly planService: PlanService) {}

  @ApiOperation({ summary: '套餐分页列表（平台管理）' })
  @PlatformOnly()
  @RequirePermissions(TENANT_PERMISSION_CODES.PLAN_QUERY)
  @Get('page')
  async getPage(@Query() dto: PlanPageDto): Promise<PageResult<PlanVo>> {
    return this.planService.getPage(dto)
  }

  @ApiOperation({ summary: '在售套餐列表（租户自助订阅页消费）' })
  @SkipSubscriptionCheck()
  @Get('list')
  async listActive(): Promise<PlanVo[]> {
    return this.planService.listActive()
  }

  @ApiOperation({ summary: '新增套餐' })
  @PlatformOnly()
  @OperateLog('套餐管理', '新增套餐')
  @RequirePermissions(TENANT_PERMISSION_CODES.PLAN_CREATE)
  @Post('create')
  async create(@Body() dto: PlanCreateDto): Promise<string> {
    return this.planService.create(dto)
  }

  @ApiOperation({ summary: '更新套餐' })
  @PlatformOnly()
  @OperateLog('套餐管理', '修改套餐')
  @RequirePermissions(TENANT_PERMISSION_CODES.PLAN_UPDATE)
  @Put('update')
  async update(@Body() dto: PlanUpdateDto): Promise<void> {
    await this.planService.update(dto)
  }

  @ApiOperation({ summary: '删除套餐' })
  @PlatformOnly()
  @OperateLog('套餐管理', '删除套餐')
  @RequirePermissions(TENANT_PERMISSION_CODES.PLAN_DELETE)
  @Delete('delete/:id')
  async remove(@Param('id') id: string): Promise<void> {
    await this.planService.remove(id)
  }
}
