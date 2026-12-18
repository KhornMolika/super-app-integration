import { Repository } from 'typeorm';
import { MiniAppIssue } from '../entities/miniapp-issue.entity';
import type {
  FailureDiagnosis,
  FailureStage,
} from '../../notifications/helpers/failure-diagnosis.helper';

export const OPERATIONAL_ISSUE_TYPES = {
  scan: 'SCAN_PIPELINE_ERROR',
  build: 'BUILD_FAILURE',
  hostCompatibility: 'HOST_COMPATIBILITY_ERROR',
} as const;

export type OperationalIssueType =
  (typeof OPERATIONAL_ISSUE_TYPES)[keyof typeof OPERATIONAL_ISSUE_TYPES];

export interface UpsertOperationalIssueInput {
  miniAppId: string;
  type: OperationalIssueType;
  diagnosis: FailureDiagnosis;
  sourceKey?: string;
  version?: string;
  buildType?: string;
  severity?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  detailsUrl?: string;
}

function issueClassification(type: OperationalIssueType): string {
  switch (type) {
    case OPERATIONAL_ISSUE_TYPES.scan:
      return 'SCAN_PIPELINE';
    case OPERATIONAL_ISSUE_TYPES.build:
      return 'BUILD_FAILURE';
    case OPERATIONAL_ISSUE_TYPES.hostCompatibility:
      return 'HOST_COMPATIBILITY';
    default:
      return 'OPERATIONAL_FAILURE';
  }
}

export function describeOperationalIssue(diagnosis: FailureDiagnosis): string {
  const causes = diagnosis.causes.length
    ? diagnosis.causes.join(' ')
    : diagnosis.summary;
  const fixes = diagnosis.fixes.length
    ? diagnosis.fixes
        .map((fix) => `${fix.audience === 'PLATFORM' ? 'Platform' : 'Developer'}: ${fix.text}`)
        .join(' ')
    : '';
  return `${diagnosis.title}: ${diagnosis.summary} Cause: ${causes}${
    fixes ? ` Recommended fix: ${fixes}` : ''
  }`;
}

function fingerprintOf(
  type: OperationalIssueType,
  diagnosis: FailureDiagnosis,
  sourceKey?: string,
): string {
  return `${type}:${diagnosis.stage}:${sourceKey || diagnosis.code}`;
}

/**
 * Records one open issue per app + failure fingerprint. Re-running a failed
 * pipeline updates the existing issue instead of creating notification spam.
 * The repository is optional in unit-test contexts where no database is wired.
 */
export async function upsertOperationalIssue(
  repo: Repository<MiniAppIssue> | undefined,
  input: UpsertOperationalIssueInput,
): Promise<MiniAppIssue | null> {
  if (
    !repo ||
    typeof repo.find !== 'function' ||
    typeof repo.create !== 'function' ||
    typeof repo.save !== 'function'
  ) {
    return null;
  }

  const fingerprint = fingerprintOf(input.type, input.diagnosis, input.sourceKey);
  const now = new Date().toISOString();
  const openIssues = await repo.find({
    where: {
      miniAppId: input.miniAppId,
      type: input.type,
      status: 'OPEN',
    },
    order: { createdAt: 'DESC' },
    take: 25,
  });
  const existing = openIssues.find(
    (issue) => issue.metadata?.fingerprint === fingerprint,
  );
  const description = describeOperationalIssue(input.diagnosis);

  if (existing) {
    const previous = existing.metadata || {};
    existing.description = description;
    existing.severity = input.severity || 'HIGH';
    existing.classification = issueClassification(input.type);
    existing.metadata = {
      ...previous,
      fingerprint,
      diagnosis: input.diagnosis,
      diagnosisCode: input.diagnosis.code,
      version: input.version || previous.version,
      buildType: input.buildType || previous.buildType,
      detailsUrl: input.detailsUrl || previous.detailsUrl,
      occurrences: Number(previous.occurrences || 1) + 1,
      firstSeenAt: previous.firstSeenAt || previous.createdAt || now,
      lastSeenAt: now,
      technicalDetails: input.diagnosis.technicalDetails || null,
    };
    return repo.save(existing);
  }

  const issue = repo.create({
    miniAppId: input.miniAppId,
    type: input.type,
    severity: input.severity || 'HIGH',
    description,
    status: 'OPEN',
    classification: issueClassification(input.type),
    metadata: {
      fingerprint,
      diagnosis: input.diagnosis,
      diagnosisCode: input.diagnosis.code,
      version: input.version,
      buildType: input.buildType,
      detailsUrl: input.detailsUrl,
      occurrences: 1,
      firstSeenAt: now,
      lastSeenAt: now,
      technicalDetails: input.diagnosis.technicalDetails || null,
    },
  });
  return repo.save(issue);
}

/**
 * Resolves operational issues for the source that just succeeded. Security
 * findings have their own type (SECURITY_CHECK / VALIDATION_ERROR) and are not
 * touched here.
 */
export async function resolveOperationalIssues(
  repo: Repository<MiniAppIssue> | undefined,
  miniAppId: string,
  types: OperationalIssueType[],
  resolvedBy: string,
): Promise<number> {
  if (
    !repo ||
    typeof repo.find !== 'function' ||
    typeof repo.save !== 'function' ||
    !types.length
  ) {
    return 0;
  }

  const openIssues = await repo.find({
    where: { miniAppId, status: 'OPEN' },
  });
  const matching = openIssues.filter((issue) =>
    (types as string[]).includes(issue.type),
  );
  if (!matching.length) return 0;

  const resolvedAt = new Date().toISOString();
  for (const issue of matching) {
    issue.status = 'RESOLVED';
    issue.metadata = {
      ...(issue.metadata || {}),
      resolvedAt,
      resolvedBy,
    };
  }
  await repo.save(matching);
  return matching.length;
}

export function issueTypesForStage(stage: FailureStage): OperationalIssueType[] {
  if (stage === 'SCAN') return [OPERATIONAL_ISSUE_TYPES.scan];
  if (stage === 'HOST_COMPATIBILITY') {
    return [OPERATIONAL_ISSUE_TYPES.hostCompatibility];
  }
  if (stage === 'BUILD' || stage === 'PUBLISH') {
    return [OPERATIONAL_ISSUE_TYPES.build];
  }
  return [];
}
