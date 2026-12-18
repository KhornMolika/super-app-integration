import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Simplifies MiniAppVersion.status (VersionStatus):
 *   SUBMITTED / IN_REVIEW       -> PENDING_REVIEW
 *   REJECTED                    -> CHANGES_REQUESTED
 *   APPROVED (non-compiled)     -> READY_TO_PUBLISH
 *   APPROVED (compiled)         -> TESTING
 *   TEST_PASSED                 -> READY_TO_PUBLISH
 */
export class SimplifyVersionStatus1796900000000 implements MigrationInterface {
  name = 'SimplifyVersionStatus1796900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE mini_app_versions
      SET status = 'PENDING_REVIEW'
      WHERE UPPER(status) IN ('SUBMITTED', 'IN_REVIEW')
    `);

    await queryRunner.query(`
      UPDATE mini_app_versions
      SET status = 'CHANGES_REQUESTED'
      WHERE UPPER(status) = 'REJECTED'
    `);

    await queryRunner.query(`
      UPDATE mini_app_versions v
      SET status = CASE
        WHEN UPPER(COALESCE(v."integrationMethod", m."integrationMethod", '')) IN ('FLUTTER_PACKAGE', 'NATIVE_SDK')
          THEN 'TESTING'
        ELSE 'READY_TO_PUBLISH'
      END
      FROM mini_apps m
      WHERE v."miniAppId" = m.id
        AND UPPER(v.status) IN ('APPROVED', 'APPROVED_FOR_TESTING', 'BUILDING', 'BUILDING_STAGE_1', 'BUILD_FAILED')
    `);

    await queryRunner.query(`
      UPDATE mini_app_versions
      SET status = 'READY_TO_PUBLISH'
      WHERE UPPER(status) IN ('TEST_PASSED', 'BUILDING_STAGE_2')
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Non-destructive consolidation of legacy statuses.
  }
}
