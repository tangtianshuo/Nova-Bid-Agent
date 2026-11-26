/*
 * 作者: Harley-xk
 * 创建: 2026-09-10
 *
 * 描述: 应用根模块：装配全局配置模块、TypeORM 数据库连接、Redis/限流基础设施与各业务模块
 */

import { Module, NestModule, RequestMethod } from '@nestjs/common'
import type { MiddlewareConsumer } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import { ThrottlerModule } from '@nestjs/throttler'
import { TypeOrmModule } from '@nestjs/typeorm'

import { AppController } from './app.controller'
import { AppService } from './app.service'
import { HttpExceptionFilter } from './common/filters/http-exception.filter'
import { TransformInterceptor } from './common/interceptors/transform.interceptor'
import { AccessLogMiddleware } from './common/middleware/access-log.middleware'
import { RequestContextMiddleware } from './common/middleware/request-context.middleware'
import { SecurityHeadersMiddleware } from './common/middleware/security-headers.middleware'
import { createTypeOrmOptions } from './common/orm/typeorm-config.factory'
import { RedisModule } from './common/redis/redis.module'
import { RedisService } from './common/redis/redis.service'
import { SignatureGuard } from './common/signature/signature.guard'
import { SignatureModule } from './common/signature/signature.module'
import { RedisThrottlerStorage } from './common/throttle/redis-throttler.storage'
import { TenantThrottlerGuard } from './common/throttle/tenant-throttler.guard'
import configuration from './config/configuration'
import { BidModule } from './modules/bid/bid.module'
import { DemoModule } from './modules/demo/demo.module'
import { InfraModule } from './modules/infra/infra.module'
import { KbModule } from './modules/kb/kb.module'
import { JwtAuthGuard } from './modules/system/guards/jwt-auth.guard'
import { PermissionsGuard } from './modules/system/guards/permissions.guard'
import { OperateLogInterceptor } from './modules/system/operate-log/operate-log.interceptor'
import { SystemModule } from './modules/system/system.module'
import { QuotaGuard } from './modules/tenant/guards/quota.guard'
import { TenantAccessGuard } from './modules/tenant/guards/tenant-access.guard'
import { TenantModule } from './modules/tenant/tenant.module'

@Module({
  imports: [
    // 全局配置模块：加载 .env 与 config/configuration.ts，全应用可直接注入 ConfigService
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
    }),
    // 全局 Redis 与热缓存基础设施（无 Redis 时自动降级为进程内兼容模式，ADR-102）
    RedisModule,
    // 分布式租户级 API 限流（基于 RedisService 共享计数）
    ThrottlerModule.forRootAsync({
      inject: [ConfigService, RedisService],
      useFactory: (configService: ConfigService, redisService: RedisService) => ({
        throttlers: [
          {
            name: 'default',
            ttl: configService.get<number>('throttle.ttlMs') ?? 60_000,
            limit: configService.get<number>('throttle.limit') ?? 300,
          },
        ],
        storage: new RedisThrottlerStorage(redisService),
      }),
    }),
    // 数据库连接：默认与首选 PostgreSQL 17（支持 pgvector），与 WorkerModule 共享同一配置工厂
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => createTypeOrmOptions(configService, 'AppModule'),
    }),
    // 签名机制：全局模块，提供方案注册表 / nonce 存储，并在启动期做密钥 fail-fast 校验
    SignatureModule,
    // 系统管理：认证 / 用户 / 角色 + 权限注册表（全局模块，导出 Guard 依赖的服务）
    SystemModule,
    // 多租户与订阅底座：租户 / 套餐 / 订阅订单 / 双池共享积分 / 自助注册（全局模块）
    TenantModule,
    // 基础设施底座：多租户对象存储 / 持久化异步任务 / 向量检索（全局模块）
    InfraModule,
    // 企业知识资产域（M5）：目录树 / 文档素材 / 图库 / 产品库 / 混合检索
    KbModule,
    // 标书业务模块：多租户隔离与共享积分预扣/退还验证业务
    BidModule,
    // 开发示例：示例商品单表 CRUD（业务模块样板，接入权限注册表的多模块聚合与租户隔离）
    DemoModule,
  ],
  controllers: [AppController],
  providers: [
    // 全局异常过滤器：经 APP_FILTER 令牌注册（而非 main.ts 实例注册），
    // e2e 测试（Test.createTestingModule({ imports: [AppModule] })）自动继承，无需手动复制装配
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // 全局响应包装拦截器：统一包装为 { code, message, data } 并转换时间字段，同上注册
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    // 全局操作日志拦截器：排在 TransformInterceptor 之后（洋葱内层、贴近 handler，可捕获业务结果）；
    // @OperateLog 标注的接口在响应后异步入库，无注解请求先于依赖触达短路放行
    { provide: APP_INTERCEPTOR, useClass: OperateLogInterceptor },
    // 全局守卫链按严格顺序注册：签名 → JWT 认证 → 租户限流 → 租户准入 → 权限 → 配额
    { provide: APP_GUARD, useClass: SignatureGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: TenantThrottlerGuard },
    { provide: APP_GUARD, useExisting: TenantAccessGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useExisting: QuotaGuard },
    AppService,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      // 请求上下文最先执行：开启请求级 AsyncLocalStorage 域，后续处理链路（含审计填充）可读取当前操作人
      .apply(RequestContextMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL })
      // 安全响应头次之：对后续一切响应（含文档页、404）生效
      .apply(SecurityHeadersMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL })
      // 访问日志最后：覆盖业务接口的完整处理耗时（路径过滤由中间件内部判断）
      .apply(AccessLogMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL })
  }
}
