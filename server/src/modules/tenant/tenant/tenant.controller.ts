/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户管理控制器：平台级租户 CRUD / 切换器下拉（@PlatformOnly）与个人租户原地升级企业接口
 */
import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { PlatformOnly } from '../../../common/decorators/platform-only.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { TENANT_PERMISSION_CODES } from '../permissions'
import {
  TenantAiConfigDto,
  TenantCreateDto,
  TenantPageDto,
  TenantUpdateDto,
  UpgradeEnterpriseDto,
} from './dto/tenant.dto'
import type { TenantAiConfigTestVo, TenantAiConfigVo, TenantSimpleVo, TenantVo } from './dto/tenant.dto'
import { TenantService } from './tenant.service'

@ApiTags('租户管理')
@Controller('tenant/tenant')
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  @ApiOperation({ summary: '租户分页列表（平台管理）' })
  @PlatformOnly()
  @RequirePermissions(TENANT_PERMISSION_CODES.TENANT_QUERY)
  @Get('page')
  async getPage(@Query() dto: TenantPageDto): Promise<PageResult<TenantVo>> {
    return this.tenantService.getPage(dto)
  }

  @ApiOperation({ summary: '启用租户下拉列表（平台管理员切换用）' })
  @PlatformOnly()
  @RequirePermissions(TENANT_PERMISSION_CODES.TENANT_QUERY)
  @Get('list')
  async listEnabled(): Promise<TenantSimpleVo[]> {
    return this.tenantService.listEnabled()
  }

  @ApiOperation({ summary: '平台创建租户（代开）' })
  @PlatformOnly()
  @OperateLog('租户管理', '创建租户')
  @RequirePermissions(TENANT_PERMISSION_CODES.TENANT_CREATE)
  @Post('create')
  async create(@Body() dto: TenantCreateDto): Promise<string> {
    return this.tenantService.create(dto)
  }

  @ApiOperation({ summary: '更新租户信息与启停态' })
  @PlatformOnly()
  @OperateLog('租户管理', '更新租户')
  @RequirePermissions(TENANT_PERMISSION_CODES.TENANT_UPDATE)
  @Put('update')
  async update(@Body() dto: TenantUpdateDto): Promise<void> {
    await this.tenantService.update(dto)
  }

  @ApiOperation({ summary: '软删空租户（平台租户/有用户禁删）' })
  @PlatformOnly()
  @OperateLog('租户管理', '删除租户')
  @RequirePermissions(TENANT_PERMISSION_CODES.TENANT_DELETE)
  @Delete('delete/:id')
  async remove(@Param('id') id: string): Promise<void> {
    await this.tenantService.remove(id)
  }

  @ApiOperation({ summary: '个人租户原地升级为企业租户' })
  @OperateLog('租户管理', '升级为企业租户')
  @RequirePermissions(TENANT_PERMISSION_CODES.SUBSCRIPTION_SELF)
  @Post('upgrade-enterprise')
  async upgradeEnterprise(@Body() dto: UpgradeEnterpriseDto): Promise<TenantVo> {
    return this.tenantService.upgradeToEnterprise(dto)
  }

  @ApiOperation({ summary: '查询指定租户的 AI 网关配置（脱敏，平台管理）' })
  @PlatformOnly()
  @RequirePermissions(TENANT_PERMISSION_CODES.TENANT_QUERY)
  @Get(':id/ai-config')
  async getAiConfig(@Param('id') id: string): Promise<TenantAiConfigVo> {
    return this.tenantService.getAiConfig(id)
  }

  @ApiOperation({ summary: '配置指定租户的 AI 网关 / New-API 密钥（平台管理）' })
  @PlatformOnly()
  @OperateLog('租户管理', '配置租户AI网关')
  @RequirePermissions(TENANT_PERMISSION_CODES.TENANT_UPDATE)
  @Put(':id/ai-config')
  async saveAiConfig(
    @Param('id') id: string,
    @Body() dto: TenantAiConfigDto,
  ): Promise<TenantAiConfigVo> {
    return this.tenantService.saveAiConfig(id, dto)
  }

  @ApiOperation({ summary: '测试指定租户 AI 网关连通性（平台管理）' })
  @PlatformOnly()
  @RequirePermissions(TENANT_PERMISSION_CODES.TENANT_UPDATE)
  @Post(':id/ai-config/test')
  async testAiConfig(
    @Param('id') id: string,
    @Body() dto: TenantAiConfigDto,
  ): Promise<TenantAiConfigTestVo> {
    return this.tenantService.testAiConfig(id, dto)
  }
}
