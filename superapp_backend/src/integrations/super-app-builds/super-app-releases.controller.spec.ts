import { BadGatewayException } from '@nestjs/common';
import { SuperAppReleasesController } from './super-app-releases.controller';

describe('SuperAppReleasesController', () => {
  const setup = () => {
    const superApp = {
      getBuildDeletionTarget: jest.fn().mockResolvedValue({
        version: 'v2.1.0',
        isOfficial: false,
        repoName: 'apk-test-builds',
      }),
      deleteBuildVersionRecord: jest.fn().mockResolvedValue(undefined),
    };
    const nexus = {
      deleteSuperAppBuildArtifacts: jest
        .fn()
        .mockResolvedValue({ removedCount: 2, failed: [] }),
    };
    const audit = { log: jest.fn().mockResolvedValue({}) };
    const controller = new SuperAppReleasesController(
      superApp as any,
      nexus as any,
      audit as any,
    );
    return { controller, superApp, nexus, audit };
  };
  const req = { user: { sub: 'sa', email: 'sa@ftc' } };

  it('deletes artifacts and the version record, then writes an audit log', async () => {
    const { controller, superApp, nexus, audit } = setup();
    const res = await controller.deleteBuild('v2.1.0', req);
    expect(nexus.deleteSuperAppBuildArtifacts).toHaveBeenCalledWith(
      'apk-test-builds',
      'v2.1.0',
    );
    expect(superApp.deleteBuildVersionRecord).toHaveBeenCalledWith('v2.1.0');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'sa',
        action: 'SUPER_APP_BUILD_DELETED',
        resourceId: 'v2.1.0',
      }),
    );
    expect(res).toMatchObject({
      success: true,
      version: 'v2.1.0',
      removedArtifacts: 2,
    });
  });

  it('keeps the version record when artifact deletion fails', async () => {
    const { controller, superApp, nexus } = setup();
    nexus.deleteSuperAppBuildArtifacts.mockResolvedValue({
      removedCount: 1,
      failed: ['superapp/v2.1.0/app.apk: HTTP 500'],
    });
    await expect(controller.deleteBuild('v2.1.0', req)).rejects.toThrow(
      BadGatewayException,
    );
    expect(superApp.deleteBuildVersionRecord).not.toHaveBeenCalled();
  });
});
