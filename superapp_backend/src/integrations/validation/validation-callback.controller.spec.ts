import { MiniApp } from '../../miniapps/entities/miniapp.entity';
import { ValidationCallbackController } from './validation-callback.controller';

const APP_ID = '11111111-1111-4111-8111-111111111111';

function setup(
  app: MiniApp,
  extras: {
    storageService?: any;
    pubspecPrecheckService?: any;
  } = {},
) {
  const miniappRepository = {
    findOne: jest.fn().mockResolvedValue(app),
    save: jest.fn(async (saved: MiniApp) => saved),
  };
  const issueRepository = {
    delete: jest.fn().mockResolvedValue(undefined),
    createQueryBuilder: jest.fn(() => {
      const qb: any = {};
      qb.delete = jest.fn(() => qb);
      qb.from = jest.fn(() => qb);
      qb.where = jest.fn(() => qb);
      qb.andWhere = jest.fn(() => qb);
      qb.execute = jest.fn().mockResolvedValue({ affected: 0 });
      return qb;
    }),
    create: jest.fn((value: unknown) => value),
    save: jest.fn(async (value: unknown) => value),
  };
  const notificationsService = {
    createNotification: jest.fn().mockResolvedValue(undefined),
    notifyAdmins: jest.fn().mockResolvedValue(undefined),
    emitStageUpdate: jest.fn(),
  };
  const auditService = { log: jest.fn().mockResolvedValue(undefined) };
  const mailService = {
    sendValidationFailedEmail: jest.fn().mockResolvedValue(undefined),
    sendValidationPassedEmail: jest.fn().mockResolvedValue(undefined),
    sendMalwareIncidentEmail: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new ValidationCallbackController(
    miniappRepository as any,
    issueRepository as any,
    notificationsService as any,
    auditService as any,
    mailService as any,
    extras.storageService,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    extras.pubspecPrecheckService,
  );
  return { controller, notificationsService, issueRepository };
}

function submittedWebViewApp(): MiniApp {
  const app = new MiniApp();
  app.id = APP_ID;
  app.appId = 'com.fsa.ui_smoke';
  app.name = 'UI Smoke';
  app.appStatus = 'DRAFT';
  app.integrationMethod = 'WEBVIEW';
  app.lifecycleStatus = 'PENDING_REVIEW';
  app.validationStatus = 'RUNNING';
  return app;
}

describe('ValidationCallbackController: passed Jenkins scan', () => {
  it('moves a DRAFT version to PENDING_REVIEW only after the scan passed', async () => {
    const app = new MiniApp();
    app.id = APP_ID;
    app.appId = 'com.fsa.ui_smoke';
    app.name = 'UI Smoke';
    app.appStatus = 'DRAFT';
    app.integrationMethod = 'WEBVIEW';
    app.lifecycleStatus = 'DRAFT';
    app.validationStatus = 'RUNNING';
    const { controller } = setup(app);

    const result = await controller.handleValidationCallback({
      miniAppId: APP_ID,
      method: 'WEBVIEW',
      status: 'PASSED',
      score: 100,
      checks: { ssrf: { passed: true }, dast_zap: { passed: true } },
      findings: [],
    });

    expect(app.lifecycleStatus).toBe('PENDING_REVIEW');
    expect(app.validationStatus).toBe('PASSED');
    expect(result).toMatchObject({
      success: true,
      newStatus: 'PENDING_REVIEW',
      validationStatus: 'PASSED',
    });
  });

  it('fails a Flutter package scan when the SuperApp host compatibility dry-run fails', async () => {
    const app = new MiniApp();
    app.id = APP_ID;
    app.appId = 'com.fsa.hr';
    app.name = 'HR Package';
    app.appStatus = 'DRAFT';
    app.integrationMethod = 'FLUTTER_PACKAGE';
    app.lifecycleStatus = 'DRAFT';
    app.validationStatus = 'RUNNING';
    app.integrationConfig = {
      packageName: 'fsa_hr_miniapp',
      packageStoragePath: 'quarantine/packages/fsa_hr_miniapp/2.0.0/archive.zip',
    };
    const storageService = {
      packageSubmissionsBucket: 'superapp-storage',
      getObjectBuffer: jest.fn().mockResolvedValue(Buffer.from('zip')),
    };
    const pubspecPrecheckService = {
      runHostDryRunForArchive: jest.fn().mockResolvedValue({
        executed: true,
        compatible: false,
        message: 'Compile compatibility check failed for MiniApp "fsa_hr_miniapp" against SuperApp host. Affected packages: flutter_html, csslib. Errors: Method not found.',
        conflicts: ["Error: Method not found: 'matches'"],
        offendingPackages: ['flutter_html', 'csslib'],
      }),
    };
    const { controller, issueRepository } = setup(app, {
      storageService,
      pubspecPrecheckService,
    });

    const result = await controller.handleValidationCallback({
      miniAppId: APP_ID,
      method: 'FLUTTER_PACKAGE',
      status: 'PASSED',
      score: 100,
      checks: {
        ingest: { passed: true, details: 'package read' },
        dependency_scan: { passed: true, details: 'Trivy: no known vulnerabilities.' },
      },
      findings: [],
    });

    expect(storageService.getObjectBuffer).toHaveBeenCalled();
    expect(pubspecPrecheckService.runHostDryRunForArchive).toHaveBeenCalledWith(
      expect.any(Buffer),
      'fsa_hr_miniapp',
      expect.objectContaining({ pubGetTimeoutMs: 45000, bundleTimeoutMs: 45000 }),
    );
    expect(app.validationStatus).toBe('FAILED');
    expect(app.lifecycleStatus).toBe('DRAFT');
    expect(app.validationReport?.checks.dependency_scan.passed).toBe(true);
    expect(app.validationReport?.checks.capability_gate.passed).toBe(false);
    expect(app.validationReport?.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'HOST_COMPATIBILITY_ERROR',
          severity: 'HIGH',
          category: 'HOST_COMPATIBILITY',
          engineId: 'capability_gate',
          metadata: expect.objectContaining({
            offendingPackages: ['flutter_html', 'csslib'],
            conflicts: ["Error: Method not found: 'matches'"],
          }),
        }),
      ]),
    );
    expect(issueRepository.save).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          description: expect.stringContaining('[HOST_COMPATIBILITY_ERROR]'),
        }),
      ]),
    );
    const savedIssue = (issueRepository.save.mock.calls as any[]).flatMap(([v]) => v)[0];
    expect(savedIssue.description).toContain('flutter_html');
    expect(savedIssue.description).toContain('csslib');
    expect(savedIssue.description).toContain("Method not found: 'matches'");
    expect(result).toMatchObject({
      success: true,
      validationStatus: 'FAILED',
    });
  });

  it('reports a host dry-run registry TLS failure as a platform issue, not host compatibility', async () => {
    const app = new MiniApp();
    app.id = APP_ID;
    app.appId = 'com.fsa.hr';
    app.name = 'HR Package';
    app.appStatus = 'DRAFT';
    app.integrationMethod = 'FLUTTER_PACKAGE';
    app.lifecycleStatus = 'DRAFT';
    app.validationStatus = 'RUNNING';
    app.integrationConfig = {
      packageName: 'fsa_hr_miniapp',
      packageStoragePath: 'quarantine/packages/fsa_hr_miniapp/2.0.0/archive.zip',
    };
    const storageService = {
      packageSubmissionsBucket: 'superapp-storage',
      getObjectBuffer: jest.fn().mockResolvedValue(Buffer.from('zip')),
    };
    const pubspecPrecheckService = {
      runHostDryRunForArchive: jest.fn().mockResolvedValue({
        executed: true,
        compatible: false,
        stage: 'pub_get',
        failureKind: 'platform_registry',
        message:
          'Host compatibility check could not run because the scan runner could not access the package registry while resolving "fsa_hr_miniapp".',
        conflicts: [],
        offendingPackages: [],
        diagnostics: [
          'The scan runner could not reach the package registry at https://192.168.10.28:8443/repository/pub-group while resolving "fsa_hr_miniapp".',
          'Flutter/Dart error: Got TLS error trying to find package fsa_hr_miniapp',
          'No MiniApp dependency conflict was identified. This is a platform/scan-runner registry access or TLS trust problem.',
        ],
      }),
    };
    const { controller } = setup(app, {
      storageService,
      pubspecPrecheckService,
    });
    await controller.handleValidationCallback({
      miniAppId: APP_ID,
      method: 'FLUTTER_PACKAGE',
      status: 'PASSED',
      score: 100,
      checks: {
        ingest: { passed: true, details: 'package read' },
        dependency_scan: { passed: true, details: 'Trivy: no known vulnerabilities.' },
        capability_gate: { passed: true, details: 'Capabilities allowed.' },
      },
      findings: [],
    });
    const finding = app.validationReport?.findings?.find(
      (f: any) => f.id === 'SCAN_REGISTRY_ACCESS_ERROR',
    ) as any;
    expect(finding).toMatchObject({
      severity: 'HIGH',
      category: 'SCAN_ENVIRONMENT',
      engineId: 'capability_gate',
      responsibleParty: 'PLATFORM',
      responsibleLabel: 'Reviewer / Platform team',
      requesterAction: 'No MiniApp change is required for this error.',
      metadata: expect.objectContaining({
        diagnostics: expect.arrayContaining([
          expect.stringContaining('Got TLS error'),
        ]),
        offendingPackages: [],
        conflicts: [],
      }),
    });
    expect(app.validationReport?.findings).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'HOST_COMPATIBILITY_ERROR' }),
      ]),
    );
    expect(app.validationReport?.checks.capability_gate.details).toContain(
      'package registry',
    );
  });

  it('reports a missing registry credential as a scan environment failure, not host compatibility', async () => {
    const app = new MiniApp();
    app.id = APP_ID;
    app.appId = 'com.fsa.hr';
    app.name = 'HR Package';
    app.appStatus = 'DRAFT';
    app.integrationMethod = 'FLUTTER_PACKAGE';
    app.lifecycleStatus = 'DRAFT';
    app.validationStatus = 'RUNNING';
    app.integrationConfig = {
      packageName: 'fsa_hr_miniapp',
      packageStoragePath: 'quarantine/packages/fsa_hr_miniapp/2.0.0/archive.zip',
    };
    const storageService = {
      packageSubmissionsBucket: 'superapp-storage',
      getObjectBuffer: jest.fn().mockResolvedValue(Buffer.from('zip')),
    };
    const pubspecPrecheckService = {
      runHostDryRunForArchive: jest.fn().mockResolvedValue({
        executed: true,
        compatible: false,
        stage: 'pub_get',
        failureKind: 'registry_auth',
        message: 'Dependency resolution could not run because the scan runner is missing environment variable "FSA_PUB_TOKEN".',
        conflicts: [],
        offendingPackages: [],
        diagnostics: [
          'Saved credential for "https://192.168.1.6:8443/repository/pub-group/" pub repository requires environment variable named "FSA_PUB_TOKEN" but not defined.',
          'Failed to update packages.',
        ],
        registryAuth: {
          registryUrl: 'https://192.168.1.6:8443/repository/pub-group/',
          envVar: 'FSA_PUB_TOKEN',
          diagnostics: [
            'Saved credential for "https://192.168.1.6:8443/repository/pub-group/" pub repository requires environment variable named "FSA_PUB_TOKEN" but not defined.',
            'Failed to update packages.',
          ],
        },
      }),
    };
    const { controller, issueRepository, notificationsService } = setup(app, {
      storageService,
      pubspecPrecheckService,
    });

    const result = await controller.handleValidationCallback({
      miniAppId: APP_ID,
      method: 'FLUTTER_PACKAGE',
      status: 'PASSED',
      score: 100,
      checks: {
        ingest: { passed: true, details: 'package read' },
        dependency_scan: { passed: true, details: 'Trivy: no known vulnerabilities.' },
        capability_gate: { passed: true, details: 'Capabilities allowed.' },
      },
      findings: [],
    });

    expect(app.validationStatus).toBe('FAILED');
    expect(app.validationReport?.checks.dependency_scan.passed).toBe(false);
    expect(app.validationReport?.checks.capability_gate.passed).toBe(true);
    const finding = app.validationReport?.findings?.find(
      (f: any) => f.id === 'PUB_REGISTRY_AUTH_ERROR',
    ) as any;
    expect(finding).toMatchObject({
      severity: 'HIGH',
      category: 'SCAN_ENVIRONMENT',
      engineId: 'dependency_scan',
      title: 'Registry credential missing on scan runner',
      metadata: expect.objectContaining({
        missingEnvVar: 'FSA_PUB_TOKEN',
        registryUrl: 'https://192.168.1.6:8443/repository/pub-group/',
        offendingPackages: [],
        conflicts: [],
      }),
    });
    expect(finding.recommendation).toMatch(/Reviewer \/ Platform team fix/);
    expect(finding.metadata.diagnostics.join(' ')).not.toMatch(/Saved credential/);
    expect(app.validationReport?.findings).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'HOST_COMPATIBILITY_ERROR' }),
      ]),
    );

    const savedIssue = (issueRepository.save.mock.calls as any[])
      .flatMap(([v]) => v)
      .find((i: any) => i.metadata?.findingId === 'PUB_REGISTRY_AUTH_ERROR');
    expect(savedIssue.description).toContain('Why it failed:');
    expect(savedIssue.description).toContain('FSA_PUB_TOKEN');
    expect(savedIssue.description).not.toContain('Saved credential');
    expect(savedIssue.description).toContain('Responsible: Reviewer / Platform team');
    expect(savedIssue.metadata).toMatchObject({
      missingEnvVar: 'FSA_PUB_TOKEN',
      registryUrl: 'https://192.168.1.6:8443/repository/pub-group/',
      responsibleParty: 'PLATFORM',
      responsibleLabel: 'Reviewer / Platform team',
    });

    // Platform-owned findings go to platform admins only; the app owner is not
    // blamed or notified for a scan-runner credential problem.
    expect(
      notificationsService.createNotification.mock.calls.some(
        (c: any[]) => c[2]?.includes?.('Registry credential missing on scan runner'),
      ),
    ).toBe(false);
    const adminNotification = notificationsService.notifyAdmins.mock.calls.find(
      (c: any[]) => c[1]?.includes?.('Registry credential missing on scan runner'),
    );
    expect(adminNotification?.[1]).toContain('FSA_PUB_TOKEN');
    expect(adminNotification?.[1]).toContain('Responsible: Reviewer / Platform team');
    expect(adminNotification?.[4]?.issueNotification?.blocks?.[0]).toMatchObject({
      checkId: 'dependency_scan',
      findings: [
        expect.objectContaining({
          missingEnvVar: 'FSA_PUB_TOKEN',
          packages: [],
          conflicts: [],
          responsibleParty: 'PLATFORM',
          responsible: 'Reviewer / Platform team',
        }),
      ],
    });
    expect(adminNotification?.[5]).toMatchObject({
      roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'],
      audience: 'PLATFORM_ADMINS',
    });
    expect(result).toMatchObject({ success: true, validationStatus: 'FAILED' });
  });
});

describe('ValidationCallbackController: failed Jenkins scan', () => {
  it('resets a PENDING_REVIEW version back to DRAFT so it leaves review', async () => {
    const app = submittedWebViewApp();
    const { controller } = setup(app);

    const result = await controller.handleValidationCallback({
      miniAppId: APP_ID,
      method: 'WEBVIEW',
      status: 'FAILED',
      score: 45,
      checks: { ssrf: { passed: false, details: 'Invalid target URL: Invalid URL' } },
      findings: [
        {
          id: 'SSRF_RESTRICTED_IP',
          severity: 'CRITICAL',
          category: 'NETWORK_SECURITY',
          title: 'SSRF: Restricted IP Prohibited',
          description: 'Invalid target URL: Invalid URL',
        },
      ],
    });

    expect(app.lifecycleStatus).toBe('DRAFT');
    expect(app.validationStatus).toBe('FAILED');
    expect(result).toMatchObject({
      success: true,
      newStatus: 'DRAFT',
      validationStatus: 'FAILED',
    });
  });

  it('keeps PENDING_REVIEW on a platform-only scanner failure (no reset)', async () => {
    const app = submittedWebViewApp();
    const { controller } = setup(app);

    const result = await controller.handleValidationCallback({
      miniAppId: APP_ID,
      method: 'WEBVIEW',
      status: 'FAILED',
      score: 0,
      checks: {},
      findings: [
        {
          id: 'SCANNER_ERROR_TIMEOUT',
          severity: 'CRITICAL',
          category: 'SCANNER_ERROR',
          title: 'Scanner timeout',
          description: 'The scanner did not respond.',
        },
      ],
    });

    expect(app.lifecycleStatus).toBe('PENDING_REVIEW');
    expect(result).toMatchObject({ validationStatus: 'FAILED' });
  });
});
