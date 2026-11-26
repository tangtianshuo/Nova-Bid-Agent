import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M3 基础设施迁移：
 * 1. 为 tenant_credit_accounts 增加 frozen_period_balance / frozen_bonus_balance 冻结列；
 * 2. 创建 tenant_credit_reservations 三段式积分冻结单表；
 * 3. 创建 tenant_async_task 多租户持久化异步任务表。
 */
export class CreateInfraTaskAndCreditReservationTables1790700000007 implements MigrationInterface {
  name = 'CreateInfraTaskAndCreditReservationTables1790700000007'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tenant_credit_accounts" ADD COLUMN IF NOT EXISTS "frozen_period_balance" integer NOT NULL DEFAULT 0`)
    await queryRunner.query(`ALTER TABLE "tenant_credit_accounts" ADD COLUMN IF NOT EXISTS "frozen_bonus_balance" integer NOT NULL DEFAULT 0`)

    await queryRunner.query(`
      CREATE TABLE "tenant_credit_reservations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "member_id" uuid,
        "reserved_total" integer NOT NULL,
        "reserved_period" integer NOT NULL DEFAULT 0,
        "reserved_bonus" integer NOT NULL DEFAULT 0,
        "settled_total" integer NOT NULL DEFAULT 0,
        "settled_period" integer NOT NULL DEFAULT 0,
        "settled_bonus" integer NOT NULL DEFAULT 0,
        "status" character varying(24) NOT NULL DEFAULT 'reserved',
        "biz_type" character varying(64) NOT NULL,
        "biz_id" character varying(128) NOT NULL,
        "idempotency_key" character varying(128) NOT NULL,
        "period_start_snapshot" TIMESTAMP WITH TIME ZONE NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "remark" character varying(500),
        CONSTRAINT "PK_tenant_credit_reservations" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_credit_res_idempotency" ON "tenant_credit_reservations" ("tenant_id", "idempotency_key") WHERE deleted_at IS NULL`)
    await queryRunner.query(`CREATE INDEX "idx_tenant_credit_res_status_expires" ON "tenant_credit_reservations" ("status", "expires_at")`)

    await queryRunner.query(`
      CREATE TABLE "tenant_async_task" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "operator_id" uuid,
        "task_type" character varying(64) NOT NULL,
        "biz_type" character varying(50),
        "biz_id" character varying(128),
        "status" character varying(20) NOT NULL DEFAULT 'pending',
        "progress" smallint NOT NULL DEFAULT 0,
        "stage_message" character varying(255),
        "payload_summary" jsonb,
        "result_summary" jsonb,
        "error_code" character varying(64),
        "error_message" text,
        "credit_reservation_id" uuid,
        "started_at" TIMESTAMP WITH TIME ZONE,
        "finished_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_tenant_async_task" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_tenant_async_task_tenant_id" ON "tenant_async_task" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_tenant_async_task_tenant_status" ON "tenant_async_task" ("tenant_id", "status")`)
    await queryRunner.query(`CREATE INDEX "idx_tenant_async_task_biz" ON "tenant_async_task" ("tenant_id", "biz_type", "biz_id")`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_async_task_biz"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_async_task_tenant_status"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_async_task_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_async_task"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_credit_res_status_expires"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_credit_res_idempotency"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_credit_reservations"`)

    await queryRunner.query(`ALTER TABLE "tenant_credit_accounts" DROP COLUMN IF EXISTS "frozen_bonus_balance"`)
    await queryRunner.query(`ALTER TABLE "tenant_credit_accounts" DROP COLUMN IF EXISTS "frozen_period_balance"`)
  }
}
