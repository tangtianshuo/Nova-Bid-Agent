import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M4 基础设施迁移：
 * 1. 创建 kb_chunk_embedding 多租户知识库切片与 pgvector 向量存储表（含 HNSW + GIN 全文索引）；
 * 2. 为 system_roles 增加 data_scope（租户内数据范围权限）；
 * 3. 为 bid_project 增加 dept_id（部门级数据隔离列）；
 * 4. 创建 tenant_config 租户级配置覆盖表。
 */
export class CreateVectorDataScopeAndTenantConfig1790700000008 implements MigrationInterface {
  name = 'CreateVectorDataScopeAndTenantConfig1790700000008'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "kb_chunk_embedding" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "document_id" uuid NOT NULL,
        "kb_type" character varying(32) NOT NULL,
        "chunk_index" integer NOT NULL,
        "heading_path" character varying(255),
        "content" text NOT NULL,
        "token_count" integer NOT NULL DEFAULT 0,
        "metadata" jsonb,
        "embedding" vector(1024),
        "search_vector" tsvector,
        CONSTRAINT "PK_kb_chunk_embedding" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_kb_chunk_tenant_id" ON "kb_chunk_embedding" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_chunk_tenant_doc" ON "kb_chunk_embedding" ("tenant_id", "document_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_chunk_tenant_type" ON "kb_chunk_embedding" ("tenant_id", "kb_type")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_chunk_search_vector" ON "kb_chunk_embedding" USING GIN ("search_vector")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_chunk_embedding_hnsw" ON "kb_chunk_embedding" USING hnsw ("embedding" vector_cosine_ops)`)

    await queryRunner.query(`ALTER TABLE "system_roles" ADD COLUMN IF NOT EXISTS "data_scope" smallint NOT NULL DEFAULT 1`)

    await queryRunner.query(`ALTER TABLE "bid_project" ADD COLUMN IF NOT EXISTS "dept_id" uuid`)
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_bid_project_tenant_dept" ON "bid_project" ("tenant_id", "dept_id")`)

    await queryRunner.query(`
      CREATE TABLE "tenant_config" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "config_key" character varying(100) NOT NULL,
        "config_value" jsonb NOT NULL,
        "is_secret" boolean NOT NULL DEFAULT false,
        "remark" character varying(500),
        CONSTRAINT "PK_tenant_config" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_tenant_config_tenant_id" ON "tenant_config" ("tenant_id")`)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_tenant_config_tenant_key" ON "tenant_config" ("tenant_id", "config_key") WHERE deleted_at IS NULL`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_tenant_config_tenant_key"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_tenant_config_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "tenant_config"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_project_tenant_dept"`)
    await queryRunner.query(`ALTER TABLE "bid_project" DROP COLUMN IF EXISTS "dept_id"`)
    await queryRunner.query(`ALTER TABLE "system_roles" DROP COLUMN IF EXISTS "data_scope"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_chunk_embedding_hnsw"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_chunk_search_vector"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_chunk_tenant_type"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_chunk_tenant_doc"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_chunk_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_chunk_embedding"`)
  }
}
