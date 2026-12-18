import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Gives notifications an explicit entity and organization context so
 * non-MiniApp alerts (users, organizations, capabilities, issues, platform
 * news) can route and scope to org admins without guessing from metadata.
 */
export class AddNotificationEntityContext1797700000000
  implements MigrationInterface
{
  name = 'AddNotificationEntityContext1797700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const columns: Array<{ name: string; sql: string }> = [
      {
        name: 'entityType',
        sql: `ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "entityType" character varying(32)`,
      },
      {
        name: 'entityId',
        sql: `ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "entityId" character varying(120)`,
      },
      {
        name: 'organizationId',
        sql: `ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "organizationId" uuid`,
      },
    ];

    for (const column of columns) {
      const hasColumn = await queryRunner.hasColumn('notifications', column.name);
      if (!hasColumn) {
        await queryRunner.query(column.sql);
      }
    }

    await queryRunner.query(
      `UPDATE "notifications" SET "entityType" = 'MINI_APP', "entityId" = "miniAppId" WHERE "miniAppId" IS NOT NULL AND "entityType" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['organizationId', 'entityId', 'entityType']) {
      const hasColumn = await queryRunner.hasColumn('notifications', column);
      if (hasColumn) {
        await queryRunner.query(
          `ALTER TABLE "notifications" DROP COLUMN "${column}"`,
        );
      }
    }
  }
}
