import { BadRequestException } from '@nestjs/common';
import { MiniappMutationHelper } from './miniapp-mutation.helper';
import { MiniApp } from '../entities/miniapp.entity';
import { MiniappLifecycleHelper } from './miniapp-lifecycle.helper';

// A live WebView app, as Nova Insurance FSA on prod
const nova = (over: Record<string, any> = {}): MiniApp =>
  ({
    id: 'app-nova',
    appId: 'com.fsa.nova_insurance_fsa',
    slug: 'nova-insurance-fsa',
    name: 'Nova Insurance FSA',
    tagline: 'Insurance for FSA staff',
    appStatus: 'LIVE',
    versionStage: 'ACTIVE',
    lifecycleStatus: 'ACTIVE',
    ownerId: 'owner-1',
    targetAudience: 'ORGANIZATION_ONLY',
    integrationMethod: 'WEBVIEW',
    integrationConfig: {
      productionUrl: 'https://mawebviewinsurance.vercel.app',
    },
    permissions: [],
    homeWidget: null,
    pendingRevision: null,
    versionHistory: [],
    versions: [],
    ...over,
  }) as unknown as MiniApp;

function setup() {
  const legalRepo = {
    findOne: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockResolvedValue([]),
    create: jest.fn((x: any) => ({ ...x })),
    save: jest.fn(async (x: any) => x),
  };
  const repo = {
    create: jest.fn((data: any) => ({ ...data })),
    save: jest.fn(async (entity: any) => entity),
    merge: jest.fn((target: any, ...sources: any[]) => {
      for (const s of sources)
        for (const [k, v] of Object.entries(s))
          if (v !== undefined) target[k] = v;
      return target;
    }),
    findOne: jest.fn().mockResolvedValue(null),
    manager: {
      getRepository: () => legalRepo,
      findOne: jest.fn().mockResolvedValue(null),
    },
  };
  const validationHelper = {
    validateMiniAppAsync: jest.fn().mockResolvedValue(undefined),
  };
  const storage = {
    uploadBase64: jest
      .fn()
      .mockResolvedValue('https://minio/miniapps/logo.png'),
  };
  const helper = new MiniappMutationHelper(
    repo as any,
    storage as any,
    { generateVerificationToken: () => 'token' } as any,
    { sendRegistrationSuccessEmail: jest.fn() } as any,
    { createNotification: jest.fn().mockResolvedValue(undefined) } as any,
    validationHelper as any,
    {} as any,
    {
      findOne: jest.fn().mockResolvedValue(null),
      manager: { findOne: jest.fn().mockResolvedValue(null) },
    } as any,
  );
  const log = jest.fn().mockResolvedValue(undefined);
  return { helper, repo, legalRepo, validationHelper, storage, log };
}

describe('Edit info (PATCH /mini-apps/:id/info)', () => {
  it('on a live app, stages listing info as a new DRAFT version: no scan', async () => {
    const { helper, validationHelper, log } = setup();
    const app = nova({ currentReleaseVersion: '1.2.0' });
    await helper.updateInfo(
      app,
      {
        name: 'Nova Insurance',
        shortDescription: 'Nova insurance services for FSA staff',
        termsUrl: 'https://nova.kh/terms',
      },
      'owner-1',
      log,
    );
    // Live listing unchanged until a Super Admin publishes the version
    expect(app.name).toBe('Nova Insurance FSA');
    expect(app.pendingRevision).toEqual(
      expect.objectContaining({
        name: 'Nova Insurance',
        tagline: 'Nova insurance services for FSA staff',
        termsUrl: 'https://nova.kh/terms',
        infoOnly: true,
        version: '1.2.1',
        revisionStatus: 'DRAFT',
        validationStatus: 'PASSED',
      }),
    );
    expect(validationHelper.validateMiniAppAsync).not.toHaveBeenCalled();
    expect(log.mock.calls[0][2]).toBe('UPDATE_REVISION');
    // Renaming keeps the App ID and slug
    expect(app.appId).toBe('com.fsa.nova_insurance_fsa');
    expect(app.slug).toBe('nova-insurance-fsa');
  });

  it('before release, applies listing info directly only in DRAFT; other stages are 409', async () => {
    {
      const { helper, validationHelper, log } = setup();
      const app = nova({
        appStatus: 'DRAFT',
        versionStage: 'DRAFT',
        lifecycleStatus: 'DRAFT',
      });
      const res: any = await helper.updateInfo(app, { name: 'Nova Insurance' }, 'owner-1', log);
      expect(app.name).toBe('Nova Insurance');
      expect(app.pendingRevision).toBeNull();
      expect(res.isFastTrack).toBe(true);
      expect(validationHelper.validateMiniAppAsync).not.toHaveBeenCalled();
      expect(log.mock.calls[0][5]).toBe('UPDATE_MINI_APP_METADATA');
    }
    for (const stage of ['PENDING_REVIEW', 'CHANGES_REQUESTED', 'TESTING', 'READY_TO_PUBLISH']) {
      const { helper } = setup();
      const app = nova({
        appStatus: 'DRAFT',
        versionStage: stage,
        lifecycleStatus: 'DRAFT',
      });
      await expect(
        helper.updateInfo(app, { name: 'Nova Insurance' }, 'owner-1'),
      ).rejects.toThrow(
        stage === 'CHANGES_REQUESTED'
          ? /Revert it to draft before editing/
          : /Only a DRAFT version can be edited/,
      );
    }
  });

  it('contact details save directly on an unreleased app at any stage', async () => {
    for (const stage of ['PENDING_REVIEW', 'TESTING', 'READY_TO_PUBLISH']) {
      const { helper } = setup();
      const app = nova({
        appStatus: 'DRAFT',
        versionStage: stage,
        lifecycleStatus: 'DRAFT',
      });
      await helper.updateInfo(app, {
        supportEmail: 'help@nova.kh',
        teamTelegramChatId: '-100200',
      });
      expect(app.supportEmail).toBe('help@nova.kh');
      expect(app.alertTelegramChatId).toBe('-100200');
      expect(app.pendingRevision).toBeNull();
    }
  });

  it('a second listing edit updates the version in review, not a new one', async () => {
    const { helper } = setup();
    const app = nova({ currentReleaseVersion: '1.2.0' });
    await helper.updateInfo(app, { name: 'Nova Insurance' });
    await helper.updateInfo(app, { supportEmail: 'help@nova.kh' });
    expect(app.pendingRevision).toEqual(
      expect.objectContaining({ name: 'Nova Insurance', supportEmail: 'help@nova.kh', version: '1.2.1' }),
    );
  });

  it('saving the same values creates no version; the alerts chat applies at once', async () => {
    const { helper } = setup();
    const app = nova();
    await helper.updateInfo(app, { name: 'Nova Insurance FSA', teamTelegramChatId: '-100200' });
    expect(app.pendingRevision).toBeNull();
    expect(app.alertTelegramChatId).toBe('-100200');
  });

  it('refuses any field that is not listing info, and changes nothing', async () => {
    const { helper } = setup();
    const app = nova();
    for (const body of [
      { name: 'X', targetAudience: 'PUBLIC' },
      { integrationConfig: { productionUrl: 'https://evil.example' } },
      { permissions: [{ type: 'CAMERA' }] },
      { appId: 'com.fsa.other' },
      { slug: 'other' },
    ]) {
      await expect(helper.updateInfo(app, body)).rejects.toThrow(
        /Update environment/,
      );
    }
    expect(app.name).toBe('Nova Insurance FSA');
    expect(app.targetAudience).toBe('ORGANIZATION_ONLY');
  });

  it('refuses an archived app and an empty name; a suspended app gets a new version', async () => {
    const { helper } = setup();
    await expect(
      helper.updateInfo(nova({ appStatus: 'ARCHIVED', lifecycleStatus: 'ARCHIVED' }), { name: 'X' }),
    ).rejects.toThrow(/archived/);
    await expect(helper.updateInfo(nova(), { name: '  ' })).rejects.toThrow(
      BadRequestException,
    );
    const suspended = nova({ appStatus: 'SUSPENDED' });
    await helper.updateInfo(suspended, { name: 'Nova Insurance' });
    expect(suspended.name).toBe('Nova Insurance FSA');
    expect(suspended.pendingRevision?.name).toBe('Nova Insurance');
    expect(suspended.pendingRevision?.revisionStatus).toBe('DRAFT');
  });

  it('stores a logo sent as image data and keeps its URL', async () => {
    const { helper, storage } = setup();
    const app = nova();
    await helper.updateInfo(app, { logo: 'data:image/png;base64,AAAA' });
    expect(storage.uploadBase64).toHaveBeenCalledWith(
      'data:image/png;base64,AAAA',
      'miniapps/com.fsa.nova_insurance_fsa/logos/logo.png',
    );
    expect(app.pendingRevision?.logo).toBe('https://minio/miniapps/logo.png');
  });
});

describe('Edit configuration by stage (PATCH /mini-apps/:id)', () => {
  const draft = () =>
    nova({
      appStatus: 'DRAFT',
      versionStage: 'DRAFT',
      lifecycleStatus: 'DRAFT',
      availabilityStatus: 'TESTING',
    });
  const newUrl = { integrationMethod: 'WEBVIEW', integrationConfig: { productionUrl: 'https://nova-v2.vercel.app' } };

  it('draft: an edit keeps it DRAFT and does not scan (the scan starts on submit)', async () => {
    const { helper, validationHelper } = setup();
    const app = draft();
    await helper.update(app, { ...newUrl });
    expect(app.lifecycleStatus).toBe('DRAFT');
    expect(validationHelper.validateMiniAppAsync).not.toHaveBeenCalled();
  });

  it('in review, changes requested, testing or ready to publish: edit is 409 and does not scan', async () => {
    for (const stage of ['PENDING_REVIEW', 'CHANGES_REQUESTED', 'TESTING', 'READY_TO_PUBLISH']) {
      const { helper, validationHelper } = setup();
      const app = nova({
        appStatus: 'DRAFT',
        versionStage: stage,
        lifecycleStatus: stage,
        availabilityStatus: 'TESTING',
      });
      await expect(helper.update(app, { ...newUrl })).rejects.toThrow(
        stage === 'CHANGES_REQUESTED'
          ? /Revert it to draft before editing/
          : /Only a DRAFT version can be edited/,
      );
      expect(validationHelper.validateMiniAppAsync).not.toHaveBeenCalled();
    }
  });

  it('a live app with a revision in review refuses edits until it is reverted to draft', async () => {
    for (const revisionStatus of ['PENDING_REVIEW', 'CHANGES_REQUESTED']) {
      const { helper } = setup();
      const app = nova({ pendingRevision: { revisionStatus } });
      await expect(helper.update(app, { ...newUrl })).rejects.toThrow(
        revisionStatus === 'CHANGES_REQUESTED'
          ? /Revert it to draft before editing/
          : /Only a DRAFT version can be edited/,
      );
      await expect(helper.updateInfo(app, { name: 'Nova' })).rejects.toThrow(
        /DRAFT version can be edited|Revert it to draft before editing/,
      );
    }
  });

  it('waits while a test build runs; listing info still saves', async () => {
    const { helper } = setup();
    const building = nova({
      buildStatus: 'BUILDING',
    });
    await expect(helper.update(building, { ...newUrl })).rejects.toThrow(/test build is running/);
    await helper.updateInfo(building, { name: 'Nova Insurance' });
    expect(building.name).toBe('Nova Insurance FSA');
    expect(building.pendingRevision?.name).toBe('Nova Insurance');
    expect(building.pendingRevision?.revisionStatus).toBe('DRAFT');
  });

  it('live: a setup change on top of a listing draft makes it a scanned version on submit', async () => {
    const { helper, validationHelper } = setup();
    const app = nova({ currentReleaseVersion: '1.2.0' });
    await helper.updateInfo(app, { name: 'Nova Insurance' });
    expect(app.pendingRevision?.infoOnly).toBe(true);
    expect(app.pendingRevision?.revisionStatus).toBe('DRAFT');
    await helper.update(app, { ...newUrl });
    expect(app.pendingRevision).toEqual(
      expect.objectContaining({ name: 'Nova Insurance', infoOnly: false, revisionStatus: 'DRAFT', validationStatus: null }),
    );
    expect(validationHelper.validateMiniAppAsync).not.toHaveBeenCalled();
  });
});

describe('App ID and slug are fixed after registration', () => {
  it('a released app refuses a new App ID or slug (PATCH /mini-apps/:id)', async () => {
    const { helper } = setup();
    await expect(
      helper.update(nova(), { appId: 'com.fsa.nova_care' }),
    ).rejects.toThrow(/App ID can't be changed/);
    await expect(helper.update(nova(), { slug: 'nova-care' })).rejects.toThrow(
      /URL slug can't be changed/,
    );
  });

  it('sending the same App ID back, as the edit form does, is fine', async () => {
    const { helper } = setup();
    const app = nova();
    await helper.update(app, {
      name: 'Nova Care',
      appId: 'com.fsa.nova_insurance_fsa',
      integrationMethod: 'WEBVIEW',
    });
    // Live: the rename waits in the new version
    expect(app.pendingRevision?.name).toBe('Nova Care');
    expect(app.appId).toBe('com.fsa.nova_insurance_fsa');
  });

  it('a draft that was never released may still adjust them (register wizard)', async () => {
    const { helper } = setup();
    const draft = nova({
      appStatus: 'DRAFT',
      versionStage: 'DRAFT',
      lifecycleStatus: 'DRAFT',
      availabilityStatus: 'TESTING',
    });
    await helper.update(draft, {
      name: 'Nova Care',
      appId: 'com.fsa.nova_care',
      slug: 'nova-care',
    });
    expect(draft.appId).toBe('com.fsa.nova_care');
    expect(draft.slug).toBe('nova-care');
  });

  it('changing the audience of a live app starts a new version instead of applying it', async () => {
    const { helper, validationHelper } = setup();
    const app = nova();
    await helper.update(app, {
      name: 'Nova Insurance FSA',
      integrationMethod: 'WEBVIEW',
      targetAudience: 'PUBLIC',
    });
    expect(app.targetAudience).toBe('ORGANIZATION_ONLY');
    expect(app.pendingRevision).toEqual(
      expect.objectContaining({ revisionStatus: 'DRAFT', validationStatus: null }),
    );
    expect(validationHelper.validateMiniAppAsync).not.toHaveBeenCalled();
  });
});

describe('audience changes with the version', () => {
  it('publishing the revision applies the audience it carries', async () => {
    const repo = { save: jest.fn(async (e: any) => e) };
    const helper = new MiniappLifecycleHelper(
      repo as any,
      { createNotification: jest.fn().mockResolvedValue({}) } as any,
      { sendMiniAppApprovedEmail: jest.fn().mockResolvedValue({}) } as any,
      {} as any,
      {
        getAndRegisterNextVersion: jest.fn().mockResolvedValue('v1.5.4'),
      } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const app = nova({
      appStatus: 'LIVE',
      currentReleaseVersion: '1.0.0',
      pendingRevision: {
        name: 'Nova Insurance FSA',
        integrationMethod: 'WEBVIEW',
        integrationConfig: {
          productionUrl: 'https://mawebviewinsurance.vercel.app',
        },
        permissions: [],
        targetAudience: 'PUBLIC',
        revisionStatus: 'READY_TO_PUBLISH',
        validationStatus: 'PASSED',
      },
    });
    const result = await helper.publishRevision(
      app,
      'super-admin',
      jest.fn().mockResolvedValue(undefined),
    );
    expect(result.targetAudience).toBe('PUBLIC');
    expect(result.pendingRevision).toBeNull();
  });
});
