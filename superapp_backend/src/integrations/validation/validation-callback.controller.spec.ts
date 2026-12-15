import { MiniApp } from '../../miniapps/entities/miniapp.entity';
import { ValidationCallbackController } from './validation-callback.controller';

const APP_ID = '11111111-1111-4111-8111-111111111111';

function setup(app: MiniApp) {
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
  );
  return { controller, notificationsService };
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
