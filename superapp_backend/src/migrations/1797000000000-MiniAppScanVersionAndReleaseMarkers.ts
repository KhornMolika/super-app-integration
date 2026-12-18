import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Status/action model, Phase 1:
 *   - mini_app_scans.passedAt: when a run reached PASSED (resume gate).
 *   - mini_app_scans.versionId: backfill from the scanned version label and
 *     index (miniAppId, versionId, createdAt).
 *   - mini_app_versions.shippedReleaseVersion: official release that shipped
 *     this ACTIVE row (compiled-app resume gate).
 *   - mini_app_status_events.targetVersionId: carrier for rollback requests.
 *   - builds: legacy SUCCESS/RUNNING -> COMPLETED/BUILDING.
 *   - legacy suspensions of never-live apps: reclassify to LIVE when a version
 *     was ever released, otherwise clear the suspension back to DRAFT.
 */
export class MiniAppScanVersionAndReleaseMarkers1797000000000
  implements MigrationInterface
{
  name = 'MiniAppScanVersionAndReleaseMarkers1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE mini_app_scans
      ADD COLUMN IF NOT EXISTS "passedAt" timestamptz NULL
    `);

    await queryRunner.query(`
      ALTER TABLE mini_app_versions
      ADD COLUMN IF NOT EXISTS "shippedReleaseVersion" varchar NULL
    `);

    await queryRunner.query(`
      ALTER TABLE mini_app_status_events
      ADD COLUMN IF NOT EXISTS "targetVersionId" uuid NULL
    `);

    await queryRunner.query(`
      UPDATE mini_app_scans
      SET "passedAt" = "completedAt"
      WHERE UPPER(status) = 'PASSED'
        AND "passedAt" IS NULL
        AND "completedAt" IS NOT NULL
    `);

    // Only unambiguous label matches: newest version row with that label.
    await queryRunner.query(`
      UPDATE mini_app_scans s
      SET "versionId" = v.id
      FROM (
        SELECT DISTINCT ON ("miniAppId", version)
          id, "miniAppId", version
        FROM mini_app_versions
        WHERE version IS NOT NULL
        ORDER BY "miniAppId", version, "createdAt" DESC
      ) v
      WHERE s."versionId" IS NULL
        AND s.version IS NOT NULL
        AND v."miniAppId" = s."miniAppId"
        AND v.version = s.version
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_mini_app_scans_app_version_created"
      ON mini_app_scans ("miniAppId", "versionId", "createdAt")
    `);

    await queryRunner.query(`
      UPDATE mini_app_builds
      SET "buildStatus" = 'COMPLETED'
      WHERE UPPER("buildStatus") = 'SUCCESS'
    `);

    await queryRunner.query(`
      UPDATE mini_app_builds
      SET "buildStatus" = 'BUILDING'
      WHERE UPPER("buildStatus") = 'RUNNING'
    `);

    const legacy = `
      SELECT m.id,
             (m."liveVersionId" IS NOT NULL OR EXISTS (
               SELECT 1 FROM mini_app_versions v
               WHERE v."miniAppId" = m.id AND UPPER(v.status) = 'ACTIVE'
             )) AS ever_live
      FROM mini_apps m
      JOIN (
        SELECT DISTINCT ON (e."miniAppId")
          e."miniAppId", e."previousAvailability"
        FROM mini_app_status_events e
        WHERE UPPER(e.type) = 'SUSPENDED'
        ORDER BY e."miniAppId", e."createdAt" DESC
      ) s ON s."miniAppId" = m.id
      WHERE UPPER(m.status) = 'SUSPENDED'
        AND UPPER(COALESCE(s."previousAvailability", '')) = 'TESTING'
    `;

    await queryRunner.query(`
      UPDATE mini_apps m
      SET status = CASE WHEN t.ever_live THEN 'LIVE' ELSE 'DRAFT' END
      FROM (${legacy}) t
      WHERE m.id = t.id
    `);

    await queryRunner.query(`
      INSERT INTO mini_app_status_events
        ("miniAppId", type, reason, "actorName", "createdAt")
      SELECT t.id,
             'RESUMED',
             'Legacy suspension reclassified: only a LIVE app may be suspended',
             'system',
             now()
      FROM (${legacy}) t
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_mini_app_scans_app_version_created"`,
    );
    await queryRunner.query(
      `ALTER TABLE mini_app_status_events DROP COLUMN IF EXISTS "targetVersionId"`,
    );
    await queryRunner.query(
      `ALTER TABLE mini_app_versions DROP COLUMN IF EXISTS "shippedReleaseVersion"`,
    );
    await queryRunner.query(
      `ALTER TABLE mini_app_scans DROP COLUMN IF EXISTS "passedAt"`,
    );
  }
}
