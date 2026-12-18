import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * mini_apps.liveVersionId must point to an ACTIVE mini_app_versions row.
 * Older status transitions could leave it pointing at a PREVIOUS row while
 * the app itself was DRAFT, which made release verification treat the app as
 * active even though release planning correctly excluded it.
 */
export class ClearStaleLiveVersionIds1797500000000
  implements MigrationInterface
{
  name = 'ClearStaleLiveVersionIds1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "mini_apps" AS m
      SET "liveVersionId" = NULL
      WHERE m."liveVersionId" IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM "mini_app_versions" AS v
          WHERE v."id" = m."liveVersionId"
            AND v."status" = 'ACTIVE'
        )
    `);
  }

  public async down(): Promise<void> {
    // Data repair only; the previous stale pointers are intentionally not restored.
  }
}
