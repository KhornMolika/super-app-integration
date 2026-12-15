import { MiniappLifecycleHelper } from './miniapp-lifecycle.helper';
import { MiniApp } from '../entities/miniapp.entity';

describe('MiniappLifecycleHelper - Revision & Approval Lifecycle', () => {
  let helper: MiniappLifecycleHelper;
  let mockMiniappRepo: any;
  let mockNotificationsService: any;
  let mockMailService: any;
  let mockJenkinsService: any;
  let mockSuperAppService: any;
  let mockLocalSecurityScannerService: any;
  let mockLogActivityFn: jest.Mock;

  beforeEach(() => {
    mockMiniappRepo = {
      save: jest.fn().mockImplementation((entity) => Promise.resolve(entity)),
    };
    mockNotificationsService = {
      createNotification: jest.fn().mockResolvedValue({}),
    };
    mockMailService = {
      sendMiniAppApprovedEmail: jest.fn().mockResolvedValue({}),
      sendMiniAppRejectedEmail: jest.fn().mockResolvedValue({}),
      sendRevisionRejectedEmail: jest.fn().mockResolvedValue({}),
      sendChangesRequestedEmail: jest.fn().mockResolvedValue({}),
    };
    mockJenkinsService = {
      triggerMiniAppValidation: jest.fn().mockResolvedValue({ success: true }),
      triggerSuperAppBuild: jest.fn().mockResolvedValue({ success: true }),
      triggerSuperAppSandboxBuild: jest
        .fn()
        .mockResolvedValue({ success: true }),
    };
    mockSuperAppService = {
      getAndRegisterNextVersion: jest.fn().mockResolvedValue('v1.1.1'),
      findLatestCapability: jest.fn().mockResolvedValue({ capabilities: [] }),
    };
    mockLocalSecurityScannerService = {};
    const mockPipelinePacerService = {
      paceBuildTrigger: jest.fn().mockResolvedValue(undefined),
    };
    const mockGitService = {
      getDeployPrivateKey: jest.fn().mockReturnValue(''),
    };
    const mockPubspecService = {
      injectMiniApp: jest
        .fn()
        .mockResolvedValue({ success: true, packageName: 'test' }),
      validateDependencies: jest.fn().mockResolvedValue({ success: true }),
      triggerSandboxRebuild: jest.fn().mockResolvedValue({ success: true }),
    };
    mockLogActivityFn = jest.fn().mockResolvedValue(undefined);

    helper = new MiniappLifecycleHelper(
      mockMiniappRepo,
      mockNotificationsService,
      mockMailService,
      mockJenkinsService,
      mockSuperAppService,
      mockLocalSecurityScannerService,
      mockPipelinePacerService as any,
      mockGitService as any,
      mockPubspecService as any,
    );
  });

  describe('1. Initial Submission & Approval', () => {
    it('should submit DRAFT app for review and set status to SUBMITTED', async () => {
      const app: MiniApp = {
        id: 'app-1',
        appId: 'com.test.app',
        name: 'Test App',
        appStatus: 'DRAFT',
        versionStage: 'DRAFT',
        status: 'DRAFT',
        integrationMethod: 'WEBVIEW',
        securityChecks: [],
      } as any;

      const result = await helper.submitForReview(
        app,
        'user-1',
        mockLogActivityFn,
      );

      expect(result.lifecycleStatus).toBe('PENDING_REVIEW');
      expect(result.validationStatus).toBe('RUNNING');
      expect(mockMiniappRepo.save).toHaveBeenCalled();
    });

    it('should approve a PENDING_REVIEW non-compiled app and set status to READY_TO_PUBLISH without leaving pending revision', async () => {
      const app: MiniApp = {
        id: 'app-1',
        appId: 'com.test.app',
        name: 'Test App',
        appStatus: 'DRAFT',
        versionStage: 'PENDING_REVIEW',
        validationStatus: 'PASSED',
        status: 'PENDING_REVIEW',
        ownerId: 'user-1',
        ownerEmail: 'owner@test.com',
      } as any;

      const result = await helper.approve(app, 'admin-1', mockLogActivityFn);

      expect(result.lifecycleStatus).toBe('READY_TO_PUBLISH');
      expect(result.pendingRevision).toBeFalsy();
      expect(mockNotificationsService.createNotification).toHaveBeenCalledWith(
        'user-1',
        'MiniApp Approved',
        expect.any(String),
        'MINIAPP_APPROVED',
        'app-1',
      );
      expect(mockMailService.sendMiniAppApprovedEmail).toHaveBeenCalled();
    });
  });

  describe('2. Active App Revision: Approval & Publish', () => {
    it('approving a live revision moves it to READY_TO_PUBLISH and never publishes it', async () => {
      const app: MiniApp = {
        id: 'app-active-1',
        appId: 'com.test.ss',
        name: 'SS Banking (Original)',
        appStatus: 'LIVE',
        versionStage: 'ACTIVE',
        lifecycleStatus: 'ACTIVE',
        status: 'ACTIVE',
        integrationMethod: 'WEBVIEW',
        currentReleaseVersion: '1.0.0',
        version: '1.0.0',
        permissions: ['camera'],
        ownerId: 'user-1',
        versionHistory: [
          {
            version: '1.0.0',
            type: 'PRODUCTION',
            status: 'ACTIVE',
            releasedAt: new Date().toISOString(),
          },
        ],
        pendingRevision: {
          name: 'SS Banking (Updated)',
          integrationMethod: 'WEBVIEW',
          permissions: ['camera', 'biometrics'],
          changelog: 'Added biometric authentication capability',
          revisionStatus: 'PENDING_REVIEW',
          validationStatus: 'PASSED',
        },
      } as any;

      const result = await helper.approve(app, 'admin-1', mockLogActivityFn);

      // Live app and version are untouched: approve only finishes review
      expect(result.name).toBe('SS Banking (Original)');
      expect(result.currentReleaseVersion).toBe('1.0.0');
      expect((result as any).versionHistory?.length).toBe(1);
      // The revision moves to READY_TO_PUBLISH for a Super Admin to publish
      expect(result.pendingRevision?.revisionStatus).toBe('READY_TO_PUBLISH');
      expect(mockNotificationsService.createNotification).toHaveBeenCalledWith(
        'user-1',
        'MiniApp Approved',
        expect.any(String),
        'MINIAPP_APPROVED',
        'app-active-1',
      );
    });
  });

  describe('3. Active App Revision: Delete revision', () => {
    it('deletes a DRAFT revision while keeping the live app ACTIVE and its permissions', async () => {
      const app: MiniApp = {
        id: 'app-active-2',
        appId: 'com.test.ss',
        name: 'SS Banking Live',
        appStatus: 'LIVE',
        lifecycleStatus: 'ACTIVE',
        status: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        capabilities: ['camera'],
        permissions: ['camera'],
        ownerId: 'user-1',
        ownerEmail: 'owner@test.com',
        pendingRevision: {
          name: 'SS Banking Update',
          permissions: ['camera', 'contacts_access_all'],
          revisionStatus: 'DRAFT',
          validationStatus: 'PASSED',
        },
      } as any;

      const result = await helper.deleteRevision(
        app,
        'admin-1',
        mockLogActivityFn,
        'No longer needed',
      );

      // Status MUST stay ACTIVE
      expect(result.lifecycleStatus).toBe('ACTIVE');
      // Pending revision is deleted
      expect(result.pendingRevision).toBeNull();
      // Live permissions must NOT be modified
      expect(result.capabilities).toEqual(['camera']);
      expect(mockNotificationsService.createNotification).toHaveBeenCalledWith(
        'user-1',
        'Revision Deleted',
        expect.stringContaining('No longer needed'),
        'REVISION_DELETED',
        'app-active-2',
      );
      expect(mockLogActivityFn).toHaveBeenCalledWith(
        'app-active-2',
        'admin-1',
        'STATUS_CHANGE',
        expect.stringContaining('Revision Deleted'),
        'No longer needed',
        'DELETE_REVISION',
        expect.objectContaining({ revisionStatus: 'DRAFT' }),
        null,
      );
    });

    it('refuses to delete a revision that is not DRAFT', async () => {
      for (const revisionStatus of ['PENDING_REVIEW', 'CHANGES_REQUESTED', 'TESTING', 'READY_TO_PUBLISH']) {
        const app: MiniApp = {
          id: 'app-active-3',
          appId: 'com.test.ss',
          name: 'SS Banking Live',
          appStatus: 'LIVE',
          lifecycleStatus: 'ACTIVE',
          ownerId: 'user-1',
          pendingRevision: { revisionStatus, validationStatus: 'PASSED' },
        } as any;
        await expect(
          helper.deleteRevision(app, 'admin-1', mockLogActivityFn),
        ).rejects.toThrow(/Only a revision in DRAFT can be deleted/);
        expect(app.pendingRevision).toBeDefined();
      }
    });
  });

  describe('4. Active App Revision: Request Changes', () => {
    it('should set staged revision to DRAFT with reason, while keeping live app ACTIVE', async () => {
      const app: MiniApp = {
        id: 'app-active-3',
        appId: 'com.test.ss',
        name: 'SS Banking Live',
        lifecycleStatus: 'ACTIVE',
        status: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        ownerId: 'user-1',
        ownerEmail: 'owner@test.com',
        pendingRevision: {
          name: 'SS Banking Proposed Revision',
          permissions: ['camera', 'storage'],
          revisionStatus: 'IN_REVIEW',
          validationStatus: 'PASSED',
        },
      } as any;

      const result = await helper.requestChanges(
        app,
        'Please clarify storage permission use-case',
        'admin-1',
        mockLogActivityFn,
      );

      // Status MUST stay ACTIVE
      expect(result.lifecycleStatus).toBe('ACTIVE');
      // Staged revision remains, marked CHANGES_REQUESTED (view-only until reverted)
      expect(result.pendingRevision).toBeDefined();
      expect(result.pendingRevision!.revisionStatus).toBe('CHANGES_REQUESTED');
      expect(result.pendingRevision!.changesRequestedReason).toBe(
        'Please clarify storage permission use-case',
      );
      expect(mockNotificationsService.createNotification).toHaveBeenCalledWith(
        'user-1',
        'Changes Requested on Staged Revision',
        expect.stringContaining('Please clarify storage permission use-case'),
        'CHANGES_REQUESTED',
        'app-active-3',
      );
    });
  });

  describe('5. Dynamic Apps Testing Pipeline (startTesting)', () => {
    it('should bypass Jenkins compilation for WEBVIEW mini-app and transition directly to TESTING', async () => {
      const app: MiniApp = {
        id: 'app-webview-1',
        appId: 'com.test.webview',
        name: 'Web MiniApp',
        lifecycleStatus: 'APPROVED',
        status: 'APPROVED',
        integrationMethod: 'WEBVIEW',
        validationStatus: 'PASSED',
        ownerId: 'user-1',
      } as any;

      const result = await helper.startTesting(app, 'admin-1', mockLogActivityFn);

      expect(result.lifecycleStatus).toBe('TESTING');
      expect(result.availabilityStatus).toBe('TESTING');
      expect(result.buildStatus).toBe('COMPLETED');
      expect(result.activeTestVersion).toBe('v1.1.1');
      expect(mockJenkinsService.triggerSuperAppBuild).not.toHaveBeenCalled();
      expect(mockNotificationsService.createNotification).toHaveBeenCalledWith(
        'user-1',
        'MiniApp Ready for Testing',
        expect.stringContaining('Native compilation bypassed'),
        'BUILD_PASSED',
        'app-webview-1',
        expect.objectContaining({ releaseVersion: 'v1.1.1' }),
      );
      expect(mockLogActivityFn).toHaveBeenCalledWith(
        'app-webview-1',
        'admin-1',
        'STATUS_CHANGE',
        'MiniApp Ready for Testing (Dynamic Bypass)',
        expect.stringContaining('bypassed Jenkins compilation'),
        'START_TESTING',
        null,
        expect.anything(),
      );
    });

    it('should bypass Jenkins compilation for DEEP_LINK staged revision and set revisionStatus to TESTING', async () => {
      const app: MiniApp = {
        id: 'app-deeplink-1',
        appId: 'com.test.deeplink',
        name: 'DeepLink Live App',
        lifecycleStatus: 'ACTIVE',
        status: 'ACTIVE',
        integrationMethod: 'DEEP_LINK',
        currentReleaseVersion: '1.0.0',
        ownerId: 'user-1',
        pendingRevision: {
          name: 'DeepLink Updated',
          revisionStatus: 'IN_REVIEW',
          validationStatus: 'PASSED',
          integrationMethod: 'DEEP_LINK',
        },
      } as any;

      const result = await helper.startTesting(app, 'admin-1', mockLogActivityFn);

      expect(result.lifecycleStatus).toBe('ACTIVE');
      expect(result.pendingRevision?.revisionStatus).toBe('TESTING');
      expect(result.pendingRevision?.testVersion).toBe('v1.1.1');
      expect(mockJenkinsService.triggerSuperAppBuild).not.toHaveBeenCalled();
      expect(mockNotificationsService.createNotification).toHaveBeenCalledWith(
        'user-1',
        'Staged Revision Ready for Testing',
        expect.stringContaining('Native compilation bypassed'),
        'BUILD_PASSED',
        'app-deeplink-1',
        expect.objectContaining({ releaseVersion: 'v1.1.1' }),
      );
    });

    it('uses the newest built Super App version instead of registering a new one (no APK would exist)', async () => {
      const superApp = (helper as any).superAppService;
      superApp.getLatestPublishedVersion = jest.fn().mockResolvedValue('v1.5.0');
      superApp.getAndRegisterNextVersion.mockClear();
      const app: MiniApp = {
        id: 'app-webview-2',
        appId: 'com.test.webview2',
        name: 'Web MiniApp 2',
        lifecycleStatus: 'IN_REVIEW',
        status: 'IN_REVIEW',
        integrationMethod: 'WEBVIEW',
        validationStatus: 'PASSED',
        ownerId: 'user-1',
      } as any;

      const result = await helper.startTesting(app, 'admin-1', mockLogActivityFn);

      expect(result.activeTestVersion).toBe('v1.5.0');
      expect(superApp.getAndRegisterNextVersion).not.toHaveBeenCalled();
    });
  });
});
