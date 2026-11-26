/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 自助注册控制器：挂载在 system/auth 下（保持与登录路由对齐），公开免签名免订阅拦截
 */
import { Body, Controller, Post, Req } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import type { Request } from 'express'

import { RegisterTenantDto, SendEmailCodeDto } from './dto/register.dto'
import type { RegisterTenantVo } from './dto/register.dto'
import { RegisterService } from './register.service'
import { Public } from '../../../common/decorators/public.decorator'
import { SkipSubscriptionCheck } from '../../../common/decorators/skip-subscription.decorator'
import { SkipSignature } from '../../../common/signature/decorators/skip-signature.decorator'
import { getClientInfo } from '../../../common/utils/client-info'

@ApiTags('认证')
@Controller('system/auth')
export class RegisterController {
  constructor(private readonly registerService: RegisterService) {}

  @Public()
  @SkipSignature()
  @SkipSubscriptionCheck()
  @ApiOperation({ summary: '发送注册邮箱验证码（IP/邮箱限流）' })
  @Post('register/email-code')
  sendEmailCode(@Body() dto: SendEmailCodeDto, @Req() request: Request): { devCode?: string } {
    return this.registerService.sendEmailCode(dto, getClientInfo(request).ip)
  }

  @Public()
  @SkipSignature()
  @SkipSubscriptionCheck()
  @ApiOperation({ summary: '租户自助注册（创建租户 + 首个管理员 + 永久免费套餐）' })
  @Post('register')
  async register(@Body() dto: RegisterTenantDto, @Req() request: Request): Promise<RegisterTenantVo> {
    return this.registerService.register(dto, getClientInfo(request).ip)
  }
}
