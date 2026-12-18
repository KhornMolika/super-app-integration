import {
  OPERATIONAL_ISSUE_TYPES,
  describeOperationalIssue,
  resolveOperationalIssues,
  upsertOperationalIssue,
} from './operational-issue.helper';
import { buildFailureDiagnosis } from '../../notifications/helpers/failure-diagnosis.helper';

function makeRepo(initial: any[] = []) {
  const rows = initial;
  const repo: any = {
    rows,
    find: jest.fn(async ({ where }: any) =>
      rows.filter(
        (row) =>
          (!where.miniAppId || row.miniAppId === where.miniAppId) &&
          (!where.type || row.type === where.type) &&
          (!where.status || row.status === where.status),
      ),
    ),
    create: jest.fn((data: any) => ({ id: `issue-${rows.length + 1}`, ...data })),
    save: jest.fn(async (input: any) => {
      const items = Array.isArray(input) ? input : [input];
      for (const item of items) {
        if (!rows.includes(item)) rows.push(item);
      }
      return input;
    }),
  };
  return repo;
}

describe('operational issue lifecycle', () => {
  const scanDiagnosis = buildFailureDiagnosis({
    stage: 'SCAN',
    appName: 'Khmer OCR',
    errorMessage:
      "WorkflowScript: 428: unexpected char: '\\' @ line 428, column 121.",
  });

  it('creates one issue with the diagnosis and recommended fix', async () => {
    const repo = makeRepo();
    const issue = await upsertOperationalIssue(repo, {
      miniAppId: 'app-1',
      type: OPERATIONAL_ISSUE_TYPES.scan,
      diagnosis: scanDiagnosis,
      sourceKey: 'scan',
      detailsUrl: 'http://localhost:3002/miniapps/app-1',
    });

    expect(issue).not.toBeNull();
    expect(issue?.type).toBe('SCAN_PIPELINE_ERROR');
    expect(issue?.status).toBe('OPEN');
    expect(issue?.description).toContain('Security scan could not start');
    expect(issue?.description).toContain('Recommended fix');
    expect(issue?.metadata?.fingerprint).toBe(
      'SCAN_PIPELINE_ERROR:SCAN:scan',
    );
    expect(issue?.metadata?.diagnosis.code).toBe('SCAN_PIPELINE_SCRIPT_ERROR');
  });

  it('updates the existing open issue on repeated failures instead of duplicating', async () => {
    const repo = makeRepo();
    await upsertOperationalIssue(repo, {
      miniAppId: 'app-1',
      type: OPERATIONAL_ISSUE_TYPES.scan,
      diagnosis: scanDiagnosis,
      sourceKey: 'scan',
    });
    await upsertOperationalIssue(repo, {
      miniAppId: 'app-1',
      type: OPERATIONAL_ISSUE_TYPES.scan,
      diagnosis: scanDiagnosis,
      sourceKey: 'scan',
    });

    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0].metadata.occurrences).toBe(2);
  });

  it('resolves only matching operational issues after a successful scan', async () => {
    const diagnosis = buildFailureDiagnosis({
      stage: 'BUILD',
      appName: 'Flutter Artifact',
      errorMessage:
        'Got socket error trying to find package fsa_hr_miniapp at https://192.168.10.28:8443/repository/pub-group/.',
    });
    const repo = makeRepo([
      {
        id: 'scan-issue',
        miniAppId: 'app-1',
        type: OPERATIONAL_ISSUE_TYPES.scan,
        status: 'OPEN',
        metadata: {},
      },
      {
        id: 'build-issue',
        miniAppId: 'app-1',
        type: OPERATIONAL_ISSUE_TYPES.build,
        status: 'OPEN',
        metadata: {},
      },
      {
        id: 'security-finding',
        miniAppId: 'app-1',
        type: 'SECURITY_CHECK',
        status: 'OPEN',
        metadata: {},
      },
    ]);

    const resolved = await resolveOperationalIssues(
      repo,
      'app-1',
      [OPERATIONAL_ISSUE_TYPES.scan],
      'scan-passed',
    );

    expect(resolved).toBe(1);
    expect(repo.rows.find((r: any) => r.id === 'scan-issue').status).toBe(
      'RESOLVED',
    );
    expect(repo.rows.find((r: any) => r.id === 'build-issue').status).toBe(
      'OPEN',
    );
    expect(
      repo.rows.find((r: any) => r.id === 'security-finding').status,
    ).toBe('OPEN');
    expect(diagnosis.code).toBe('BUILD_PACKAGE_REGISTRY_UNREACHABLE');
  });

  it('builds a concise description for legacy issue rows', () => {
    const description = describeOperationalIssue(scanDiagnosis);
    expect(description).toMatch(/^Security scan could not start:/);
    expect(description).toContain('Developer:');
    expect(description).toContain('Platform:');
  });
});
