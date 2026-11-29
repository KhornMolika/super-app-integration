import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  stripSemverPrefix,
  resolveMiniAppReleaseVersion,
  resolveMiniAppPackageName,
  isReleaseQueueEligible,
  extractReleaseVerificationIssues,
} from '../release-assembly.helper';

describe('release-assembly.helper', () => {
  describe('stripSemverPrefix', () => {
    it('strips leading caret, tilde, range operators, and whitespace', () => {
      assert.equal(stripSemverPrefix('^1.0.0'), '1.0.0');
      assert.equal(stripSemverPrefix('~2.3.4'), '2.3.4');
      assert.equal(stripSemverPrefix('>=1.2.3'), '1.2.3');
      assert.equal(stripSemverPrefix('  ^0.5.1  '), '0.5.1');
    });

    it('returns empty string for wildcard, any, empty, or non-string values', () => {
      assert.equal(stripSemverPrefix('any'), '');
      assert.equal(stripSemverPrefix('ANY'), '');
      assert.equal(stripSemverPrefix('*'), '');
      assert.equal(stripSemverPrefix('   '), '');
      assert.equal(stripSemverPrefix(null), '');
      assert.equal(stripSemverPrefix(undefined), '');
      assert.equal(stripSemverPrefix(100), '');
    });
  });

  describe('resolveMiniAppReleaseVersion', () => {
    it('resolves 1.0.0 for ma_flutter_trust_regulator (v1.0.0 Live) and never falls back to 0.0.2', () => {
      assert.equal(
        resolveMiniAppReleaseVersion({
          appId: 'ma_flutter_trust_regulator',
          name: 'Flutter Artifact',
          appStatus: 'LIVE',
          currentReleaseVersion: '1.0.0',
          version: '0.0.2',
        }),
        '1.0.0',
      );

      assert.equal(
        resolveMiniAppReleaseVersion({
          appId: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
          version: '0.0.2',
        }),
        '1.0.0',
      );

      assert.equal(
        resolveMiniAppReleaseVersion({
          appId: 'ma_flutter_trust_regulator',
          integrationConfig: {
            nexusPublishedVersion: '1.0.0',
            versionConstraint: '^0.9.0',
          },
        }),
        '1.0.0',
      );

      assert.equal(
        resolveMiniAppReleaseVersion({
          appId: 'ma_flutter_trust_regulator',
          integrationConfig: {
            packageVersion: '1.0.0',
          },
        }),
        '1.0.0',
      );

      assert.equal(
        resolveMiniAppReleaseVersion({
          appId: 'ma_flutter_trust_regulator',
          integrationConfig: {
            versionConstraint: '^1.0.0',
          },
        }),
        '1.0.0',
      );
    });

    it('returns empty string when no version metadata exists (never 0.0.2)', () => {
      assert.equal(resolveMiniAppReleaseVersion({ appId: 'ma_flutter_trust_regulator' }), '');
      assert.equal(resolveMiniAppReleaseVersion(null), '');
      assert.equal(resolveMiniAppReleaseVersion(undefined), '');
    });
  });

  describe('resolveMiniAppPackageName', () => {
    it('resolves FLUTTER_PACKAGE preferring nexusPublishedPackage then packageName then appId', () => {
      assert.equal(
        resolveMiniAppPackageName({
          appId: 'ma_flutter_trust_regulator',
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: {
            nexusPublishedPackage: 'ma_flutter_trust_regulator',
            packageName: 'old_pkg_name',
          },
        }),
        'ma_flutter_trust_regulator',
      );

      assert.equal(
        resolveMiniAppPackageName({
          appId: 'app_id_fallback',
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: { packageName: 'custom_flutter_pkg' },
        }),
        'custom_flutter_pkg',
      );

      assert.equal(
        resolveMiniAppPackageName({
          appId: 'ma_flutter_trust_regulator',
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: {},
        }),
        'ma_flutter_trust_regulator',
      );
    });

    it('resolves NATIVE_SDK across packageName, androidPackageName, iosModuleName, and appId', () => {
      assert.equal(
        resolveMiniAppPackageName({
          appId: 'sdk_app',
          integrationMethod: 'NATIVE_SDK',
          integrationConfig: { androidPackageName: 'com.fsa.kyc' },
        }),
        'com.fsa.kyc',
      );

      assert.equal(
        resolveMiniAppPackageName({
          appId: 'sdk_app',
          integrationMethod: 'NATIVE_SDK',
          integrationConfig: { iosModuleName: 'FsaKycFramework' },
        }),
        'FsaKycFramework',
      );

      assert.equal(
        resolveMiniAppPackageName({
          appId: 'sdk_app',
          integrationMethod: 'NATIVE_SDK',
          integrationConfig: {},
        }),
        'sdk_app',
      );
    });

    it('resolves DEEP_LINK and WEBVIEW package names cleanly', () => {
      assert.equal(
        resolveMiniAppPackageName({
          appId: 'dl_app',
          integrationMethod: 'DEEP_LINK',
          integrationConfig: { urlScheme: 'trustregulator://open' },
        }),
        'trustregulator://open',
      );

      assert.equal(
        resolveMiniAppPackageName({
          appId: 'wv_app',
          integrationMethod: 'WEBVIEW',
          integrationConfig: { packageName: 'web_portal_pkg' },
        }),
        'web_portal_pkg',
      );

      assert.equal(
        resolveMiniAppPackageName({
          appId: 'wv_app',
          integrationMethod: 'WEBVIEW',
          integrationConfig: {},
        }),
        'webview_package',
      );

      assert.equal(resolveMiniAppPackageName(null), 'webview_package');
    });
  });

  describe('isReleaseQueueEligible', () => {
    it('allows LIVE apps and DRAFT apps with versionStage ACTIVE', () => {
      assert.equal(
        isReleaseQueueEligible({
          appId: 'ma_flutter_trust_regulator',
          appStatus: 'LIVE',
          versionStage: 'ACTIVE',
        }),
        true,
      );

      assert.equal(
        isReleaseQueueEligible({
          appId: 'ma_flutter_trust_regulator',
          appStatus: 'DRAFT',
          versionStage: 'ACTIVE',
        }),
        true,
      );

      assert.equal(
        isReleaseQueueEligible({
          appId: 'legacy_active',
          lifecycleStatus: 'ACTIVE',
        }),
        true,
      );
    });

    it('rejects SUSPENDED and ARCHIVED apps even when versionStage is ACTIVE', () => {
      assert.equal(
        isReleaseQueueEligible({
          appId: 'suspended_active',
          appStatus: 'SUSPENDED',
          versionStage: 'ACTIVE',
        }),
        false,
      );

      assert.equal(
        isReleaseQueueEligible({
          appId: 'archived_active',
          appStatus: 'ARCHIVED',
          versionStage: 'ACTIVE',
        }),
        false,
      );

      assert.equal(
        isReleaseQueueEligible({
          appId: 'legacy_suspended',
          lifecycleStatus: 'SUSPENDED',
          versionStage: 'ACTIVE',
        }),
        false,
      );
    });

    it('rejects non-active draft stages and nullish inputs', () => {
      assert.equal(isReleaseQueueEligible({ appStatus: 'DRAFT', versionStage: 'TESTING' }), false);
      assert.equal(isReleaseQueueEligible({ appStatus: 'DRAFT', versionStage: 'APPROVED' }), false);
      assert.equal(isReleaseQueueEligible({ appStatus: 'DRAFT', versionStage: null }), false);
      assert.equal(isReleaseQueueEligible(null), false);
      assert.equal(isReleaseQueueEligible(undefined), false);
    });
  });

  describe('extractReleaseVerificationIssues', () => {
    it('normalizes conflicts, mismatches, skipped, and failed verifiedApps', () => {
      const issues = extractReleaseVerificationIssues({
        status: 'FAILED',
        passed: false,
        conflicts: ['  Duplicate permission camera  ', '   ', null],
        mismatches: [
          'Legacy string mismatch',
          {
            packageName: 'ma_flutter_trust_regulator',
            expected: '1.0.0',
            actual: 'missing',
            approvedChecksum: 'abc123',
            nexusChecksum: 'def456',
          },
          {
            appId: 'fallback_pkg',
            reason: 'Version mismatch in Nexus',
          },
        ],
        skipped: [
          {
            appId: 'ma_flutter_trust_regulator',
            name: 'Flutter Artifact',
            packageName: 'ma_flutter_trust_regulator',
            reason: 'Invalid version constraint ^v1.0.0',
          },
          {
            packageName: 'only_pkg_skipped',
          },
        ],
        verifiedApps: [
          {
            id: 'ok-1',
            packageName: 'healthy_app',
            checksumMatched: true,
            digestMatched: true,
          },
          {
            id: 'bad-1',
            packageName: 'ma_flutter_trust_regulator',
            version: '1.0.0',
            approvedChecksum: 'sha-a',
            nexusChecksum: 'sha-b',
            checksumMatched: false,
          },
          {
            id: 'bad-2',
            packageName: 'digest_fail_app',
            digestMatched: false,
          },
        ],
      });

      assert.equal(issues.hasIssues, true);
      assert.deepEqual(issues.conflicts, ['Duplicate permission camera']);
      assert.deepEqual(issues.mismatches, [
        { packageName: 'unknown', message: 'Legacy string mismatch' },
        {
          packageName: 'ma_flutter_trust_regulator',
          message: 'Expected 1.0.0, found missing',
          approvedChecksum: 'abc123',
          nexusChecksum: 'def456',
        },
        {
          packageName: 'fallback_pkg',
          message: 'Version mismatch in Nexus',
          approvedChecksum: undefined,
          nexusChecksum: undefined,
        },
      ]);
      assert.deepEqual(issues.skipped, [
        {
          appId: 'ma_flutter_trust_regulator',
          name: 'Flutter Artifact',
          packageName: 'ma_flutter_trust_regulator',
          reason: 'Invalid version constraint ^v1.0.0',
        },
        {
          appId: 'only_pkg_skipped',
          name: undefined,
          packageName: 'only_pkg_skipped',
          reason: 'Skipped from release build plan',
        },
      ]);
      assert.deepEqual(issues.failedApps, [
        {
          id: 'bad-1',
          packageName: 'ma_flutter_trust_regulator',
          version: '1.0.0',
          approvedChecksum: 'sha-a',
          nexusChecksum: 'sha-b',
        },
        {
          id: 'bad-2',
          packageName: 'digest_fail_app',
          version: undefined,
          approvedChecksum: undefined,
          nexusChecksum: undefined,
        },
      ]);
    });

    it('returns hasIssues=false for clean PASSED verification and nullish inputs', () => {
      assert.deepEqual(
        extractReleaseVerificationIssues({
          status: 'PASSED',
          passed: true,
          conflicts: [],
          mismatches: [],
          skipped: [],
          verifiedApps: [{ id: '1', packageName: 'ma_flutter_trust_regulator', checksumMatched: true }],
        }),
        {
          hasIssues: false,
          conflicts: [],
          mismatches: [],
          skipped: [],
          failedApps: [],
        },
      );

      assert.equal(extractReleaseVerificationIssues(null).hasIssues, false);
      assert.equal(extractReleaseVerificationIssues(undefined).hasIssues, false);
    });
  });
});
