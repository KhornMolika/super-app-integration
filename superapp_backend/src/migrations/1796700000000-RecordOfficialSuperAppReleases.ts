import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Official Super App releases are recorded in the version registry
 * (superapp_capabilities), next to the test build versions:
 * - isRelease: the version was taken by an official release build
 * - releasedAt: when that release build succeeded (the newest one is Live)
 *
 * Before this, the live release lived only in data/super_app_release.json on
 * the backend's disk and no earlier release was kept anywhere. Backfilled from
 * the build runs that published to apk-releases. buildType = 'release' alone
 * is not enough: test builds are compiled in release mode too (found on prod:
 * test builds v1.3.4 to v1.5.0 carry buildType 'release', published to
 * apk-test-builds).
 */
export class RecordOfficialSuperAppReleases1796700000000 implements MigrationInterface {
  name = 'RecordOfficialSuperAppReleases1796700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "superapp_capabilities" ADD COLUMN IF NOT EXISTS "isRelease" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "superapp_capabilities" ADD COLUMN IF NOT EXISTS "releasedAt" TIMESTAMP WITH TIME ZONE`,
    );

    const hasBuilds = await queryRunner.hasTable('mini_app_builds');
    if (!hasBuilds) return;

    const released: Array<{ version: string; released_at: Date }> =
      await queryRunner.query(`
        SELECT
          CASE WHEN "version" ~ '^v' THEN "version" ELSE 'v' || "version" END AS version,
          MAX(COALESCE("completedAt", "updatedAt")) AS released_at
        FROM "mini_app_builds"
        WHERE "buildType" = 'release'
          AND "buildStatus" = 'COMPLETED'
          AND "buildStages"::text ILIKE '%apk-releases%'
          AND "buildStages"::text NOT ILIKE '%apk-test-builds%'
          AND "version" ~ '^v?[0-9]+\\.[0-9]+\\.[0-9]+$'
        GROUP BY 1
      `);

    for (const row of released) {
      const existing: Array<{ id: string }> = await queryRunner.query(
        `SELECT "id" FROM "superapp_capabilities" WHERE "superAppVersion" = $1`,
        [row.version],
      );
      if (existing.length > 0) {
        await queryRunner.query(
          `UPDATE "superapp_capabilities"
             SET "isRelease" = true,
                 "releasedAt" = COALESCE("releasedAt", $2),
                 "publishedAt" = COALESCE("publishedAt", $2)
           WHERE "superAppVersion" = $1`,
          [row.version, row.released_at],
        );
      } else {
        await queryRunner.query(
          `INSERT INTO "superapp_capabilities"
             ("superAppVersion", "platform", "capabilities", "publishedAt", "isRelease", "releasedAt", "createdAt")
           VALUES (
             $1,
             'ALL',
             COALESCE((SELECT "capabilities" FROM "superapp_capabilities" ORDER BY "createdAt" DESC LIMIT 1), ''),
             $2,
             true,
             $2,
             $2
           )`,
          [row.version, row.released_at],
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "superapp_capabilities" DROP COLUMN IF EXISTS "releasedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "superapp_capabilities" DROP COLUMN IF EXISTS "isRelease"`,
    );
  }
}
