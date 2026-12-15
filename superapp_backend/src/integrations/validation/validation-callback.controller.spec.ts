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
    createQueryBuilder: jest.fn(),
    create: jest.fn((value: unknown) => value),
    save: jest.fn(async (value: unknown) => value),
  };
  const notificationsService = {
    createNotification: jest.fn().mockResolvedValue(undefined),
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
    expect(app.validationReport?.checks.dependency_scan.passed).toBe(false);
    expect(app.validationReport?.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'HOST_COMPATIBILITY_ERROR',
          severity: 'HIGH',
          category: 'DEPENDENCY',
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
