import type { MigrationInterface, QueryRunner } from 'typeorm'

import { PLATFORM_TENANT_ID } from '../common/constants/tenant.constants'

/**
 * 存量系统表与业务样板表租户化迁移：
 * 1. 先以可空方式加 tenant_id 列；
 * 2. 将全部存量数据（含软删行）回填为平台租户哨兵 PLATFORM_TENANT_ID；
 * 3. 核心业务表收紧为 NOT NULL（操作/登录日志保持可空，容忍登录失败无法定位租户场景）；
 * 4. 保持 system_users 用户名全局唯一索引不变，重建角色/岗位/示例商品的部分唯一索引为租户内唯一。
 */
export class AddTenantScopeToSystemTables1790700000002 implements MigrationInterface {
  name = 'AddTenantScopeToSystemTables1790700000002'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. system_users：加 tenant_id / email，放宽 username 列宽至 64（兼容邮箱形态账号），保持用户名全局唯一
    await queryRunner.query(`ALTER TABLE "system_users" ADD COLUMN "tenant_id" uuid`)
    await queryRunner.query(`ALTER TABLE "system_users" ADD COLUMN "email" character varying(100)`)
    await queryRunner.query(`ALTER TABLE "system_users" ALTER COLUMN "username" TYPE character varying(64)`)
    await queryRunner.query(`UPDATE "system_users" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL`, [PLATFORM_TENANT_ID])
    await queryRunner.query(`ALTER TABLE "system_users" ALTER COLUMN "tenant_id" SET NOT NULL`)
    await queryRunner.query(`CREATE INDEX "idx_system_users_tenant_id" ON "system_users" ("tenant_id")`)

    // 2. system_roles：加 tenant_id 并重建为租户内部分唯一索引
    await queryRunner.query(`ALTER TABLE "system_roles" ADD COLUMN "tenant_id" uuid`)
    await queryRunner.query(`UPDATE "system_roles" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL`, [PLATFORM_TENANT_ID])
    await queryRunner.query(`ALTER TABLE "system_roles" ALTER COLUMN "tenant_id" SET NOT NULL`)
    await queryRunner.query(`CREATE INDEX "idx_system_roles_tenant_id" ON "system_roles" ("tenant_id")`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_system_roles_code"`)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_system_roles_tenant_code" ON "system_roles" ("tenant_id", "code") WHERE deleted_at IS NULL`)

    // 3. system_dept：加 tenant_id
    await queryRunner.query(`ALTER TABLE "system_dept" ADD COLUMN "tenant_id" uuid`)
    await queryRunner.query(`UPDATE "system_dept" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL`, [PLATFORM_TENANT_ID])
    await queryRunner.query(`ALTER TABLE "system_dept" ALTER COLUMN "tenant_id" SET NOT NULL`)
    await queryRunner.query(`CREATE INDEX "idx_system_dept_tenant_id" ON "system_dept" ("tenant_id")`)

    // 4. system_post：加 tenant_id 并重建为租户内部分唯一索引
    await queryRunner.query(`ALTER TABLE "system_post" ADD COLUMN "tenant_id" uuid`)
    await queryRunner.query(`UPDATE "system_post" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL`, [PLATFORM_TENANT_ID])
    await queryRunner.query(`ALTER TABLE "system_post" ALTER COLUMN "tenant_id" SET NOT NULL`)
    await queryRunner.query(`CREATE INDEX "idx_system_post_tenant_id" ON "system_post" ("tenant_id")`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_system_post_code"`)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_system_post_tenant_code" ON "system_post" ("tenant_id", "code") WHERE deleted_at IS NULL`)

    // 5. demo_product：加 tenant_id 并重建为租户内部分唯一索引
    await queryRunner.query(`ALTER TABLE "demo_product" ADD COLUMN "tenant_id" uuid`)
    await queryRunner.query(`UPDATE "demo_product" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL`, [PLATFORM_TENANT_ID])
    await queryRunner.query(`ALTER TABLE "demo_product" ALTER COLUMN "tenant_id" SET NOT NULL`)
    await queryRunner.query(`CREATE INDEX "idx_demo_product_tenant_id" ON "demo_product" ("tenant_id")`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_demo_product_name"`)
    await queryRunner.query(`CREATE UNIQUE INDEX "uk_demo_product_tenant_name" ON "demo_product" ("tenant_id", "name") WHERE deleted_at IS NULL`)

    // 6. system_operate_log / system_login_log：加可空 tenant_id 并回填存量行
    await queryRunner.query(`ALTER TABLE "system_operate_log" ADD COLUMN "tenant_id" uuid`)
    await queryRunner.query(`UPDATE "system_operate_log" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL`, [PLATFORM_TENANT_ID])
    await queryRunner.query(`CREATE INDEX "idx_system_operate_log_tenant_id" ON "system_operate_log" ("tenant_id")`)

    await queryRunner.query(`ALTER TABLE "system_login_log" ADD COLUMN "tenant_id" uuid`)
    await queryRunner.query(`UPDATE "system_login_log" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL`, [PLATFORM_TENANT_ID])
    await queryRunner.query(`CREATE INDEX "idx_system_login_log_tenant_id" ON "system_login_log" ("tenant_id")`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_system_login_log_tenant_id"`)
    await queryRunner.query(`ALTER TABLE "system_login_log" DROP COLUMN IF EXISTS "tenant_id"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_system_operate_log_tenant_id"`)
    await queryRunner.query(`ALTER TABLE "system_operate_log" DROP COLUMN IF EXISTS "tenant_id"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_demo_product_tenant_name"`)
    await queryRunner.query(`CREATE INDEX "uk_demo_product_name" ON "demo_product" ("name") WHERE deleted_at IS NULL`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_demo_product_tenant_id"`)
    await queryRunner.query(`ALTER TABLE "demo_product" DROP COLUMN IF EXISTS "tenant_id"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_system_post_tenant_code"`)
    await queryRunner.query(`CREATE INDEX "uk_system_post_code" ON "system_post" ("code") WHERE deleted_at IS NULL`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_system_post_tenant_id"`)
    await queryRunner.query(`ALTER TABLE "system_post" DROP COLUMN IF EXISTS "tenant_id"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_system_dept_tenant_id"`)
    await queryRunner.query(`ALTER TABLE "system_dept" DROP COLUMN IF EXISTS "tenant_id"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uk_system_roles_tenant_code"`)
    await queryRunner.query(`CREATE INDEX "uk_system_roles_code" ON "system_roles" ("code") WHERE deleted_at IS NULL`)
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_system_roles_tenant_id"`)
    await queryRunner.query(`ALTER TABLE "system_roles" DROP COLUMN IF EXISTS "tenant_id"`)

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_system_users_tenant_id"`)
    await queryRunner.query(`ALTER TABLE "system_users" ALTER COLUMN "username" TYPE character varying(30)`)
    await queryRunner.query(`ALTER TABLE "system_users" DROP COLUMN IF EXISTS "email"`)
    await queryRunner.query(`ALTER TABLE "system_users" DROP COLUMN IF EXISTS "tenant_id"`)
  }
}
