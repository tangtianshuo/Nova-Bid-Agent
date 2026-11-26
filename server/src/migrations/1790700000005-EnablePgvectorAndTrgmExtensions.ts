import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 启用 PostgreSQL 向量与全文模糊检索扩展（pgvector + pg_trgm），为多租户 RAG 知识库奠基（ADR-102）。
 */
export class EnablePgvectorAndTrgmExtensions1790700000005 implements MigrationInterface {
  name = 'EnablePgvectorAndTrgmExtensions1790700000005'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "vector"`)
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pg_trgm"`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP EXTENSION IF EXISTS "pg_trgm"`)
    await queryRunner.query(`DROP EXTENSION IF EXISTS "vector"`)
  }
}
