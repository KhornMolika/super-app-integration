import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GIT_ONLY_FLUTTER_KEYS,
  clearGitFieldsForArtifact,
  sanitizeFlutterConfigForSubmit,
} from '../flutterConfig.utils';

function buildFullGitConfig() {
  return {
    sourceType: 'GIT',
    packageName: 'ma_flutter_trust_regulator',
    packageVersion: '1.0.0',
    entryPoint: 'TrustRegulatorAppEntry',
    artifactUrl: 'https://nexus.example/pkg.tar.gz',
    gitUrl: 'https://git.example.com/org/repo.git',
    repoUrl: 'https://git.example.com/org/repo.git',
    gitBranch: 'main',
    gitTag: 'v1.0.0',
    gitPath: 'packages/trust',
    path: 'packages/trust',
    ref: 'main',
    commitSha: 'deadbeef1234',
    isPrivateRepo: true,
    authMethod: 'ssh',
    deployKey: '-----BEGIN OPENSSH PRIVATE KEY-----',
    deployPublicKey: 'ssh-ed25519 AAAA...',
    deployKeyFingerprint: 'SHA256:abc',
    hasDeployKey: true,
    gitAccessToken: 'secret-token',
    hasGitAccessToken: true,
    gitWidgetCandidates: ['TrustRegulatorAppEntry'],
    gitEntryPointCandidates: ['TrustRegulatorAppEntry'],
  };
}

describe('flutterConfig.utils', () => {
  describe('GIT_ONLY_FLUTTER_KEYS', () => {
    it('contains all 18 git-only fields expected for artifact sanitization', () => {
      assert.deepEqual([...GIT_ONLY_FLUTTER_KEYS], [
        'gitUrl',
        'repoUrl',
        'gitBranch',
        'gitTag',
        'gitPath',
        'path',
        'ref',
        'commitSha',
        'isPrivateRepo',
        'authMethod',
        'deployKey',
        'deployPublicKey',
        'deployKeyFingerprint',
        'hasDeployKey',
        'gitAccessToken',
        'hasGitAccessToken',
        'gitWidgetCandidates',
        'gitEntryPointCandidates',
      ]);
    });
  });

  describe('clearGitFieldsForArtifact', () => {
    it('clears all GIT_ONLY_FLUTTER_KEYS, sets sourceType to ARTIFACT, and preserves artifact fields', () => {
      const original = buildFullGitConfig();
      const snapshot = { ...original };

      const cleared = clearGitFieldsForArtifact(original);

      assert.equal(cleared.sourceType, 'ARTIFACT');
      assert.equal(cleared.packageName, 'ma_flutter_trust_regulator');
      assert.equal(cleared.packageVersion, '1.0.0');
      assert.equal(cleared.entryPoint, 'TrustRegulatorAppEntry');
      assert.equal(cleared.artifactUrl, 'https://nexus.example/pkg.tar.gz');

      for (const key of GIT_ONLY_FLUTTER_KEYS) {
        assert.equal(key in cleared, false, `Expected git-only key ${key} to be deleted`);
      }
      // Must not mutate input object
      assert.deepEqual(original, snapshot);
    });

    it('handles null and undefined cleanly', () => {
      assert.deepEqual(clearGitFieldsForArtifact(null), { sourceType: 'ARTIFACT' });
      assert.deepEqual(clearGitFieldsForArtifact(undefined), { sourceType: 'ARTIFACT' });
    });
  });

  describe('sanitizeFlutterConfigForSubmit', () => {
    it('returns undefined when config is null or undefined', () => {
      assert.equal(sanitizeFlutterConfigForSubmit(null), undefined);
      assert.equal(sanitizeFlutterConfigForSubmit(undefined), undefined);
    });

    it('clears git fields when sourceType is ARTIFACT or omitted', () => {
      const artifactConfig = {
        ...buildFullGitConfig(),
        sourceType: 'ARTIFACT',
      };
      const sanitizedArtifact = sanitizeFlutterConfigForSubmit(artifactConfig);
      assert.ok(sanitizedArtifact);
      assert.equal(sanitizedArtifact.sourceType, 'ARTIFACT');
      for (const key of GIT_ONLY_FLUTTER_KEYS) {
        assert.equal(key in sanitizedArtifact, false, `Expected ${key} cleared for ARTIFACT`);
      }

      const missingSourceType: Record<string, any> = { ...buildFullGitConfig() };
      delete missingSourceType.sourceType;
      const sanitizedUndefinedSource = sanitizeFlutterConfigForSubmit(missingSourceType);
      assert.ok(sanitizedUndefinedSource);
      assert.equal(sanitizedUndefinedSource.sourceType, 'ARTIFACT');
      for (const key of GIT_ONLY_FLUTTER_KEYS) {
        assert.equal(
          key in sanitizedUndefinedSource,
          false,
          `Expected ${key} cleared when sourceType is undefined`,
        );
      }
    });

    it('preserves git fields when sourceType is GIT (case-insensitive) without mutating input', () => {
      const gitConfig = buildFullGitConfig();
      const sanitized = sanitizeFlutterConfigForSubmit(gitConfig);
      assert.ok(sanitized);
      assert.notEqual(sanitized, gitConfig);
      assert.equal(sanitized.sourceType, 'GIT');
      for (const key of GIT_ONLY_FLUTTER_KEYS) {
        assert.equal(key in sanitized, true, `Expected ${key} preserved for GIT`);
      }
      assert.equal(sanitized.gitUrl, gitConfig.gitUrl);
      assert.equal(sanitized.deployKey, gitConfig.deployKey);

      const lowerGitConfig = { ...gitConfig, sourceType: 'git' };
      const sanitizedLower = sanitizeFlutterConfigForSubmit(lowerGitConfig);
      assert.ok(sanitizedLower);
      assert.equal(sanitizedLower.gitUrl, gitConfig.gitUrl);
    });
  });
});
