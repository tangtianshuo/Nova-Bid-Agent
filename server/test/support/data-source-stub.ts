import { PLATFORM_TENANT_CODE, PLATFORM_TENANT_ID } from '../../src/common/constants/tenant.constants'
import { SubscriptionEntity } from '../../src/modules/tenant/entities/subscription.entity'
import { TenantEntity } from '../../src/modules/tenant/entities/tenant.entity'
import { PERMANENT_EXPIRE_AT, PLAN_PLATFORM_ID } from '../../src/modules/tenant/tenant.constants'

const defaultPlatformTenant = {
  id: PLATFORM_TENANT_ID,
  code: PLATFORM_TENANT_CODE,
  name: '平台管理租户',
  tenantType: 'enterprise' as const,
  status: true,
  isPlatform: true,
}

const defaultPlatformSubscription = {
  id: '00000000-0000-4000-8000-000000000081',
  tenantId: PLATFORM_TENANT_ID,
  planId: PLAN_PLATFORM_ID,
  planName: '平台内置版',
  tierCode: 'enterprise' as const,
  periodType: 'permanent' as const,
  quotasSnapshot: {
    maxUsers: -1,
    maxDepts: -1,
    maxStorageMb: -1,
    creditsPerPeriod: 0,
    featureApi: true,
    featureSso: true,
    featureExport: true,
    featureBranding: true,
  },
  startAt: new Date('2026-01-01T00:00:00.000Z'),
  expireAt: PERMANENT_EXPIRE_AT,
  lastRenewAt: null,
}

/**
 * 数据库连接桩：e2e 测试默认不依赖真实 PostgreSQL。
 * 为 TenantEntity 与 SubscriptionEntity 提供默认平台租户桩，使存量 e2e 测试零阻力通过多租户守卫。
 */
export const dataSourceStub = {
  isInitialized: true,
  initialize: () => Promise.resolve(),
  destroy: () => Promise.resolve(),
  query: () => Promise.resolve([]),
  entityMetadatas: [] as unknown[],
  options: { type: 'postgres' },
  getRepository: (entity?: unknown) => {
    if (entity === TenantEntity) {
      return {
        findOne: ({ where }: { where?: { id?: string } } = {}) =>
          Promise.resolve(where?.id === PLATFORM_TENANT_ID ? defaultPlatformTenant : null),
        find: () => Promise.resolve([defaultPlatformTenant]),
        count: () => Promise.resolve(1),
      }
    }
    if (entity === SubscriptionEntity) {
      return {
        findOne: ({ where }: { where?: { tenantId?: string } } = {}) =>
          Promise.resolve(where?.tenantId === PLATFORM_TENANT_ID ? defaultPlatformSubscription : null),
        find: () => Promise.resolve([defaultPlatformSubscription]),
        count: () => Promise.resolve(1),
      }
    }
    return {
      findOne: () => Promise.resolve(null),
      find: () => Promise.resolve([]),
      findAndCount: () => Promise.resolve([[], 0]),
      count: () => Promise.resolve(0),
    }
  },
}
