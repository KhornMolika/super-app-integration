import { MiniappValidationHelper } from './miniapp-validation.helper';
import {
  SHUTDOWN_REASON,
  queuedMiniAppId,
  scanWaitReason,
  waitingForExecutor,
} from './scan-wait';

// What prod build #17 printed while Jenkins was in "Prepare for shutdown"
const SHUTDOWN_CONSOLE = [
  'Started by user admin',
  '[Pipeline] Start of Pipeline',
  '[Pipeline] node',
  'Still waiting to schedule task',
  'Waiting for next available executor',
  'Pausing (shutting down)',
].join('\n');
const RESUMED_CONSOLE =
  SHUTDOWN_CONSOLE +
  '\nResuming build at Sun Nov 29 17:14:51 ICT 2026 after Jenkins restart' +
  '\nRunning on Jenkins in /var/jenkins_home/workspace/miniapp-validation-deep-link' +
  '\n[STAGE 1] Scheme audit';

describe('scan-wait', () => {
  it('sees a build waiting for an executor until it runs', () => {
    expect(waitingForExecutor(SHUTDOWN_CONSOLE)).toBe(true);
    expect(waitingForExecutor(RESUMED_CONSOLE)).toBe(false);
    expect(waitingForExecutor('')).toBe(false);
  });

  it('explains a build held by a Jenkins shutdown', () => {
    expect(
      scanWaitReason({
        build: { building: true, consoleText: SHUTDOWN_CONSOLE },
      }),
    ).toBe(SHUTDOWN_REASON);
    expect(
      scanWaitReason({
        build: { building: true, consoleText: RESUMED_CONSOLE },
      }),
    ).toBeNull();
  });

  it('explains a queued scan, and says nothing when Jenkins shows nothing waiting', () => {
    const jenkins = {
      reachable: true,
      quietingDown: false,
      queued: true,
      why: 'Waiting for next available executor',
    };
    expect(scanWaitReason({ jenkins })).toBe(
      'The scan is waiting in the Jenkins queue: Waiting for next available executor.',
    );
    expect(
      scanWaitReason({ jenkins: { ...jenkins, quietingDown: true } }),
    ).toBe(SHUTDOWN_REASON);
    expect(
      scanWaitReason({ jenkins: { ...jenkins, queued: false } }),
    ).toBeNull();
    expect(
      scanWaitReason({
        jenkins: { reachable: false, quietingDown: false, queued: false },
      }),
    ).toBeNull();
    // Finished build: not waiting, whatever the controller does now
    expect(
      scanWaitReason({
        build: { building: false },
        jenkins: { ...jenkins, queued: false, quietingDown: true },
      }),
    ).toBeNull();
  });

  it('reads only MINIAPP_ID from a queue item', () => {
    expect(
      queuedMiniAppId('\nMINIAPP_ID=91ab6ed1\nCALLBACK_TOKEN=secret'),
    ).toBe('91ab6ed1');
    expect(queuedMiniAppId('\nOTHER=1')).toBeUndefined();
    expect(queuedMiniAppId(undefined)).toBeUndefined();
  });
});

describe('Jenkins watchdog while Jenkins is not starting builds', () => {
  let app: any;
  let status: any;
  let queue: any;
  let helper: any;
  let notifications: any;

  beforeEach(() => {
    jest.useFakeTimers();
    app = {
      id: 'a1',
      name: 'QA Rollback DL',
      ownerId: 'owner-1',
      validationStatus: 'RUNNING',
      validationStages: {
        scheme_audit: { name: 'Scheme audit', status: 'PENDING' },
      },
    };
    const repo = {
      findOne: jest.fn(async () => app),
      save: jest.fn(async (v: any) => Object.assign(app, v)),
      update: jest.fn(async (_id: string, patch: any) =>
        Object.assign(app, patch),
      ),
    };
    queue = { reachable: true, quietingDown: true, queued: false };
    const jenkins = {
      getJobBuildStatus: jest.fn(async () => status),
      getQueueState: jest.fn(async () => queue),
    };
    notifications = {
      createNotification: jest.fn(async () => undefined),
      emitStageUpdate: jest.fn(),
    };
    const none = {} as any;
    helper = new (MiniappValidationHelper as any)(
      repo,
      none,
      none,
      notifications,
      none,
      none,
      none,
      none,
      none,
      none,
      jenkins,
      none,
    );
  });
  afterEach(() => jest.useRealTimers());

  const minutes = async (m: number) => {
    for (let i = 0; i < m * 20; i++) await jest.advanceTimersByTimeAsync(3000);
  };

  it('waits past 15 minutes, says why once, and scans normally after the restart', async () => {
    status = {
      available: true,
      building: true,
      miniAppId: 'a1',
      buildNumber: 17,
      consoleText: SHUTDOWN_CONSOLE,
    };
    helper.monitorJenkinsValidation('a1', 'DEEP_LINK', 16);
    await minutes(62);
    expect(app.validationStatus).toBe('RUNNING');
    expect(app.validationStages.scheme_audit.details).toContain(
      'preparing to shut down',
    );
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification.mock.calls[0][1]).toBe(
      'Security Scan Waiting for Jenkins',
    );

    // Jenkins restarted: the build runs and its callback passes the app
    queue = { reachable: true, quietingDown: false, queued: false };
    status = { ...status, consoleText: RESUMED_CONSOLE };
    await minutes(1);
    app.validationStatus = 'PASSED';
    await minutes(1);
    expect(app.validationStatus).toBe('PASSED');
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
  });

  it('still fails a scan that runs but never reports, after 15 minutes of running', async () => {
    queue = { reachable: true, quietingDown: false, queued: false };
    status = {
      available: true,
      building: true,
      miniAppId: 'a1',
      buildNumber: 17,
      consoleText: RESUMED_CONSOLE,
    };
    helper.monitorJenkinsValidation('a1', 'DEEP_LINK', 16);
    await minutes(16);
    expect(app.validationStatus).toBe('FAILED');
    expect(notifications.createNotification).toHaveBeenCalledWith(
      'owner-1',
      'Security scan did not complete',
      expect.stringContaining('no result reached the platform'),
      'SCAN_FAILED',
      'a1',
      expect.objectContaining({
        failureDiagnosis: expect.objectContaining({
          code: 'SCAN_INFRASTRUCTURE_TIMEOUT',
          technicalDetails: expect.stringContaining('timed out after 15 minutes'),
        }),
      }),
    );
  });

  it('gives up after 2 hours of Jenkins not starting the scan, with the reason', async () => {
    status = {
      available: true,
      building: false,
      result: 'SUCCESS',
      miniAppId: 'other',
      buildNumber: 16,
    };
    queue = {
      reachable: true,
      quietingDown: true,
      queued: true,
      why: 'Jenkins is about to shut down',
    };
    helper.monitorJenkinsValidation('a1', 'DEEP_LINK', 16);
    await minutes(119);
    expect(app.validationStatus).toBe('RUNNING');
    await minutes(2);
    expect(app.validationStatus).toBe('FAILED');
    expect(JSON.stringify(app.validationReport)).toContain(
      'did not start the scan within 2 hours',
    );
  });
});
