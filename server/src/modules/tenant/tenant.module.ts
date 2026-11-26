/*
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 多租户与订阅套餐核心模块（@Global）：注册 6 张租户表、权限点聚合、导出 TENANT_RESOLVER 与全局守卫
 */
import { Global, Module, OnModuleInit } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { RolePermissionEntity } from '../system/entities/role-permission.entity'
import { RoleEntity } from '../system/entities/role.entity'
import { UserRoleEntity } from '../system/entities/user-role.entity'
import { UserEntity } from '../system/entities/user.entity'
import { PermissionRegistry } from '../system/permissions'
import { TenantConfigController } from './config/tenant-config.controller'
import { TenantConfigService } from './config/tenant-config.service'
import { CreditController } from './credit/credit.controller'
import { CreditService } from './credit/credit.service'
import { CreditAccountEntity } from './entities/credit-account.entity'
import { CreditReservationEntity } from './entities/credit-reservation.entity'
import { CreditTransactionEntity } from './entities/credit-transaction.entity'
import { OrderEntity } from './entities/order.entity'
import { PlanEntity } from './entities/plan.entity'
import { SubscriptionEntity } from './entities/subscription.entity'
import { TenantConfigEntity } from './entities/tenant-config.entity'
import { TenantEntity } from './entities/tenant.entity'
import { EntitlementService } from './entitlement/entitlement.service'
import { QuotaGuard } from './guards/quota.guard'
import { TenantAccessGuard } from './guards/tenant-access.guard'
import { TENANT_MODULE_NAME, TENANT_PERMISSIONS } from './permissions'
import { PlanController } from './plan/plan.controller'
import { PlanService } from './plan/plan.service'
import { RegisterController } from './register/register.controller'
import { RegisterService } from './register/register.service'
import { OrderController } from './subscription/order.controller'
import { SubscriptionController } from './subscription/subscription.controller'
import { SubscriptionService } from './subscription/subscription.service'
import { TenantController } from './tenant/tenant.controller'
import { TenantService } from './tenant/tenant.service'
import { TENANT_RESOLVER } from '../../common/interfaces/tenant-resolver.interface'
import { DeptEntity } from '../system/entities/dept.entity'

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      // tenant 模块自身 6 张实体
      TenantEntity,
      TenantConfigEntity,
      PlanEntity,
      SubscriptionEntity,
      OrderEntity,
      CreditAccountEntity,
      CreditReservationEntity,
      CreditTransactionEntity,
      // 单向依赖 system 实体（用于配额统计与租户初始化预设角色/账号）
      UserEntity,
      RoleEntity,
      DeptEntity,
      UserRoleEntity,
      RolePermissionEntity,
    ]),
  ],
  controllers: [
    TenantController,
    TenantConfigController,
    PlanController,
    SubscriptionController,
    OrderController,
    CreditController,
    RegisterController,
  ],
  providers: [
    TenantService,
    TenantConfigService,
    PlanService,
    SubscriptionService,
    CreditService,
    RegisterService,
    EntitlementService,
    TenantAccessGuard,
    QuotaGuard,
    // 通过抽象端口导出租户解析器，供 system 层 JwtAuthGuard / AuthService 依赖倒置注入
    { provide: TENANT_RESOLVER, useExisting: TenantService },
  ],
  exports: [
    TENANT_RESOLVER,
    TenantService,
    TenantConfigService,
    PlanService,
    SubscriptionService,
    CreditService,
    EntitlementService,
    TenantAccessGuard,
    QuotaGuard,
  ],
})
export class TenantModule implements OnModuleInit {
  constructor(private readonly permissionRegistry: PermissionRegistry) {}

  onModuleInit(): void {
    this.permissionRegistry.registerModule({
      module: TENANT_MODULE_NAME,
      points: TENANT_PERMISSIONS,
    })
  }
}
