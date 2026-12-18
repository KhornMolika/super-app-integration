import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Personal Telegram alerts and the default team channel used the same
 * identities.telegramChatId column, so saving one overwrote the other.
 * Add a dedicated team column and move legacy negative group IDs into it.
 */
export class SeparateTelegramTeamChat1797200000000 implements MigrationInterface {
  name = 'SeparateTelegramTeamChat1797200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE identities
      ADD COLUMN IF NOT EXISTS "teamTelegramChatId" varchar NULL
    `);

    await queryRunner.query(`
      UPDATE identities
      SET "teamTelegramChatId" = "telegramChatId",
          "telegramChatId" = NULL,
          "telegramUsername" = NULL,
          "telegramConnectedAt" = NULL
      WHERE "telegramChatId" LIKE '-%'
        AND "teamTelegramChatId" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE identities
      SET "telegramChatId" = COALESCE("telegramChatId", "teamTelegramChatId")
      WHERE "teamTelegramChatId" IS NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE identities
      DROP COLUMN IF EXISTS "teamTelegramChatId"
    `);
  }
}
