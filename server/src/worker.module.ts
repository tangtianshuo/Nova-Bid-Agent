/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 独立 Worker 进程根模块（ADR-102）：共享配置、PostgreSQL、Redis 与业务领域服务，不挂载 HTTP 控制器与网关守卫
 */

import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'

import { createTypeOrmOptions } from './common/orm/typeorm-config.factory'
import { RedisModule } from './common/redis/redis.module'
import configuration from './config/configuration'
import { BidModule } from './modules/bid/bid.module'
import { InfraModule } from './modules/infra/infra.module'
import { KbModule } from './modules/kb/kb.module'
import { SystemModule } from './modules/system/system.module'
import { TenantModule } from './modules/tenant/tenant.module'
import { WorkerMaintenanceService } from './worker-maintenance.service'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => createTypeOrmOptions(configService, 'WorkerModule'),
    }),
    RedisModule,
    SystemModule,
    TenantModule,
    InfraModule,
    KbModule,
    BidModule,
  ],
  providers: [WorkerMaintenanceService],
})
export class WorkerModule {}
