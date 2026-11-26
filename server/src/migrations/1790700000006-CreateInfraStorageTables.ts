import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 创建多租户对象存储资产表（tenant_file_asset）与存储空间用量统计表（tenant_storage_usage）。
 */
export class CreateInfraStorageTables1790700000006 implements MigrationInterface {
  name = 'CreateInfraStorageTables1790700000006'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "tenant_file_asset" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "object_key" character varying(512) NOT NULL,
        "bucket" character varying(100) NOT NULL,
        "category" character varying(32) NOT NULL,
        "original_name" character varying(255) NOT NULL,
        "mime_type" character varying(120) NOT NULL,
        "size_bytes" bigint NOT NULL DEFAULT '0',
        "sha256" character varying(64),
        "status" character varying(20) NOT NULL DEFAULT 'uploading',
        "biz_type" character varying(50),
        "biz_id" uuid,
        "expires_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_tenant_file_asset" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_tenant_file_asset_tenant_id" ON "tenant_file_asset" ("tenant_id")`)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_file_asset_object_key" ON "tenant_file_asset" ("object_key") WHERE deleted_at IS NULL`)
    await queryRunner.query(`CREATE INDEX "idx_tenant_file_asset_tenant_category" ON "tenant_file_asset" ("tenant_id", "category")`)
    await queryRunner.query(`CREATE INDEX "idx_tenant_file_asset_status_expires" ON "tenant_file_asset" ("status", "expires_at")`)

    await queryRunner.query(`
      CREATE TABLE "tenant_storage_usage" (
        "tenant_id" uuid NOT NULL,
        "used_bytes" bigint NOT NULL DEFAULT '0',
        "reserved_bytes" bigint NOT NULL DEFAULT '0',
        "file_count" integer NOT NULL DEFAULT 0,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tenant_storage_usage" PRIMARY KEY ("tenant_id")
      )
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_storage_usage"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_file_asset_status_expires"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_file_asset_tenant_category"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_file_asset_object_key"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_file_asset_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_file_asset"`)
  }
}
