/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户管理 DTO：分页查询、平台代开创建、更新、原地升级企业租户与聚合列表出参
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsBoolean, IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator'

import type { TenantType } from '../../../../common/constants/tenant.constants'
import { PageParamDto } from '../../../../common/dto/page.dto'

export interface TenantVo {
  id: string
  code: string
  name: string
  tenantType: TenantType
  status: boolean
  isPlatform: boolean
  contactName: string | null
  contactPhone: string | null
  contactEmail: string | null
  remark: string | null
  /** 聚合信息：当前套餐名 */
  planName?: string | null
  /** 聚合信息：订阅到期时间 */
  expireAt?: Date | null
  /** 聚合信息：租户下未删除用户数 */
  userCount?: number
  /** 聚合信息：当前共享积分总余额 */
  creditBalance?: number
  createTime: Date
}

export interface TenantSimpleVo {
  id: string
  code: string
  name: string
  tenantType: TenantType
  isPlatform: boolean
}

export class TenantPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '租户名称模糊匹配' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string

  @ApiPropertyOptional({ description: '租户编码模糊匹配' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  code?: string

  @ApiPropertyOptional({ description: '租户类型', enum: ['personal', 'enterprise'] })
  @IsOptional()
  @IsIn(['personal', 'enterprise'])
  tenantType?: TenantType

  @ApiPropertyOptional({ description: '启用状态' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true)
      return true
    if (value === 'false' || value === false)
      return false
    return value
  })
  @IsBoolean()
  status?: boolean
}

export class TenantCreateDto {
  @ApiProperty({ description: '租户编码（创建后不可改）' })
  @IsString({ message: '租户编码必须为字符串' })
  @IsNotEmpty({ message: '租户编码不能为空' })
  @MaxLength(64)
  code: string

  @ApiProperty({ description: '租户名称' })
  @IsString({ message: '租户名称必须为字符串' })
  @IsNotEmpty({ message: '租户名称不能为空' })
  @MaxLength(100)
  name: string

  @ApiPropertyOptional({ description: '租户类型', enum: ['personal', 'enterprise'] })
  @IsOptional()
  @IsIn(['personal', 'enterprise'])
  tenantType?: TenantType

  @ApiPropertyOptional({ description: '联系人姓名' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactName?: string

  @ApiPropertyOptional({ description: '联系电话' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  contactPhone?: string

  @ApiPropertyOptional({ description: '联系邮箱' })
  @IsOptional()
  @IsEmail({}, { message: '联系邮箱格式不正确' })
  @MaxLength(100)
  contactEmail?: string

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string

  @ApiPropertyOptional({ description: '初始管理员账号（不传则仅创建空租户及预设角色）' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  adminUsername?: string

  @ApiPropertyOptional({ description: '初始管理员口令（传入 adminUsername 时可选，默认 admin123）' })
  @IsOptional()
  @IsString()
  @MinLength(6, { message: '口令长度不能少于 6 位' })
  @MaxLength(64)
  adminPassword?: string
}

export class TenantUpdateDto {
  @ApiProperty({ description: '租户 id' })
  @IsUUID('all', { message: '租户 id 格式不正确' })
  id: string

  @ApiProperty({ description: '租户名称' })
  @IsString()
  @IsNotEmpty({ message: '租户名称不能为空' })
  @MaxLength(100)
  name: string

  @ApiPropertyOptional({ description: '租户类型（支持 personal 原地升级为 enterprise）', enum: ['personal', 'enterprise'] })
  @IsOptional()
  @IsIn(['personal', 'enterprise'])
  tenantType?: TenantType

  @ApiProperty({ description: '启用状态' })
  @IsBoolean()
  status: boolean

  @ApiPropertyOptional({ description: '联系人姓名' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactName?: string

  @ApiPropertyOptional({ description: '联系电话' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  contactPhone?: string

  @ApiPropertyOptional({ description: '联系邮箱' })
  @IsOptional()
  @IsEmail({}, { message: '联系邮箱格式不正确' })
  @MaxLength(100)
  contactEmail?: string

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string
}

export class UpgradeEnterpriseDto {
  @ApiPropertyOptional({ description: '升级后的企业名称（不传则沿用原租户名）' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string
}

export class TenantAiConfigDto {
  @ApiPropertyOptional({ description: 'OpenAI 兼容 / New-API 主网关地址（如 https://api.example.com/v1）' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  baseUrl?: string

  @ApiPropertyOptional({ description: '主网关 API Key（留空表示保留原密文；传 clearApiKey=true 清除）' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string

  @ApiPropertyOptional({ description: '是否清除已保存的主网关 API Key' })
  @IsOptional()
  @IsBoolean()
  clearApiKey?: boolean

  @ApiPropertyOptional({ description: '默认对话与生成模型名（如 deepseek-chat / gpt-4o-mini）' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string

  @ApiPropertyOptional({ description: '复杂规划/推理模型名（可选，如 deepseek-reasoner）' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reasoningModel?: string

  @ApiPropertyOptional({ description: '文生图模型名（可选，如 gpt-image-1 / flux-pro / wanx-v1）' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  imageModel?: string

  @ApiPropertyOptional({ description: '文生图默认尺寸（如 1024x1024 / 1280x720）' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  imageSize?: string

  @ApiPropertyOptional({ description: '独立生图网关地址（留空默认复用主网关 baseUrl）' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  imageBaseUrl?: string

  @ApiPropertyOptional({ description: '独立生图 API Key（留空保留原值或复用主网关 Key）' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageApiKey?: string

  @ApiPropertyOptional({ description: '是否清除独立生图 API Key' })
  @IsOptional()
  @IsBoolean()
  clearImageApiKey?: boolean

  @ApiPropertyOptional({ description: '知识库向量模型名（可选，如 text-embedding-3-small / bge-m3）' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  embeddingModel?: string

  @ApiPropertyOptional({ description: '独立向量网关地址（留空默认复用主网关 baseUrl）' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  embeddingBaseUrl?: string

  @ApiPropertyOptional({ description: '独立向量 API Key（留空保留原值或复用主网关 Key）' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  embeddingApiKey?: string

  @ApiPropertyOptional({ description: '是否清除独立向量 API Key' })
  @IsOptional()
  @IsBoolean()
  clearEmbeddingApiKey?: boolean
}

export interface TenantAiConfigVo {
  tenantId: string
  baseUrl: string
  model: string
  reasoningModel: string
  hasApiKey: boolean
  maskedApiKey: string
  imageModel: string
  imageSize: string
  imageBaseUrl: string
  hasImageApiKey: boolean
  maskedImageApiKey: string
  embeddingModel: string
  embeddingBaseUrl: string
  hasEmbeddingApiKey: boolean
  maskedEmbeddingApiKey: string
}

export interface TenantAiConfigTestVo {
  ok: boolean
  mode: 'live' | 'mock'
  latencyMs: number
  message: string
  modelsCount?: number
}
