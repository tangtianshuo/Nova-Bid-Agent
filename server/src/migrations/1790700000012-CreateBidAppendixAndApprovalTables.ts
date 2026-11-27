import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M8 工程专项附表与导出审批 DDL 迁移：创建 bid_appendix_table 与 bid_export_approval 表及租户索引。
 */
export class CreateBidAppendixAndApprovalTables1790700000012 implements MigrationInterface {
  name = 'CreateBidAppendixAndApprovalTables1790700000012'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "bid_appendix_table" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "proposal_id" uuid NOT NULL,
        "chapter_id" uuid,
        "appendix_type" character varying(30) NOT NULL,
        "title" character varying(200) NOT NULL,
        "template_source" character varying(20) NOT NULL DEFAULT 'system',
        "columns_schema" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "rows_data" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "chart_config" jsonb,
        CONSTRAINT "PK_bid_appendix_table" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_bid_appendix_tenant_proposal" ON "bid_appendix_table" ("tenant_id", "proposal_id")`)

    await queryRunner.query(`
      CREATE TABLE "bid_export_approval" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "dept_id" uuid,
        "project_id" uuid NOT NULL,
        "proposal_id" uuid NOT NULL,
        "applicant_id" uuid NOT NULL,
        "delta_words" integer NOT NULL DEFAULT 0,
        "cumulative_words" integer NOT NULL DEFAULT 0,
        "content_hash" character varying(64) NOT NULL DEFAULT '',
        "status" character varying(20) NOT NULL DEFAULT 'pending',
        "approver_id" uuid,
        "approved_at" TIMESTAMP WITH TIME ZONE,
        "reject_reason" text,
        "export_docx_file_id" uuid,
        "export_pdf_file_id" uuid,
        "physical_page_count" integer,
        "export_task_id" uuid,
        CONSTRAINT "PK_bid_export_approval" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_bid_export_approval_tenant_status" ON "bid_export_approval" ("tenant_id", "status")`)
    await queryRunner.query(`CREATE INDEX "idx_bid_export_approval_tenant_proposal" ON "bid_export_approval" ("tenant_id", "proposal_id")`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_export_approval_tenant_proposal"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_export_approval_tenant_status"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "bid_export_approval"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_appendix_tenant_proposal"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "bid_appendix_table"`)
  }
}
