import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Status/action model, Phase 2: APP_REVIEWER is folded into PLATFORM_ADMIN.
 *
 *   - New permissions miniapp:publish and miniapp:rollback, granted to
 *     SUPER_ADMIN only (the independence check moved from four-eyes approval
 *     to the production switch).
 *   - PLATFORM_ADMIN keeps review, suspend, resume and request-archive; it
 *     gets miniapp:approve if an older seed forgot it.
 *   - APP_REVIEWER members move to PLATFORM_ADMIN, then the role and its
 *     permission mappings are deleted.
 *   - miniapp:reject is deleted (miniapp:approve covers request-changes) and
 *     ORG_ADMIN loses miniapp:suspend (platform-level action only).
 */
export class MergeReviewerIntoPlatformAdmin1797100000000
  implements MigrationInterface
{
  name = 'MergeReviewerIntoPlatformAdmin1797100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [name, action] of [
      ['miniapp:publish', 'publish'],
      ['miniapp:rollback', 'rollback'],
    ]) {
      await queryRunner.query(
        `
        INSERT INTO "permissions" ("id", "name", "resource", "action", "createdAt", "updatedAt")
        SELECT gen_random_uuid(), $1::varchar, 'miniapp', $2::varchar, now(), now()
        WHERE NOT EXISTS (SELECT 1 FROM "permissions" WHERE "name" = $1::varchar)
        `,
        [name, action],
      );
    }

    // Production switch: SUPER_ADMIN only.
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("roleId", "permissionId")
      SELECT r."id", p."id"
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r."name" = 'SUPER_ADMIN'
        AND p."name" IN ('miniapp:publish', 'miniapp:rollback')
        AND NOT EXISTS (
          SELECT 1 FROM "role_permissions" rp
          WHERE rp."roleId" = r."id" AND rp."permissionId" = p."id"
        )
    `);

    // PLATFORM_ADMIN reviews, suspends, resumes.
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("roleId", "permissionId")
      SELECT r."id", p."id"
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r."name" = 'PLATFORM_ADMIN'
        AND p."name" IN ('miniapp:approve', 'miniapp:suspend', 'miniapp:read')
        AND NOT EXISTS (
          SELECT 1 FROM "role_permissions" rp
          WHERE rp."roleId" = r."id" AND rp."permissionId" = p."id"
        )
    `);

    // Move reviewer members before the role disappears (onDelete: RESTRICT).
    await queryRunner.query(`
      UPDATE "staff_profiles" sp
      SET "roleId" = pa."id"
      FROM "roles" legacy, "roles" pa
      WHERE sp."roleId" = legacy."id"
        AND legacy."name" = 'APP_REVIEWER'
        AND pa."name" = 'PLATFORM_ADMIN'
    `);

    // ORG_ADMIN no longer suspends: a suspension is a platform-level action.
    await queryRunner.query(`
      DELETE FROM "role_permissions" rp
      USING "roles" r, "permissions" p
      WHERE rp."roleId" = r."id"
        AND rp."permissionId" = p."id"
        AND r."name" = 'ORG_ADMIN'
        AND p."name" = 'miniapp:suspend'
    `);

    await queryRunner.query(`
      DELETE FROM "role_permissions" rp
      WHERE rp."roleId" IN (SELECT "id" FROM "roles" WHERE "name" = 'APP_REVIEWER')
    `);

    await queryRunner.query(`
      DELETE FROM "role_permissions" rp
      WHERE rp."permissionId" IN (SELECT "id" FROM "permissions" WHERE "name" = 'miniapp:reject')
    `);

    await queryRunner.query(`DELETE FROM "roles" WHERE "name" = 'APP_REVIEWER'`);
    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "name" = 'miniapp:reject'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Profiles stay on PLATFORM_ADMIN: the reviewer identity is not recoverable
    // from a deleted role mapping, and PLATFORM_ADMIN is a superset.
    await queryRunner.query(`
      INSERT INTO "roles" ("id", "name", "description", "isActive", "createdAt", "updatedAt")
      SELECT gen_random_uuid(),
             'APP_REVIEWER',
             'Ecosystem Reviewer & Security Auditor: evaluates submissions on Review & Diff Deck, inspects CVEs/SBOMs, and issues verdicts',
             true, now(), now()
      WHERE NOT EXISTS (SELECT 1 FROM "roles" WHERE "name" = 'APP_REVIEWER')
    `);

    await queryRunner.query(`
      INSERT INTO "permissions" ("id", "name", "resource", "action", "createdAt", "updatedAt")
      SELECT gen_random_uuid(), 'miniapp:reject', 'miniapp', 'reject', now(), now()
      WHERE NOT EXISTS (SELECT 1 FROM "permissions" WHERE "name" = 'miniapp:reject')
    `);

    await queryRunner.query(`
      INSERT INTO "role_permissions" ("roleId", "permissionId")
      SELECT r."id", p."id"
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r."name" IN ('APP_REVIEWER', 'PLATFORM_ADMIN')
        AND p."name" IN ('miniapp:reject', 'miniapp:suspend')
        AND NOT EXISTS (
          SELECT 1 FROM "role_permissions" rp
          WHERE rp."roleId" = r."id" AND rp."permissionId" = p."id"
        )
    `);

    await queryRunner.query(`
      INSERT INTO "role_permissions" ("roleId", "permissionId")
      SELECT r."id", p."id"
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r."name" = 'ORG_ADMIN'
        AND p."name" = 'miniapp:suspend'
        AND NOT EXISTS (
          SELECT 1 FROM "role_permissions" rp
          WHERE rp."roleId" = r."id" AND rp."permissionId" = p."id"
        )
    `);

    await queryRunner.query(`
      DELETE FROM "role_permissions" rp
      WHERE rp."permissionId" IN (
        SELECT "id" FROM "permissions"
        WHERE "name" IN ('miniapp:publish', 'miniapp:rollback')
      )
    `);
    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "name" IN ('miniapp:publish', 'miniapp:rollback')`,
    );
  }
}
