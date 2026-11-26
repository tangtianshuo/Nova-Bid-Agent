/*
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: TypeORM 共享连接配置工厂：供 API（AppModule）与独立 Worker（WorkerModule）复用一致的数据库装配策略
 */

import { Logger } from '@nestjs/common'
import type { ConfigService } from '@nestjs/config'
import type { TypeOrmModuleOptions } from '@nestjs/typeorm'
import type { DataSourceOptions } from 'typeorm'

import { SnakeNamingStrategy } from './snake-naming.strategy'
import { AuditSubscriber } from '../subscribers/audit.subscriber'
import { TenantSubscriber } from '../subscribers/tenant.subscriber'

/** 构建 TypeORM 运行时选项（含生产环境 DB_SYNC 强制关闭保护与审计/多租户订阅器） */
export function createTypeOrmOptions(configService: ConfigService, contextName = 'TypeOrmConfig'): TypeOrmModuleOptions {
  const isProduction = configService.get<string>('env') === 'production'
  const synchronizeRequested = configService.get<boolean>('database.synchronize')
  if (isProduction && synchronizeRequested) {
    new Logger(contextName).warn(
      '生产环境已强制关闭 DB_SYNC（synchronize），表结构变更请使用 pnpm --filter server migration:run',
    )
  }

  return {
    type: configService.get<DataSourceOptions['type']>('database.type') ?? 'postgres',
    host: configService.get<string>('database.host'),
    port: configService.get<number>('database.port'),
    username: configService.get<string>('database.username'),
    password: configService.get<string>('database.password'),
    database: configService.get<string>('database.database'),
    autoLoadEntities: true,
    synchronize: !isProduction && (synchronizeRequested ?? false),
    namingStrategy: new SnakeNamingStrategy(),
    subscribers: [AuditSubscriber, TenantSubscriber],
  } as TypeOrmModuleOptions
}
