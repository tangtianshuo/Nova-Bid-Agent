import type { MigrationInterface, QueryRunner } from 'typeorm'

import {
  FREE_PLAN_CODE,
  PERMANENT_EXPIRE_AT,
  PLAN_BASIC_MONTHLY_ID,
  PLAN_BASIC_YEARLY_ID,
  PLAN_ENTERPRISE_MONTHLY_ID,
  PLAN_ENTERPRISE_YEARLY_ID,
  PLAN_FREE_ID,
  PLAN_PLATFORM_ID,
  PLAN_PRO_MONTHLY_ID,
  PLAN_PRO_YEARLY_ID,
  PLATFORM_CREDIT_ACCOUNT_ID,
  PLATFORM_SUBSCRIPTION_ID,
  PLATFORM_TENANT_CODE,
  PLATFORM_TENANT_ID,
} from '../modules/tenant/tenant.constants'

/**
 * 多租户底座种子数据：
 * 1. 平台租户哨兵（PLATFORM_TENANT_ID）；
 * 2. 4 档套餐 SKU（免费永久 + 基础/专业/企业月付年付 + 平台专属永久）；
 * 3. 平台租户永久订阅与积分账户（保证存量 admin 升级后无缝可用）。
 */
export class TenantSeed1790700000003 implements MigrationInterface {
  name = 'TenantSeed1790700000003'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. 平台租户哨兵
    await queryRunner.query(
      `INSERT INTO "tenant_tenants" ("id", "code", "name", "tenant_type", "status", "is_platform", "remark")
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [PLATFORM_TENANT_ID, PLATFORM_TENANT_CODE, '平台管理租户', 'enterprise', true, true, '系统内置平台管理租户，禁止停用或删除'],
    )

    // 2. 套餐体系（单位：分；免费套餐 period_type = permanent，永久有效按月重置积分）
    const plans = [
      [PLAN_FREE_ID, FREE_PLAN_CODE, '免费版', 'free', 'permanent', 0, 0, 0, 3, 2, 512, 100, false, false, true, false, 'on', 10, '新注册租户默认开通，永久有效、每月重置 100 共享积分'],
      [PLAN_BASIC_MONTHLY_ID, 'basic_monthly', '基础版（月付）', 'basic', 'monthly', 1, 9900, 12900, 10, 10, 5120, 1000, false, false, true, false, 'on', 20, '适合小型投标团队，每月 1000 共享积分'],
      [PLAN_BASIC_YEARLY_ID, 'basic_yearly', '基础版（年付）', 'basic', 'yearly', 12, 99900, 118800, 10, 10, 5120, 1000, false, false, true, false, 'on', 21, '基础版年付优惠，连续 12 个月每月发放 1000 共享积分'],
      [PLAN_PRO_MONTHLY_ID, 'pro_monthly', '专业版（月付）', 'pro', 'monthly', 1, 29900, 39900, 50, 30, 20480, 5000, true, false, true, false, 'on', 30, '适合成长型企业，含开放 API 与每月 5000 共享积分'],
      [PLAN_PRO_YEARLY_ID, 'pro_yearly', '专业版（年付）', 'pro', 'yearly', 12, 299900, 358800, 50, 30, 20480, 5000, true, false, true, false, 'on', 31, '专业版年付优惠，连续 12 个月每月发放 5000 共享积分'],
      [PLAN_ENTERPRISE_MONTHLY_ID, 'enterprise_monthly', '企业版（月付）', 'enterprise', 'monthly', 1, 99900, 129900, -1, -1, -1, 20000, true, true, true, true, 'on', 40, '不限人数与部门，全功能开关与每月 20000 共享积分'],
      [PLAN_ENTERPRISE_YEARLY_ID, 'enterprise_yearly', '企业版（年付）', 'enterprise', 'yearly', 12, 999900, 1198800, -1, -1, -1, 20000, true, true, true, true, 'on', 41, '企业版年付优惠，连续 12 个月每月发放 20000 共享积分'],
      [PLAN_PLATFORM_ID, 'platform_internal', '平台内置版', 'enterprise', 'permanent', 0, 0, 0, -1, -1, -1, 0, true, true, true, true, 'off', 99, '平台租户专用内置套餐，不对外售卖'],
    ]

    for (const plan of plans) {
      await queryRunner.query(
        `INSERT INTO "tenant_plans" (
          "id", "code", "name", "tier_code", "period_type", "duration_months",
          "price", "original_price", "max_users", "max_depts", "max_storage_mb",
          "credits_per_period", "feature_api", "feature_sso", "feature_export",
          "feature_branding", "status", "sort", "remark"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
        plan,
      )
    }

    // 3. 平台租户永久订阅与积分账户
    const now = new Date()
    const platformSnapshot = JSON.stringify({
      maxUsers: -1,
      maxDepts: -1,
      maxStorageMb: -1,
      creditsPerPeriod: 0,
      featureApi: true,
      featureSso: true,
      featureExport: true,
      featureBranding: true,
    })

    await queryRunner.query(
      `INSERT INTO "tenant_subscriptions" (
        "id", "tenant_id", "plan_id", "plan_name", "tier_code", "period_type",
        "quotas_snapshot", "start_at", "expire_at", "last_renew_at"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)`,
      [
        PLATFORM_SUBSCRIPTION_ID,
        PLATFORM_TENANT_ID,
        PLAN_PLATFORM_ID,
        '平台内置版',
        'enterprise',
        'permanent',
        platformSnapshot,
        now,
        PERMANENT_EXPIRE_AT,
        now,
      ],
    )

    await queryRunner.query(
      `INSERT INTO "tenant_credit_accounts" (
        "id", "tenant_id", "period_balance", "bonus_balance", "period_granted",
        "period_start", "period_end", "total_granted", "total_consumed", "version"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        PLATFORM_CREDIT_ACCOUNT_ID,
        PLATFORM_TENANT_ID,
        0,
        0,
        0,
        now,
        PERMANENT_EXPIRE_AT,
        '0',
        '0',
        1,
      ],
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "tenant_credit_accounts" WHERE "id" = $1`, [PLATFORM_CREDIT_ACCOUNT_ID])
    await queryRunner.query(`DELETE FROM "tenant_subscriptions" WHERE "id" = $1`, [PLATFORM_SUBSCRIPTION_ID])
    await queryRunner.query(
      `DELETE FROM "tenant_plans" WHERE "id" IN ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        PLAN_FREE_ID,
        PLAN_BASIC_MONTHLY_ID,
        PLAN_BASIC_YEARLY_ID,
        PLAN_PRO_MONTHLY_ID,
        PLAN_PRO_YEARLY_ID,
        PLAN_ENTERPRISE_MONTHLY_ID,
        PLAN_ENTERPRISE_YEARLY_ID,
        PLAN_PLATFORM_ID,
      ],
    )
    await queryRunner.query(`DELETE FROM "tenant_tenants" WHERE "id" = $1`, [PLATFORM_TENANT_ID])
  }
}
