import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Live updates for the Back Office: every insert, real update and delete on
 * the tables below sends a small pg_notify on channel `fsa_change` (table,
 * operation and the ids needed to decide who may hear about it, never row
 * contents). The backend listens and pushes a `live.changed` socket event to
 * the rooms allowed to see that row, so screens refresh without polling.
 *
 * Done in the database so every write path is covered: repository saves,
 * query-builder updates, raw SQL and other backend instances.
 */
const REALTIME_TABLES = [
  'mini_apps',
  'mini_app_builds',
  'mini_app_issues',
  'mini_app_legal',
  'mini_app_scans',
  'mini_app_status_events',
  'mini_app_versions',
  'mini_app_version_capabilities',
  'mini_app_collaborators',
  'capability_proposals',
  'capability_definitions',
  'notifications',
  'organizations',
  'identities',
  'staff_profiles',
  'roles',
  'permissions',
  'role_permissions',
  'developer_tokens',
  'audit_logs',
  'superapp_capabilities',
  'superapp_banners',
  'system_settings',
  'consumer_profiles',
];

export class AddRealtimeChangeTriggers1796800000000 implements MigrationInterface {
  name = 'AddRealtimeChangeTriggers1796800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION fsa_notify_change() RETURNS trigger AS $$
      DECLARE
        r jsonb;
      BEGIN
        IF TG_OP = 'DELETE' THEN r := to_jsonb(OLD); ELSE r := to_jsonb(NEW); END IF;
        PERFORM pg_notify('fsa_change', jsonb_strip_nulls(jsonb_build_object(
          't', TG_TABLE_NAME,
          'op', lower(TG_OP),
          'id', r->>'id',
          'miniAppId', r->>'miniAppId',
          'organizationId', r->>'organizationId',
          'ownerId', r->>'ownerId',
          'identityId', r->>'identityId',
          'actorId', r->>'actorId',
          'requestedById', r->>'requestedById',
          'roleId', r->>'roleId'
        ))::text);
        RETURN NULL;
      END;
      $$ LANGUAGE plpgsql;
    `);

    for (const table of REALTIME_TABLES) {
      if (!(await this.tableExists(queryRunner, table))) continue;
      await this.dropTriggers(queryRunner, table);
      await queryRunner.query(
        `CREATE TRIGGER fsa_change_write AFTER INSERT OR DELETE ON "${table}"
         FOR EACH ROW EXECUTE PROCEDURE fsa_notify_change()`,
      );
      // Saves that change nothing stay quiet
      await queryRunner.query(
        `CREATE TRIGGER fsa_change_update AFTER UPDATE ON "${table}"
         FOR EACH ROW WHEN (to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW))
         EXECUTE PROCEDURE fsa_notify_change()`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of REALTIME_TABLES) {
      if (!(await this.tableExists(queryRunner, table))) continue;
      await this.dropTriggers(queryRunner, table);
    }
    await queryRunner.query(`DROP FUNCTION IF EXISTS fsa_notify_change()`);
  }

  private async tableExists(
    queryRunner: QueryRunner,
    table: string,
  ): Promise<boolean> {
    const rows = await queryRunner.query(`SELECT to_regclass($1) AS t`, [
      `public."${table}"`,
    ]);
    return Boolean(rows?.[0]?.t);
  }

  private async dropTriggers(
    queryRunner: QueryRunner,
    table: string,
  ): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS fsa_change_write ON "${table}"`,
    );
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS fsa_change_update ON "${table}"`,
    );
  }
}
