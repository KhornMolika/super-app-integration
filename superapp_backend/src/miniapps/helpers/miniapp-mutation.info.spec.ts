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
    status: 'ACTIVE',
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
  it('applies listing info to a live app directly: no new version, no scan', async () => {
    const { helper, validationHelper, legalRepo, log } = setup();
    const app = nova();
    const res: any = await helper.updateInfo(
      app,
      {
        name: 'Nova Insurance',
        shortDescription: 'Nova insurance services for FSA staff',
        termsUrl: 'https://nova.kh/terms',
      },
      'owner-1',
      log,
    );
    expect(app.name).toBe('Nova Insurance');
    expect(app.tagline).toBe('Nova insurance services for FSA staff');
    expect(legalRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ termsUrl: 'https://nova.kh/terms' }),
    );
    expect(app.pendingRevision).toBeNull();
    expect(validationHelper.validateMiniAppAsync).not.toHaveBeenCalled();
    expect(res.isFastTrack).toBe(true);
    expect(log.mock.calls[0].slice(0, 3)).toEqual([
      'app-nova',
      'owner-1',
      'UPDATE',
    ]);
    expect(log.mock.calls[0][5]).toBe('UPDATE_MINI_APP_METADATA');
    // Renaming keeps the App ID and slug
    expect(app.appId).toBe('com.fsa.nova_insurance_fsa');
    expect(app.slug).toBe('nova-insurance-fsa');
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

  it('refuses an archived or suspended app, and an empty name', async () => {
    const { helper } = setup();
    await expect(
      helper.updateInfo(nova({ lifecycleStatus: 'ARCHIVED' }), { name: 'X' }),
    ).rejects.toThrow(/archived/);
    await expect(
      helper.updateInfo(nova({ appStatus: 'SUSPENDED' }), { name: 'X' }),
    ).rejects.toThrow(/suspended/);
    await expect(helper.updateInfo(nova(), { name: '  ' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('stores a logo sent as image data and keeps its URL', async () => {
    const { helper, storage } = setup();
    const app = nova();
    await helper.updateInfo(app, { logo: 'data:image/png;base64,AAAA' });
    expect(storage.uploadBase64).toHaveBeenCalledWith(
      'data:image/png;base64,AAAA',
      'miniapps/com.fsa.nova_insurance_fsa/logos/logo.png',
    );
    expect(app.logo).toBe('https://minio/miniapps/logo.png');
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
    expect(app.name).toBe('Nova Care');
    expect(app.appId).toBe('com.fsa.nova_insurance_fsa');
  });

  it('a draft that was never released may still adjust them (register wizard)', async () => {
    const { helper } = setup();
    const draft = nova({
      status: 'DRAFT',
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
      expect.objectContaining({ revisionStatus: 'IN_REVIEW' }),
    );
    expect(validationHelper.validateMiniAppAsync).toHaveBeenCalled();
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
        revisionStatus: 'IN_REVIEW',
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
