/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户级配置覆盖控制器：供租户管理员维护本租户专属业务参数（暗标样式/导出审批阈值/通知 Webhook 等）
 */

import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import { TENANT_PERMISSION_CODES } from '../permissions'
import { TenantConfigUpsertDto } from './dto/tenant-config.dto'
import { TenantConfigService } from './tenant-config.service'

@ApiTags('租户中心 - 租户配置')
@Controller('tenant/config')
export class TenantConfigController {
  constructor(private readonly tenantConfigService: TenantConfigService) {}

  @Get('list')
  @ApiOperation({ summary: '查询当前租户配置项列表（敏感值自动脱敏）' })
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF)
  list() {
    return this.tenantConfigService.list()
  }

  @Put('upsert')
  @ApiOperation({ summary: '新增或更新租户配置项（敏感项自动加密存储）' })
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF)
  @OperateLog('租户配置', '更新租户配置')
  upsert(@Body() dto: TenantConfigUpsertDto) {
    return this.tenantConfigService.upsert(dto)
  }

  @Delete(':configKey')
  @ApiOperation({ summary: '删除租户配置项' })
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF)
  @OperateLog('租户配置', '删除租户配置')
  remove(@Param('configKey') configKey: string) {
    return this.tenantConfigService.remove(configKey)
  }
}
