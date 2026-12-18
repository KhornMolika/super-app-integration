import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Store publishing submissions live in their own table so store marketing
 * versions and monotonic store build numbers (Play versionCode / Apple
 * CFBundleVersion) are independent from the internal Super App release tags
 * in superapp_capabilities (e.g. internal v2.0.0 can be published to stores
 * as 1.0.0 build 1).
 */
export class CreateSuperAppStoreReleases1797300000000
  implements MigrationInterface
{
  name = 'CreateSuperAppStoreReleases1797300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "superapp_store_releases" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "sourceReleaseVersion" varchar(64) NOT NULL,
        "platform" varchar(16) NOT NULL,
        "storeVersionName" varchar(32) NOT NULL,
        "storeBuildNumber" integer NOT NULL,
        "status" varchar(32) NOT NULL DEFAULT 'PENDING',
        "track" varchar(32),
        "playStoreTrack" varchar(32),
        "appStoreStatus" varchar(32),
        "triggeredBy" varchar(128),
        "jenkinsQueueId" integer,
        "artifactUrl" varchar(1024),
        "errorMessage" text,
        "stages" jsonb,
        "startedAt" TIMESTAMP WITH TIME ZONE,
        "completedAt" TIMESTAMP WITH TIME ZONE,
        "storePublishedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_superapp_store_releases_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_superapp_store_releases_platform_build"
      ON "superapp_store_releases" ("platform", "storeBuildNumber")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_superapp_store_releases_source"
      ON "superapp_store_releases" ("sourceReleaseVersion")
    `);

    // Live updates for /releases when a store submission is created or updated.
    const fnExists = await queryRunner.query(
      `SELECT to_regprocedure('fsa_notify_change()') AS fn`,
    );
    if (fnExists?.[0]?.fn) {
      await queryRunner.query(
        `DROP TRIGGER IF EXISTS fsa_change_write ON "superapp_store_releases"`,
      );
      await queryRunner.query(
        `DROP TRIGGER IF EXISTS fsa_change_update ON "superapp_store_releases"`,
      );
      await queryRunner.query(`
        CREATE TRIGGER fsa_change_write AFTER INSERT OR DELETE ON "superapp_store_releases"
        FOR EACH ROW EXECUTE PROCEDURE fsa_notify_change()
      `);
      await queryRunner.query(`
        CREATE TRIGGER fsa_change_update AFTER UPDATE ON "superapp_store_releases"
        FOR EACH ROW WHEN (to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW))
        EXECUTE PROCEDURE fsa_notify_change()
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS fsa_change_write ON "superapp_store_releases"`,
    );
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS fsa_change_update ON "superapp_store_releases"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "superapp_store_releases"`);
  }
}
