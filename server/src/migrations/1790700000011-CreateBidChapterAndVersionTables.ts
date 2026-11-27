import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M7 标书目录与正文写作 DDL 迁移：创建 bid_chapter 与 bid_chapter_version 表及相关租户隔离索引。
 */
export class CreateBidChapterAndVersionTables1790700000011 implements MigrationInterface {
  name = 'CreateBidChapterAndVersionTables1790700000011'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "bid_chapter" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "proposal_id" uuid NOT NULL,
        "parent_id" uuid,
        "level" smallint NOT NULL DEFAULT 1,
        "sort_order" integer NOT NULL DEFAULT 0,
        "numbering" character varying(40) NOT NULL DEFAULT '',
        "title" character varying(200) NOT NULL,
        "scoring_point_refs" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "writing_idea" text,
        "target_pages" numeric(8,2) NOT NULL DEFAULT 2,
        "target_words" integer NOT NULL DEFAULT 1000,
        "actual_words" integer NOT NULL DEFAULT 0,
        "content_html" text,
        "content_json" jsonb,
        "status" character varying(20) NOT NULL DEFAULT 'pending',
        "current_version" integer NOT NULL DEFAULT 0,
        "last_task_id" uuid,
        CONSTRAINT "PK_bid_chapter" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_bid_chapter_tenant_id" ON "bid_chapter" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_bid_chapter_tenant_proposal" ON "bid_chapter" ("tenant_id", "proposal_id")`)

    await queryRunner.query(`
      CREATE TABLE "bid_chapter_version" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "creator" uuid,
        "create_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updater" uuid,
        "update_time" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        "tenant_id" uuid NOT NULL,
        "chapter_id" uuid NOT NULL,
        "proposal_id" uuid NOT NULL,
        "version_no" integer NOT NULL,
        "source" character varying(20) NOT NULL,
        "content_html" text,
        "content_json" jsonb,
        "word_count" integer NOT NULL DEFAULT 0,
        "rag_citations" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "prompt_snapshot" jsonb,
        CONSTRAINT "PK_bid_chapter_version" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`CREATE INDEX "idx_bid_chapter_version_tenant_id" ON "bid_chapter_version" ("tenant_id")`)
    await queryRunner.query(`CREATE INDEX "idx_bid_chapter_version_tenant_chapter" ON "bid_chapter_version" ("tenant_id", "chapter_id")`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_chapter_version_tenant_chapter"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_chapter_version_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "bid_chapter_version"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_chapter_tenant_proposal"`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_bid_chapter_tenant_id"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "bid_chapter"`)
  }
}
