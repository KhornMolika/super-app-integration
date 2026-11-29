import { VersionDiffHelper } from './helpers/version-diff.helper';
import {
  changedConfigKeys,
  INFO_FIELDS,
  LOCKED_FIELDS,
  nonInfoKeys,
} from './miniapp-field-registry';

/**
 * Found on prod: the old rule listed which config keys needed review, so a
 * change to anything else on a live app went live with no scan or review.
 */
describe('miniapp field registry', () => {
  it('info fields never include runtime, audience or identity fields', () => {
    for (const f of [
      'targetAudience',
      'permissions',
      'homeWidget',
      'integrationConfig',
      ...LOCKED_FIELDS,
    ]) {
      expect(INFO_FIELDS as readonly string[]).not.toContain(f);
    }
    expect(nonInfoKeys({ name: 'x', supportEmail: 'a@b.c' })).toEqual([]);
    expect(
      nonInfoKeys({ name: 'x', slug: 'y', targetAudience: 'PUBLIC' }),
    ).toEqual(['slug', 'targetAudience']);
  });

  describe('changedConfigKeys', () => {
    it('ignores what the backend fills in itself', () => {
      const base = {
        productionUrl: 'https://a.example',
        isDomainVerified: true,
        superAppTestVersion: 'v1.5.2',
      };
      const sent = {
        productionUrl: 'https://a.example',
        isDomainVerified: false,
        superAppTestVersion: 'v1.5.0',
        hasDeployKey: false,
      };
      expect(changedConfigKeys(base, sent)).toEqual([]);
    });

    it('treats a masked or empty credential as "keep the stored one", a new one as a change', () => {
      const base = {
        gitAccessToken: 'enc:v1:aa:bb:cc',
        deployKey: 'enc:v1:dd',
      };
      expect(
        changedConfigKeys(base, { gitAccessToken: '********', deployKey: '' }),
      ).toEqual([]);
      expect(changedConfigKeys(base, { gitAccessToken: 'ghp_new' })).toEqual([
        'gitAccessToken',
      ]);
    });

    it('compares allowed domains as a set, string or array', () => {
      const base = { allowedDomains: ['b.example', 'a.example'] };
      expect(
        changedConfigKeys(base, { allowedDomains: 'a.example, b.example' }),
      ).toEqual([]);
      expect(
        changedConfigKeys(base, { allowedDomains: ['a.example'] }),
      ).toEqual(['allowedDomains']);
    });

    it('compares numbers and numeric strings alike, and keys not sent are unchanged', () => {
      expect(
        changedConfigKeys(
          { androidMinSdkVersion: 24, urlScheme: 'x://' },
          { androidMinSdkVersion: '24' },
        ),
      ).toEqual([]);
    });
  });

  describe('hasSecurityChanges (live app edit needs a new version)', () => {
    const live = (
      method: string,
      cfg: Record<string, any>,
      over: Record<string, any> = {},
    ) => ({
      integrationMethod: method,
      integrationConfig: cfg,
      permissions: [],
      targetAudience: 'ORGANIZATION_ONLY',
      ...over,
    });

    it('Deep Link store URLs and web fallback (were fast-tracked)', () => {
      const base = live('DEEP_LINK', {
        urlScheme: 'cambodia-tax://declarations/new',
        playStoreUrl:
          'https://play.google.com/store/apps/details?id=kh.gov.tax.etax',
        webFallbackUrl: '',
      });
      for (const change of [
        { playStoreUrl: 'https://evil-not-a-store.example.com/app' },
        { appStoreUrl: 'https://apps.apple.com/app/id1' },
        { webFallbackUrl: 'http://insecure.example' },
        { iosBundleId: 'kh.gov.tax' },
      ]) {
        expect(
          VersionDiffHelper.hasSecurityChanges(base, {
            integrationMethod: 'DEEP_LINK',
            integrationConfigDeepLink: { ...base.integrationConfig, ...change },
          }),
        ).toBe(true);
      }
    });

    it('Native SDK fields, sent as integrationConfigNativeSdk (were not compared at all)', () => {
      const base = live('NATIVE_SDK', {
        androidArtifactFilename: 'spa-1.0.0.aar',
        androidMavenVersion: '1.0.0',
        superAppTestVersion: 'v1.3.5',
      });
      expect(
        VersionDiffHelper.hasSecurityChanges(base, {
          integrationMethod: 'NATIVE_SDK',
          integrationConfigNativeSdk: {
            ...base.integrationConfig,
            androidArtifactFilename: 'spa-1.1.0.aar',
            androidMavenVersion: '1.1.0',
          },
        }),
      ).toBe(true);
    });

    it('Flutter entry point (was fast-tracked)', () => {
      const base = live('FLUTTER_PACKAGE', {
        sourceType: 'ARTIFACT',
        entryPoint: 'lib/a.dart',
      });
      expect(
        VersionDiffHelper.hasSecurityChanges(base, {
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: {
            sourceType: 'ARTIFACT',
            entryPoint: 'lib/b.dart',
          },
        }),
      ).toBe(true);
    });

    it('audience: making an app public needs review; the default PUBLIC is not a change', () => {
      const base = live('WEBVIEW', { productionUrl: 'https://a.example' });
      expect(
        VersionDiffHelper.hasSecurityChanges(base, {
          targetAudience: 'PUBLIC',
        }),
      ).toBe(true);
      expect(
        VersionDiffHelper.hasSecurityChanges(
          { ...base, targetAudience: undefined },
          { targetAudience: 'PUBLIC' },
        ),
      ).toBe(false);
    });

    it('an edit that sends the stored config back unchanged stays on the fast track', () => {
      const cfg = {
        productionUrl: 'https://mawebviewinsurance.vercel.app',
        allowedDomains: ['a.example', 'b.example'],
        verificationToken: 'tok_live_x',
        isDomainVerified: true,
        domainVerifiedAt: '2026-11-29T07:00:00Z',
        superAppTestVersion: 'v1.5.2',
        hasDeployKey: false,
        hasGitAccessToken: false,
      };
      const base = live('WEBVIEW', cfg);
      expect(
        VersionDiffHelper.hasSecurityChanges(base, {
          name: 'Nova Insurance',
          integrationMethod: 'WEBVIEW',
          targetAudience: 'ORGANIZATION_ONLY',
          integrationConfigWebView: {
            ...cfg,
            allowedDomains: 'b.example, a.example',
          },
          permissions: [],
        }),
      ).toBe(false);
    });

    it('a request without the integration method is not a method change', () => {
      expect(
        VersionDiffHelper.hasSecurityChanges(live('WEBVIEW', {}), {
          name: 'x',
        }),
      ).toBe(false);
    });
  });
});
