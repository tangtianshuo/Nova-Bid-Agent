import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 多租户模块 DDL 迁移：创建租户、套餐、订阅、订单、共享积分账户与积分流水 6 张表及唯一/部分索引。
 */
export class CreateTenantTables1790700000001 implements MigrationInterface {
  name = 'CreateTenantTables1790700000001'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "tenant_tenants" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "code" character varying(64) NOT NULL,
        "name" character varying(100) NOT NULL,
        "tenant_type" character varying(20) NOT NULL DEFAULT 'enterprise',
        "status" boolean NOT NULL DEFAULT true,
        "is_platform" boolean NOT NULL DEFAULT false,
        "contact_name" character varying(50),
        "contact_phone" character varying(30),
        "contact_email" character varying(100),
        "remark" character varying(500),
        CONSTRAINT "PK_tenant_tenants" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_tenants_code" ON "tenant_tenants" ("code") WHERE deleted_at IS NULL`)

    await queryRunner.query(`
      CREATE TABLE "tenant_plans" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "code" character varying(64) NOT NULL,
        "name" character varying(100) NOT NULL,
        "tier_code" character varying(20) NOT NULL,
        "period_type" character varying(20) NOT NULL,
        "duration_months" integer NOT NULL DEFAULT 1,
        "price" integer NOT NULL DEFAULT 0,
        "original_price" integer NOT NULL DEFAULT 0,
        "max_users" integer NOT NULL DEFAULT 5,
        "max_depts" integer NOT NULL DEFAULT 5,
        "max_storage_mb" integer NOT NULL DEFAULT -1,
        "credits_per_period" integer NOT NULL DEFAULT 0,
        "feature_api" boolean NOT NULL DEFAULT false,
        "feature_sso" boolean NOT NULL DEFAULT false,
        "feature_export" boolean NOT NULL DEFAULT true,
        "feature_branding" boolean NOT NULL DEFAULT false,
        "status" character varying(10) NOT NULL DEFAULT 'on',
        "sort" integer NOT NULL DEFAULT 0,
        "remark" character varying(500),
        CONSTRAINT "PK_tenant_plans" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_plans_code" ON "tenant_plans" ("code") WHERE deleted_at IS NULL`)

    await queryRunner.query(`
      CREATE TABLE "tenant_subscriptions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "plan_id" uuid NOT NULL,
        "plan_name" character varying(100) NOT NULL,
        "tier_code" character varying(20) NOT NULL,
        "period_type" character varying(20) NOT NULL,
        "quotas_snapshot" jsonb NOT NULL,
        "start_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "expire_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "last_renew_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_tenant_subscriptions" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_subscriptions_tenant_id" ON "tenant_subscriptions" ("tenant_id") WHERE deleted_at IS NULL`)
    await queryRunner.query(`CREATE INDEX "idx_tenant_subscriptions_expire_at" ON "tenant_subscriptions" ("expire_at")`)

    await queryRunner.query(`
      CREATE TABLE "tenant_orders" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "order_no" character varying(64) NOT NULL,
        "tenant_id" uuid NOT NULL,
        "plan_id" uuid NOT NULL,
        "plan_name" character varying(100) NOT NULL,
        "period_type" character varying(20) NOT NULL,
        "amount" integer NOT NULL DEFAULT 0,
        "channel" character varying(20) NOT NULL DEFAULT 'offline',
        "status" character varying(20) NOT NULL DEFAULT 'pending',
        "transaction_id" character varying(128),
        "paid_at" TIMESTAMP WITH TIME ZONE,
        "remark" character varying(500),
        CONSTRAINT "PK_tenant_orders" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_orders_order_no" ON "tenant_orders" ("order_no") WHERE deleted_at IS NULL`)
    await queryRunner.query(`CREATE INDEX "idx_tenant_orders_tenant_id" ON "tenant_orders" ("tenant_id")`)

    await queryRunner.query(`
      CREATE TABLE "tenant_credit_accounts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "period_balance" integer NOT NULL DEFAULT 0,
        "bonus_balance" integer NOT NULL DEFAULT 0,
        "period_granted" integer NOT NULL DEFAULT 0,
        "period_start" TIMESTAMP WITH TIME ZONE NOT NULL,
        "period_end" TIMESTAMP WITH TIME ZONE NOT NULL,
        "total_granted" bigint NOT NULL DEFAULT '0',
        "total_consumed" bigint NOT NULL DEFAULT '0',
        "version" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_tenant_credit_accounts" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_credit_accounts_tenant_id" ON "tenant_credit_accounts" ("tenant_id") WHERE deleted_at IS NULL`)

    await queryRunner.query(`
      CREATE TABLE "tenant_credit_transactions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "member_id" uuid,
        "type" character varying(20) NOT NULL,
        "amount" integer NOT NULL,
        "period_delta" integer NOT NULL DEFAULT 0,
        "bonus_delta" integer NOT NULL DEFAULT 0,
        "balance_after" integer NOT NULL,
        "source" character varying(20) NOT NULL,
        "biz_type" character varying(64),
        "biz_id" character varying(128),
        "idempotency_key" character varying(128) NOT NULL,
        "remark" character varying(500),
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tenant_credit_transactions" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_credit_tx_idempotency" ON "tenant_credit_transactions" ("tenant_id", "idempotency_key")`)
    await queryRunner.query(`CREATE INDEX "idx_tenant_credit_tx_tenant_time" ON "tenant_credit_transactions" ("tenant_id", "create_time")`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_credit_tx_tenant_time"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_credit_tx_idempotency"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_credit_transactions"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_credit_accounts_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_credit_accounts"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_orders_tenant_id"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_orders_order_no"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_orders"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_subscriptions_expire_at"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_subscriptions_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_subscriptions"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_plans_code"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_plans"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_tenants_code"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_tenants"`)
  }
}
