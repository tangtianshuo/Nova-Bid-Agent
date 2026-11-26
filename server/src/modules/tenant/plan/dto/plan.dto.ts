/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 套餐 DTO：分页入参、新增/更新入参及列表出参契约
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator'

import { PageParamDto } from '../../../../common/dto/page.dto'
import type { PlanPeriodType, PlanStatus, PlanTierCode } from '../../tenant.constants'

export interface PlanVo {
  id: string
  code: string
  name: string
  tierCode: PlanTierCode
  periodType: PlanPeriodType
  durationMonths: number
  price: number
  originalPrice: number
  maxUsers: number
  maxDepts: number
  maxStorageMb: number
  creditsPerPeriod: number
  featureApi: boolean
  featureSso: boolean
  featureExport: boolean
  featureBranding: boolean
  status: PlanStatus
  sort: number
  remark: string | null
  createTime: Date
}

export class PlanPageDto extends PageParamDto {
  @ApiPropertyOptional({ description: '套餐名称模糊匹配' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string

  @ApiPropertyOptional({ description: '档位筛选', enum: ['free', 'basic', 'pro', 'enterprise'] })
  @IsOptional()
  @IsIn(['free', 'basic', 'pro', 'enterprise'])
  tierCode?: PlanTierCode

  @ApiPropertyOptional({ description: '上下架状态', enum: ['on', 'off'] })
  @IsOptional()
  @IsIn(['on', 'off'])
  status?: PlanStatus
}

export class PlanCreateDto {
  @ApiProperty({ description: '套餐唯一编码' })
  @IsString({ message: '套餐编码必须为字符串' })
  @IsNotEmpty({ message: '套餐编码不能为空' })
  @MaxLength(64, { message: '套餐编码不能超过 64 个字符' })
  code: string

  @ApiProperty({ description: '套餐名称' })
  @IsString({ message: '套餐名称必须为字符串' })
  @IsNotEmpty({ message: '套餐名称不能为空' })
  @MaxLength(100, { message: '套餐名称不能超过 100 个字符' })
  name: string

  @ApiProperty({ description: '档位标识', enum: ['free', 'basic', 'pro', 'enterprise'] })
  @IsIn(['free', 'basic', 'pro', 'enterprise'], { message: '档位不合法' })
  tierCode: PlanTierCode

  @ApiProperty({ description: '周期类型', enum: ['monthly', 'quarterly', 'yearly', 'permanent'] })
  @IsIn(['monthly', 'quarterly', 'yearly', 'permanent'], { message: '周期类型不合法' })
  periodType: PlanPeriodType

  @ApiProperty({ description: '周期月数（永久为 0）' })
  @IsInt({ message: '周期月数必须为整数' })
  @Min(0, { message: '周期月数不能为负数' })
  durationMonths: number

  @ApiProperty({ description: '售价（分）' })
  @IsInt({ message: '售价必须为整数（分）' })
  @Min(0, { message: '售价不能为负数' })
  price: number

  @ApiPropertyOptional({ description: '划线原价（分）' })
  @IsOptional()
  @IsInt()
  @Min(0)
  originalPrice?: number

  @ApiProperty({ description: '用户数上限（-1 不限）' })
  @IsInt()
  @Min(-1)
  maxUsers: number

  @ApiProperty({ description: '部门数上限（-1 不限）' })
  @IsInt()
  @Min(-1)
  maxDepts: number

  @ApiPropertyOptional({ description: '存储上限 MB（-1 不限）' })
  @IsOptional()
  @IsInt()
  @Min(-1)
  maxStorageMb?: number

  @ApiProperty({ description: '每月发放共享积分' })
  @IsInt()
  @Min(0)
  creditsPerPeriod: number

  @ApiPropertyOptional({ description: '开放 API 开关' })
  @IsOptional()
  @IsBoolean()
  featureApi?: boolean

  @ApiPropertyOptional({ description: '企业 SSO 开关' })
  @IsOptional()
  @IsBoolean()
  featureSso?: boolean

  @ApiPropertyOptional({ description: '高级导出开关' })
  @IsOptional()
  @IsBoolean()
  featureExport?: boolean

  @ApiPropertyOptional({ description: '自定义品牌开关' })
  @IsOptional()
  @IsBoolean()
  featureBranding?: boolean

  @ApiPropertyOptional({ description: '状态', enum: ['on', 'off'] })
  @IsOptional()
  @IsIn(['on', 'off'])
  status?: PlanStatus

  @ApiPropertyOptional({ description: '排序' })
  @IsOptional()
  @IsInt()
  sort?: number

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string
}

export class PlanUpdateDto {
  @ApiProperty({ description: '套餐 id' })
  @IsUUID('all', { message: '套餐 id 格式不正确' })
  id: string

  @ApiProperty({ description: '套餐名称' })
  @IsString({ message: '套餐名称必须为字符串' })
  @IsNotEmpty({ message: '套餐名称不能为空' })
  @MaxLength(100)
  name: string

  @ApiProperty({ description: '售价（分）' })
  @IsInt()
  @Min(0)
  price: number

  @ApiPropertyOptional({ description: '划线原价（分）' })
  @IsOptional()
  @IsInt()
  @Min(0)
  originalPrice?: number

  @ApiProperty({ description: '用户数上限（-1 不限）' })
  @IsInt()
  @Min(-1)
  maxUsers: number

  @ApiProperty({ description: '部门数上限（-1 不限）' })
  @IsInt()
  @Min(-1)
  maxDepts: number

  @ApiPropertyOptional({ description: '存储上限 MB（-1 不限）' })
  @IsOptional()
  @IsInt()
  @Min(-1)
  maxStorageMb?: number

  @ApiProperty({ description: '每月发放共享积分' })
  @IsInt()
  @Min(0)
  creditsPerPeriod: number

  @ApiPropertyOptional({ description: '开放 API 开关' })
  @IsOptional()
  @IsBoolean()
  featureApi?: boolean

  @ApiPropertyOptional({ description: '企业 SSO 开关' })
  @IsOptional()
  @IsBoolean()
  featureSso?: boolean

  @ApiPropertyOptional({ description: '高级导出开关' })
  @IsOptional()
  @IsBoolean()
  featureExport?: boolean

  @ApiPropertyOptional({ description: '自定义品牌开关' })
  @IsOptional()
  @IsBoolean()
  featureBranding?: boolean

  @ApiProperty({ description: '状态', enum: ['on', 'off'] })
  @IsIn(['on', 'off'], { message: '套餐状态不合法' })
  status: PlanStatus

  @ApiPropertyOptional({ description: '排序' })
  @IsOptional()
  @IsInt()
  sort?: number

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string
}
