/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 共享积分控制器：租户余额/流水/用量查询与平台手工调整永久积分
 */
import { Body, Controller, Get, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { CurrentUser, type AuthUser } from '../../../common/decorators/current-user.decorator'
import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { PlatformOnly } from '../../../common/decorators/platform-only.decorator'
import { SkipSubscriptionCheck } from '../../../common/decorators/skip-subscription.decorator'
import type { PageResult } from '../../../common/interfaces/page-result.interface'
import { RequirePermissions } from '../../system/permissions'
import { TENANT_PERMISSION_CODES } from '../permissions'
import { CreditService } from './credit.service'
import { CreditAdjustDto, CreditTransactionPageDto } from './dto/credit.dto'
import type { CreditAccountVo, CreditMutationResult, CreditTransactionVo, CreditUsageItemVo } from './dto/credit.dto'

@ApiTags('租户积分')
@Controller('tenant/credit')
export class CreditController {
  constructor(private readonly creditService: CreditService) {}

  @ApiOperation({ summary: '查询当前租户积分账户（双余额池与周期）' })
  @SkipSubscriptionCheck()
  @RequirePermissions(TENANT_PERMISSION_CODES.CREDIT_QUERY)
  @Get('account')
  async getAccount(): Promise<CreditAccountVo> {
    return this.creditService.getAccount()
  }

  @ApiOperation({ summary: '分页查询当前租户积分流水' })
  @SkipSubscriptionCheck()
  @RequirePermissions(TENANT_PERMISSION_CODES.CREDIT_QUERY)
  @Get('transactions')
  async getTransactions(@Query() dto: CreditTransactionPageDto): Promise<PageResult<CreditTransactionVo>> {
    return this.creditService.getTransactions(dto)
  }

  @ApiOperation({ summary: '查询当前租户按成员与业务类型聚合消耗' })
  @RequirePermissions(TENANT_PERMISSION_CODES.CREDIT_QUERY)
  @Get('usage')
  async getUsage(): Promise<CreditUsageItemVo[]> {
    return this.creditService.getUsage()
  }

  @ApiOperation({ summary: '平台手工发放或扣减永久奖励积分' })
  @PlatformOnly()
  @OperateLog('租户积分', '手工调整积分')
  @RequirePermissions(TENANT_PERMISSION_CODES.CREDIT_ADJUST)
  @Post('adjust')
  async adjust(
    @Body() dto: CreditAdjustDto,
    @CurrentUser() user: AuthUser,
  ): Promise<CreditMutationResult> {
    return this.creditService.adjust(dto, user.id)
  }
}
