import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M6 标书工作台 DDL 迁移：
 * 1. 扩展 bid_project 14 列（项目类型、开标时间、招标/清单/图纸附件、解析原文与结构化评分标准）；
 * 2. 新建租户级暗标样式方案表 bid_style_preset；
 * 3. 新建标书一对多投标方案表 bid_proposal。
 */
export class UpgradeBidProjectAndCreateProposalTables1790700000010 implements MigrationInterface {
  name = 'UpgradeBidProjectAndCreateProposalTables1790700000010'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "bid_project"
        ADD COLUMN IF NOT EXISTS "project_type" character varying(20) NOT NULL DEFAULT 'engineering',
        ADD COLUMN IF NOT EXISTS "bid_opening_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "tender_file_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS "boq_file_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS "drawing_file_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS "parsed_tender_markdown" text,
        ADD COLUMN IF NOT EXISTS "tender_requirements" text,
        ADD COLUMN IF NOT EXISTS "bid_composition" text,
        ADD COLUMN IF NOT EXISTS "scoring_criteria" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS "boq_summary" text,
        ADD COLUMN IF NOT EXISTS "drawing_summary" text,
        ADD COLUMN IF NOT EXISTS "parse_status" character varying(20) NOT NULL DEFAULT 'none',
        ADD COLUMN IF NOT EXISTS "parse_task_id" uuid,
        ADD COLUMN IF NOT EXISTS "parse_error_message" text
    `)

    await queryRunner.query(`
      CREATE TABLE "bid_style_preset" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "name" character varying(100) NOT NULL,
        "is_default" boolean NOT NULL DEFAULT false,
        "style_config" jsonb NOT NULL DEFAULT '{}'::jsonb,
        CONSTRAINT "PK_bid_style_preset" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_bid_style_preset_tenant_id" ON "bid_style_preset" ("tenant_id")`)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_bid_style_preset_tenant_name" ON "bid_style_preset" ("tenant_id", "name") WHERE deleted_at IS NULL`)

    await queryRunner.query(`
      CREATE TABLE "bid_proposal" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "dept_id" uuid,
        "project_id" uuid NOT NULL,
        "name" character varying(150) NOT NULL,
        "is_primary" boolean NOT NULL DEFAULT false,
        "target_pages" integer NOT NULL DEFAULT 100,
        "target_words" integer NOT NULL DEFAULT 50000,
        "style_config" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "outline_strategy" character varying(30) NOT NULL DEFAULT 'merged',
        "linked_kb_doc_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "linked_kb_product_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "stage" character varying(30) NOT NULL DEFAULT 'step1_setup',
        "progress_percent" smallint NOT NULL DEFAULT 0,
        "total_words" integer NOT NULL DEFAULT 0,
        "content_hash" character varying(64),
        "exported_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_bid_proposal" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_bid_proposal_tenant_id" ON "bid_proposal" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_bid_proposal_tenant_project" ON "bid_proposal" ("tenant_id", "project_id")`)
    await queryRunner.query(`CREATE INDEX "idx_bid_proposal_dept_id" ON "bid_proposal" ("dept_id")`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_proposal_dept_id"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_proposal_tenant_project"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_proposal_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "bid_proposal"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_bid_style_preset_tenant_name"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_style_preset_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "bid_style_preset"`)

    await queryRunner.query(`
      ALTER TABLE "bid_project"
        DROP COLUMN IF EXISTS "parse_error_message",
        DROP COLUMN IF EXISTS "parse_task_id",
        DROP COLUMN IF EXISTS "parse_status",
        DROP COLUMN IF EXISTS "drawing_summary",
        DROP COLUMN IF EXISTS "boq_summary",
        DROP COLUMN IF EXISTS "scoring_criteria",
        DROP COLUMN IF EXISTS "bid_composition",
        DROP COLUMN IF EXISTS "tender_requirements",
        DROP COLUMN IF EXISTS "parsed_tender_markdown",
        DROP COLUMN IF EXISTS "drawing_file_ids",
        DROP COLUMN IF EXISTS "boq_file_ids",
        DROP COLUMN IF EXISTS "tender_file_ids",
        DROP COLUMN IF EXISTS "bid_opening_at",
        DROP COLUMN IF EXISTS "project_type"
    `)
  }
}
