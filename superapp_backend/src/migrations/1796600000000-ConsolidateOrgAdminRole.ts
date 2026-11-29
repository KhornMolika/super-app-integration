import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ORG_ADMIN is the only organization admin role. Moves every account on the
 * old ADMIN or ORGANIZATION_ADMIN role to ORG_ADMIN (keeping any permission
 * those roles had), then removes the two old roles.
 */
export class ConsolidateOrgAdminRole1796600000000 implements MigrationInterface {
  name = 'ConsolidateOrgAdminRole1796600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "roles" ("id", "name", "description", "isActive", "createdAt", "updatedAt")
      VALUES (
        gen_random_uuid(),
        'ORG_ADMIN',
        'Organization Administrator: supervises the mini apps, users, banners and audit trail of their own organization',
        true,
        now(),
        now()
      )
      ON CONFLICT ("name") DO NOTHING;
    `);

    await queryRunner.query(`
      DO $$
      DECLARE
        v_org_admin_id uuid;
      BEGIN
        SELECT "id" INTO v_org_admin_id FROM "roles" WHERE "name" = 'ORG_ADMIN' LIMIT 1;

        INSERT INTO "role_permissions" ("roleId", "permissionId")
        SELECT DISTINCT v_org_admin_id, rp."permissionId"
        FROM "role_permissions" rp
        JOIN "roles" r ON r."id" = rp."roleId"
        WHERE r."name" IN ('ADMIN', 'ORGANIZATION_ADMIN')
        ON CONFLICT DO NOTHING;

        UPDATE "staff_profiles" SET "roleId" = v_org_admin_id
        WHERE "roleId" IN (SELECT "id" FROM "roles" WHERE "name" IN ('ADMIN', 'ORGANIZATION_ADMIN'));

        DELETE FROM "role_permissions"
        WHERE "roleId" IN (SELECT "id" FROM "roles" WHERE "name" IN ('ADMIN', 'ORGANIZATION_ADMIN'));

        DELETE FROM "roles" WHERE "name" IN ('ADMIN', 'ORGANIZATION_ADMIN');
      END $$;
    `);
  }

  public async down(): Promise<void> {
    // Not reversible: the accounts stay on ORG_ADMIN.
  }
}
