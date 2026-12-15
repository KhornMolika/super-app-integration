import { BadRequestException } from '@nestjs/common';
import {
  AppStatus,
  MiniApp,
  MiniAppAvailabilityStatus,
  MiniAppLifecycleStatus,
} from './entities/miniapp.entity';
import { MiniappLifecycleHelper } from './helpers/miniapp-lifecycle.helper';

describe('MiniappLifecycleHelper — Rollback & Recovery E2E', () => {
  const noopLog = jest.fn().mockResolvedValue(undefined);

  function makeHelper(overrides: { versions?: any; runs?: any } = {}) {
    const miniappRepository: any = {
      save: jest.fn(async (app) => app),
      query: jest.fn().mockResolvedValue([]),
    };
    const pubspecService: any = {
      injectMiniApp: jest.fn().mockResolvedValue(undefined),
      regenerateRegistry: jest.fn().mockResolvedValue(undefined),
      validateDependencies: jest.fn().mockResolvedValue({ valid: true }),
      triggerSandboxRebuild: jest.fn().mockResolvedValue(undefined),
    };
    const helper = new MiniappLifecycleHelper(
      miniappRepository,
      {} as any, // notificationsService
      {} as any, // mailService
      {} as any, // jenkinsService
      {} as any, // superAppService
      {} as any, // localSecurityScannerService
      {} as any, // pipelinePacerService
      {} as any, // gitService
      pubspecService,
      undefined, // storageService
      undefined, // nexusService
      undefined, // apkBuildManager
      undefined, // capabilitiesService
      undefined, // artifactPublisher
      overrides.runs,
      overrides.versions,
    );
    return { helper, miniappRepository, pubspecService };
  }

  function makeLiveApp(version = '1.1.0'): MiniApp {
    return {
      id: 'app-uuid-1',
      appId: 'ma_test_rollback',
      name: 'Rollback Test App',
      appStatus: AppStatus.LIVE,
      lifecycleStatus: MiniAppLifecycleStatus.APPROVED,
      availabilityStatus: MiniAppAvailabilityStatus.PRODUCTION,
      currentReleaseVersion: version,
      integrationMethod: 'WEBVIEW',
      integrationConfig: { url: 'https://v110.example.com' },
      capabilities: [{ type: 'camera', purpose: 'v1.1.0 camera' }],
      versionHistory: [
        {
          version: '1.0.0',
          status: 'PREVIOUS',
          type: 'PRODUCTION',
          integrationConfig: { url: 'https://v100.example.com' },
          permissions: [{ type: 'get_location', purpose: 'v1.0.0 location' }],
        },
        {
          version: '1.1.0',
          status: 'ACTIVE',
          type: 'PRODUCTION',
          integrationConfig: { url: 'https://v110.example.com' },
          permissions: [{ type: 'camera', purpose: 'v1.1.0 camera' }],
        },
      ],
    } as any;
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rolls back a LIVE app from 1.1.0 to 1.0.0, restoring integrationConfig, capabilities, and versionHistory', async () => {
    const versions = {
      findRollbackTarget: jest.fn().mockResolvedValue({
        row: {
          id: 'ver-100',
          version: '1.0.0',
          integrationMethod: 'WEBVIEW',
          integrationConfig: { url: 'https://v100.example.com' },
        },
        capabilities: [{ type: 'get_location', purpose: 'v1.0.0 location' }],
      }),
      rollbackTo: jest.fn().mockResolvedValue(undefined),
    };
    const runs = { passedScanAtForVersion: jest.fn().mockResolvedValue(new Date('2026-01-01T00:00:00.000Z')) };
    const { helper, miniappRepository } = makeHelper({ versions, runs });
    const app = makeLiveApp('1.1.0');

    const result: any = await helper.rollbackToVersion(
      app,
      '1.0.0',
      'admin-1',
      noopLog,
      'Regression in 1.1.0',
    );

    expect(result.currentReleaseVersion).toBe('1.0.0');
    expect(result.integrationConfig.url).toBe('https://v100.example.com');
    expect(result.capabilities).toEqual([
      { type: 'get_location', purpose: 'v1.0.0 location' },
    ]);
    expect(versions.findRollbackTarget).toHaveBeenCalledWith('app-uuid-1', '1.0.0');
    expect(versions.rollbackTo).toHaveBeenCalledWith('app-uuid-1', 'ver-100');
    expect(miniappRepository.save).toHaveBeenCalled();
    expect(noopLog).toHaveBeenCalledWith(
      'app-uuid-1',
      'admin-1',
      'STATUS_CHANGE',
      expect.stringContaining('Rolled back'),
      'Regression in 1.1.0',
      'ROLLBACK_VERSION',
      expect.anything(),
      expect.anything(),
    );
    const v100 = (result.versionHistory as any[]).find((h) => h.version === '1.0.0');
    const v110 = (result.versionHistory as any[]).find((h) => h.version === '1.1.0');
    expect(v100.status).toBe('ACTIVE');
    // The displaced ACTIVE version becomes DEPRECATED, never PREVIOUS
    expect(v110.status).toBe('DEPRECATED');
    expect(result.rollbackApplied).toBe(true);
    expect(result.appStatus).toBe('LIVE');
  });

  it('refuses rollback when app is ARCHIVED or not LIVE; a SUSPENDED app stays SUSPENDED', async () => {
    const { helper } = makeHelper();
    const archived = makeLiveApp('1.1.0');
    archived.appStatus = AppStatus.ARCHIVED;
    await expect(
      helper.rollbackToVersion(archived, '1.0.0', 'admin-1', noopLog),
    ).rejects.toThrow(BadRequestException);

    const draft = makeLiveApp('1.1.0');
    draft.appStatus = AppStatus.DRAFT;
    await expect(
      helper.rollbackToVersion(draft, '1.0.0', 'admin-1', noopLog),
    ).rejects.toThrow(BadRequestException);

    const versions = {
      findRollbackTarget: jest.fn().mockResolvedValue({
        row: {
          id: 'ver-100',
          version: '1.0.0',
          integrationMethod: 'WEBVIEW',
          integrationConfig: { url: 'https://v100.example.com' },
        },
        capabilities: [],
      }),
      rollbackTo: jest.fn().mockResolvedValue(undefined),
    };
    // Target already passed AFTER the suspension: rollback resumes immediately
    const runs = { passedScanAtForVersion: jest.fn().mockResolvedValue(new Date('2026-03-01T00:00:00.000Z')) };
    const ctx = makeHelper({ versions, runs });
    const suspended = makeLiveApp('1.1.0');
    suspended.appStatus = AppStatus.SUSPENDED;
    suspended.suspension = { reason: 'x', suspendedAt: '2026-02-01T00:00:00.000Z' };
    const res: any = await ctx.helper.rollbackToVersion(suspended, '1.0.0', 'admin-1', noopLog);
    expect(res.appStatus).toBe(AppStatus.LIVE);
    expect(res.suspension).toBeNull();
    expect(res.rescanStarted).toBe(false);
  });

  it('rolls back a SUSPENDED app and arms a rescan+resume when the target scan predates the suspension', async () => {
    const versions = {
      findRollbackTarget: jest.fn().mockResolvedValue({
        row: {
          id: 'ver-100',
          version: '1.0.0',
          integrationMethod: 'WEBVIEW',
          integrationConfig: { url: 'https://v100.example.com' },
        },
        capabilities: [],
      }),
      rollbackTo: jest.fn().mockResolvedValue(undefined),
    };
    const runs = { passedScanAtForVersion: jest.fn().mockResolvedValue(new Date('2026-01-01T00:00:00.000Z')) };
    const ctx = makeHelper({ versions, runs });
    const suspended = makeLiveApp('1.1.0');
    suspended.appStatus = AppStatus.SUSPENDED;
    suspended.suspension = { reason: 'x', suspendedAt: '2026-02-01T00:00:00.000Z' };
    (ctx.helper as any).rescan = jest.fn().mockResolvedValue({ success: true });
    const res: any = await ctx.helper.rollbackToVersion(suspended, '1.0.0', 'admin-1', noopLog);
    expect(res.appStatus).toBe(AppStatus.SUSPENDED);
    expect(res.rescanStarted).toBe(true);
    expect(res.resumePending).toBe(true);
    expect(res.rollbackApplied).toBe(true);
    expect((ctx.helper as any).rescan).toHaveBeenCalled();
    expect(versions.rollbackTo).toHaveBeenCalledWith('app-uuid-1', 'ver-100');
  });

  it('refuses rollback when targetVersion is missing or not in release history', async () => {
    const versions = { findRollbackTarget: jest.fn().mockResolvedValue(null) };
    const runs = { passedScanAtForVersion: jest.fn().mockResolvedValue(new Date()) };
    const { helper } = makeHelper({ versions, runs });
    const app = makeLiveApp('1.1.0');

    await expect(
      helper.rollbackToVersion(app, '', 'admin-1', noopLog),
    ).rejects.toThrow(BadRequestException);

    await expect(
      helper.rollbackToVersion(app, '9.9.9', 'admin-1', noopLog),
    ).rejects.toThrow(BadRequestException);
  });
});
