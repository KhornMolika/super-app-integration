import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Records the exact Super App source commit for each verified official release
 * so store publishing can check out the release commit instead of a moving
 * branch tip.
 */
export class AddReleaseCommitShaToSuperAppCapabilities1797400000000
  implements MigrationInterface
{
  name = 'AddReleaseCommitShaToSuperAppCapabilities1797400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = await queryRunner.hasColumn(
      'superapp_capabilities',
      'releaseCommitSha',
    );
    if (!hasColumn) {
      await queryRunner.query(
        `ALTER TABLE "superapp_capabilities" ADD "releaseCommitSha" character varying(64)`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = await queryRunner.hasColumn(
      'superapp_capabilities',
      'releaseCommitSha',
    );
    if (hasColumn) {
      await queryRunner.query(
        `ALTER TABLE "superapp_capabilities" DROP COLUMN "releaseCommitSha"`,
      );
    }
  }
}
