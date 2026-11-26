/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 多租户对象存储控制器：提供预签名直传、上传确认、安全下载、文件分页、删除与存储空间用量查询接口
 */

import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { OperateLog } from '../../../common/decorators/operate-log.decorator'
import { RequirePermissions } from '../../system/permissions'
import { INFRA_PERMISSION_CODES } from '../permissions'
import { StoragePageDto, StoragePresignUploadDto } from './dto/storage.dto'
import { TenantStorageService } from './tenant-storage.service'

@ApiTags('基础设施 - 对象存储')
@Controller('infra/storage')
export class TenantStorageController {
  constructor(private readonly storageService: TenantStorageService) {}

  @Post('presign-upload')
  @ApiOperation({ summary: '签发文件预签名直传 URL（校验租户存储配额）' })
  @RequirePermissions(INFRA_PERMISSION_CODES.STORAGE_UPLOAD)
  @OperateLog('对象存储', '签发上传预签名')
  presignUpload(@Body() dto: StoragePresignUploadDto) {
    return this.storageService.presignUpload(dto)
  }

  @Post(':id/confirm')
  @ApiOperation({ summary: '确认直传完成并计入租户已用存储空间' })
  @RequirePermissions(INFRA_PERMISSION_CODES.STORAGE_UPLOAD)
  confirmUpload(@Param('id', ParseUUIDPipe) id: string) {
    return this.storageService.confirmUpload(id)
  }

  @Get(':id/presign-download')
  @ApiOperation({ summary: '签发短时安全下载链接（强制租户隔离校验）' })
  @RequirePermissions(INFRA_PERMISSION_CODES.STORAGE_QUERY)
  presignDownload(@Param('id', ParseUUIDPipe) id: string) {
    return this.storageService.presignDownload(id)
  }

  @Get('usage')
  @ApiOperation({ summary: '查询当前租户存储空间用量与套餐上限' })
  @RequirePermissions(INFRA_PERMISSION_CODES.STORAGE_QUERY)
  getUsage() {
    return this.storageService.getUsage()
  }

  @Get('page')
  @ApiOperation({ summary: '分页查询当前租户文件资产' })
  @RequirePermissions(INFRA_PERMISSION_CODES.STORAGE_QUERY)
  getPage(@Query() dto: StoragePageDto) {
    return this.storageService.getPage(dto)
  }

  @Delete(':id')
  @ApiOperation({ summary: '软删文件并即时回收租户存储配额' })
  @RequirePermissions(INFRA_PERMISSION_CODES.STORAGE_DELETE)
  @OperateLog('对象存储', '删除文件资产')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.storageService.remove(id)
  }
}
