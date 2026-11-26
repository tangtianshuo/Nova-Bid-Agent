/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 自助注册 DTO：发送邮箱验证码入参与租户自助注册入参/出参契约
 */
import { ApiProperty } from '@nestjs/swagger'
import { IsEmail, IsIn, IsNotEmpty, IsString, Length, MaxLength, MinLength } from 'class-validator'

import type { TenantType } from '../../../../common/constants/tenant.constants'

export class SendEmailCodeDto {
  @ApiProperty({ description: '注册邮箱' })
  @IsEmail({}, { message: '邮箱格式不正确' })
  @MaxLength(100, { message: '邮箱不能超过 100 个字符' })
  email: string
}

export class RegisterTenantDto {
  @ApiProperty({ description: '注册邮箱' })
  @IsEmail({}, { message: '邮箱格式不正确' })
  @MaxLength(100)
  email: string

  @ApiProperty({ description: '邮箱验证码（6 位数字）' })
  @IsString({ message: '邮箱验证码必须为字符串' })
  @Length(6, 6, { message: '邮箱验证码必须为 6 位' })
  emailCode: string

  @ApiProperty({ description: '登录账号（全局唯一）' })
  @IsString({ message: '登录账号必须为字符串' })
  @IsNotEmpty({ message: '登录账号不能为空' })
  @MinLength(3, { message: '登录账号至少 3 个字符' })
  @MaxLength(64, { message: '登录账号不能超过 64 个字符' })
  username: string

  @ApiProperty({ description: '登录密码' })
  @IsString({ message: '密码必须为字符串' })
  @MinLength(6, { message: '密码长度不能少于 6 位' })
  @MaxLength(64, { message: '密码长度不能超过 64 位' })
  password: string

  @ApiProperty({ description: '租户名称（个人姓名或企业名称）' })
  @IsString({ message: '租户名称必须为字符串' })
  @IsNotEmpty({ message: '租户名称不能为空' })
  @MaxLength(100, { message: '租户名称不能超过 100 个字符' })
  tenantName: string

  @ApiProperty({ description: '租户类型', enum: ['personal', 'enterprise'] })
  @IsIn(['personal', 'enterprise'], { message: '租户类型必须为 personal 或 enterprise' })
  tenantType: TenantType
}

export interface RegisterTenantVo {
  token: string
  tenantId: string
  userId: string
}
