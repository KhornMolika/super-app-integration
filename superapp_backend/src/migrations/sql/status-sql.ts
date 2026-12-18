/*
 * SQL builders shared by migrations. They live outside src/migrations/*.ts on
 * purpose: TypeORM loads every export of a file the migrations glob matches
 * as a migration class, and a plain function there fails the whole run
 * ("... migration name is wrong").
 */

/** SQL: the stage an old lifecycle (or revision status) value stands for; NULL = leave the row. */
export function stageCase(expr: string): string {
  return `CASE ${expr}
    WHEN 'DRAFT' THEN 'DRAFT' WHEN 'QUARANTINE' THEN 'DRAFT'
    WHEN 'SUBMITTED' THEN 'PENDING_REVIEW' WHEN 'IN_REVIEW' THEN 'PENDING_REVIEW' WHEN 'PENDING_REVIEW' THEN 'PENDING_REVIEW'
    WHEN 'CHANGES_REQUESTED' THEN 'CHANGES_REQUESTED' WHEN 'REJECTED' THEN 'CHANGES_REQUESTED'
    WHEN 'APPROVED' THEN 'TESTING' WHEN 'APPROVED_FOR_TESTING' THEN 'TESTING'
    WHEN 'BUILDING' THEN 'TESTING' WHEN 'BUILDING_STAGE_1' THEN 'TESTING' WHEN 'BUILD_FAILED' THEN 'TESTING'
    WHEN 'TESTING' THEN 'TESTING'
    WHEN 'TEST_PASSED' THEN 'READY_TO_PUBLISH' WHEN 'BUILDING_STAGE_2' THEN 'READY_TO_PUBLISH' WHEN 'READY_TO_PUBLISH' THEN 'READY_TO_PUBLISH'
    ELSE NULL END`;
}

/** SQL: the app status for the old pair. */
export function appStatusCase(lifecycle: string, availability: string): string {
  return `CASE
    WHEN ${lifecycle} IN ('ARCHIVED', 'TERMINATED') THEN 'ARCHIVED'
    WHEN ${lifecycle} = 'SUSPENDED' OR ${availability} = 'SUSPENDED' THEN 'SUSPENDED'
    WHEN ${lifecycle} = 'ACTIVE' OR ${availability} = 'PRODUCTION' THEN 'LIVE'
    ELSE 'DRAFT' END`;
}
