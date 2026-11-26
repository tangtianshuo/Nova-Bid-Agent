import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M5 企业知识资产域建表迁移：
 * 1. kb_category：三类知识库（doc / image / product）共用树形目录，COALESCE 防止根节点同名重复；
 * 2. kb_document：文档素材元数据与异步解析状态；
 * 3. kb_image：企业图库与文档抽图记录；
 * 4. kb_product：结构化产品参数库。
 */
export class CreateKbModuleTables1790700000009 implements MigrationInterface {
  name = 'CreateKbModuleTables1790700000009'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "kb_category" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "kb_type" character varying(20) NOT NULL,
        "parent_id" uuid,
        "name" character varying(100) NOT NULL,
        "sort" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_kb_category" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_kb_category_tenant_id" ON "kb_category" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_category_tenant_type" ON "kb_category" ("tenant_id", "kb_type")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_category_tenant_parent" ON "kb_category" ("tenant_id", "parent_id")`)
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uk_kb_category_tenant_type_parent_name"
      ON "kb_category" ("tenant_id", "kb_type", COALESCE("parent_id", '00000000-0000-0000-0000-000000000000'::uuid), "name")
      WHERE deleted_at IS NULL
    `)

    await queryRunner.query(`
      CREATE TABLE "kb_document" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "category_id" uuid,
        "file_asset_id" uuid NOT NULL,
        "title" character varying(200) NOT NULL,
        "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "parse_status" character varying(20) NOT NULL DEFAULT 'pending',
        "chunk_count" integer NOT NULL DEFAULT 0,
        "extracted_image_count" integer NOT NULL DEFAULT 0,
        "parse_task_id" uuid,
        "error_message" text,
        CONSTRAINT "PK_kb_document" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_kb_document_tenant_id" ON "kb_document" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_document_tenant_category" ON "kb_document" ("tenant_id", "category_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_document_tenant_status" ON "kb_document" ("tenant_id", "parse_status")`)

    await queryRunner.query(`
      CREATE TABLE "kb_image" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "category_id" uuid,
        "file_asset_id" uuid NOT NULL,
        "source_doc_id" uuid,
        "title" character varying(200) NOT NULL,
        "caption" text,
        "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "width" integer,
        "height" integer,
        "parse_status" character varying(20) NOT NULL DEFAULT 'ready',
        CONSTRAINT "PK_kb_image" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_kb_image_tenant_id" ON "kb_image" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_image_tenant_category" ON "kb_image" ("tenant_id", "category_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_image_tenant_source_doc" ON "kb_image" ("tenant_id", "source_doc_id")`)

    await queryRunner.query(`
      CREATE TABLE "kb_product" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "category_id" uuid,
        "name" character varying(200) NOT NULL,
        "product_type" character varying(100),
        "model_spec" character varying(200),
        "unit" character varying(50),
        "brand" character varying(100),
        "tech_params" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "description" text,
        "source_file_id" uuid,
        CONSTRAINT "PK_kb_product" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_kb_product_tenant_id" ON "kb_product" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_product_tenant_category" ON "kb_product" ("tenant_id", "category_id")`)
    await queryRunner.query(`CREATE INDEX "idx_kb_product_tenant_name" ON "kb_product" ("tenant_id", "name")`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_product_tenant_name"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_product_tenant_category"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_product_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_product"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_image_tenant_source_doc"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_image_tenant_category"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_image_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_image"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_document_tenant_status"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_document_tenant_category"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_document_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_document"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_kb_category_tenant_type_parent_name"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_category_tenant_parent"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_category_tenant_type"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_kb_category_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_category"`)
  }
}
