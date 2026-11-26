/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户级配置覆盖 DTO 与视图对象
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator'

export class TenantConfigUpsertDto {
  @ApiProperty({ description: '配置键（小写字母/数字/点/下划线/中划线）', example: 'bid.export.approval_enabled' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^[a-z][a-z0-9._-]*$/, { message: '配置键须以小写字母开头，仅允许小写字母、数字、点、下划线与中划线' })
  configKey: string

  @ApiProperty({ description: 'JSON 结构化配置值', example: { enabled: true, wordThreshold: 10000 } })
  @IsObject()
  configValue: Record<string, unknown>

  @ApiPropertyOptional({ description: '是否敏感配置（开启后存储加密且列表脱敏）', default: false })
  @IsOptional()
  @IsBoolean()
  isSecret?: boolean

  @ApiPropertyOptional({ description: '备注说明' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string
}

export interface TenantConfigVo {
  id: string
  configKey: string
  configValue: Record<string, unknown>
  isSecret: boolean
  remark: string | null
  updateTime: Date
}
