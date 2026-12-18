import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Notification visibility is stored per row instead of being inferred from
 * title/type keywords at read time. Legacy platform-only rows are backfilled
 * so non-platform users stop seeing historical build/release/store alerts
 * that were previously written to their inbox.
 */
export class AddNotificationAudience1797600000000 implements MigrationInterface {
  name = 'AddNotificationAudience1797600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "notifications"
      ADD COLUMN IF NOT EXISTS "audience" character varying(24) NOT NULL DEFAULT 'USER'
    `);

    await queryRunner.query(`
      UPDATE "notifications"
      SET "audience" = 'PLATFORM_ADMINS'
      WHERE UPPER(COALESCE("type", '')) IN (
          'TEST_BUILD_READY',
          'MINIAPP_ARCHIVE_REQUESTED',
          'MINIAPP_ROLLBACK_REQUESTED'
        )
        OR UPPER(COALESCE("type", '')) LIKE 'STORE_PUBLISH_%'
        OR "title" LIKE 'SuperApp %'
        OR "title" LIKE '🚀 SuperApp %'
        OR "title" LIKE '🚨 SuperApp %'
        OR "title" LIKE '%Test Build%'
        OR "title" LIKE '%Release Build%'
        OR "title" LIKE '%Store Publish%'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "notifications" DROP COLUMN IF EXISTS "audience"`,
    );
  }
}
