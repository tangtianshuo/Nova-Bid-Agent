import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 标书业务模块 DDL 迁移：创建 bid_project 表与租户内部分唯一索引 uk_bid_project_tenant_code。
 */
export class CreateBidTables1790700000004 implements MigrationInterface {
  name = 'CreateBidTables1790700000004'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "bid_project" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "project_code" character varying(64) NOT NULL,
        "title" character varying(150) NOT NULL,
        "customer_name" character varying(120) NOT NULL,
        "budget" numeric(12,2) NOT NULL DEFAULT 0,
        "status" character varying(20) NOT NULL DEFAULT 'draft',
        "outline_content" text,
        "ai_run_count" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_bid_project" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_bid_project_tenant_id" ON "bid_project" ("tenant_id")`)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_bid_project_tenant_code" ON "bid_project" ("tenant_id", "project_code") WHERE deleted_at IS NULL`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_bid_project_tenant_code"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_project_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "bid_project"`)
  }
}
