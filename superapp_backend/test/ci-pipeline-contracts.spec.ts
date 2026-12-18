import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { pathToFileURL } from 'url';

const BACKEND_ROOT = path.resolve(__dirname, '..');
const POC_ROOT = path.resolve(BACKEND_ROOT, '..');

const JENKINSFILES = {
  release: path.join(BACKEND_ROOT, 'ci/jenkins/Jenkinsfile.superapp-release-build'),
  test: path.join(BACKEND_ROOT, 'ci/jenkins/Jenkinsfile.superapp-test-build'),
  sandbox: path.join(BACKEND_ROOT, 'ci/jenkins/Jenkinsfile.superapp-sandbox-build'),
  store: path.join(BACKEND_ROOT, 'ci/jenkins/Jenkinsfile.superapp-store-publish'),
  superappBuild: path.join(POC_ROOT, 'super-app/scripts/jenkins/Jenkinsfile.superapp-build'),
} as const;

const BUILD_APK_PS1 = path.join(BACKEND_ROOT, 'scripts/build-optimized-apk.ps1');
const SYNC_JENKINS_MJS = path.join(BACKEND_ROOT, 'scripts/sync-jenkins-jobs.mjs');

function readText(filePath: string): string {
  return fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
}

function extractGroovyDef(source: string, fnName: string): string {
  const startPattern = new RegExp(`def\\s+${fnName}\\s*\\([^)]*\\)\\s*\\{`);
  const match = startPattern.exec(source);
  if (!match) {
    throw new Error(`Could not find def ${fnName}(...)`);
  }
  const openIdx = match.index + match[0].length - 1;
  let depth = 0;
  for (let i = openIdx; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return source.slice(match.index, i + 1);
      }
    }
  }
  throw new Error(`Unclosed block for def ${fnName}(...)`);
}

function extractGitConfigJs(jenkinsfileText: string): string {
  const fnBlock = extractGroovyDef(jenkinsfileText, 'gitConfigJs');
  const m = fnBlock.match(/return\s+'''\n([\s\S]*?)\n'''/);
  if (!m) {
    throw new Error('Could not extract gitConfigJs() triple-quoted string');
  }
  return m[1];
}

function extractBuildMiniappsValidatorJs(jenkinsfileText: string): string {
  const syncBlock = extractGroovyDef(jenkinsfileText, 'syncMiniApps');
  const m = syncBlock.match(/node -e '\n([\s\S]*?)\n\s*'\s+"\$LIST"/);
  if (!m) {
    throw new Error('Could not extract build-miniapps.json node validator from syncMiniApps()');
  }
  return m[1];
}

function makeLocalTempDir(prefix: string): string {
  const base = path.join(__dirname, '.tmp-ci-contracts');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

function removeLocalTempRoot(): void {
  const base = path.join(__dirname, '.tmp-ci-contracts');
  fs.rmSync(base, { recursive: true, force: true });
}

describe('CI Pipeline & Provisioning Contracts (M2 F6)', () => {
  afterAll(() => {
    removeLocalTempRoot();
  });

  describe('Jenkinsfiles fail-fast, buildType, archive, localhost, and dual APK upload contracts', () => {
    it.each([
      ['release', JENKINSFILES.release],
      ['test', JENKINSFILES.test],
      ['sandbox', JENKINSFILES.sandbox],
      ['store', JENKINSFILES.store],
      ['superappBuild', JENKINSFILES.superappBuild],
    ])('%s Jenkinsfile enforces fail-fast syncMiniApps() without exit 0 or silent returns', (_name, filePath) => {
      const content = readText(filePath);
      const syncFn = extractGroovyDef(content, 'syncMiniApps');

      // Must fail fast on missing URL instead of returning silently
      expect(syncFn).not.toMatch(/if\s*\(\s*!url\s*\)\s*\{[^}]*\breturn\b/s);
      expect(syncFn).toMatch(/error\(/);

      // Must fail non-zero on non-200 HTTP and missing sync_miniapps.dart (no exit 0)
      expect(syncFn).not.toMatch(/\bexit\s+0\b/);
      expect(syncFn).toMatch(/code"\s*!=\s*"200"/);
      expect(syncFn).toMatch(/sync_miniapps\.dart/);
      expect(syncFn).toMatch(/REQUIRE_NON_EMPTY_MINIAPPS/);
      expect(syncFn).toMatch(/archiveArtifacts\s+artifacts:\s*['"]build-miniapps\.json['"]/);
    });

    it('passes buildType explicitly across release, test, sandbox, and superapp-build pipelines', () => {
      const releaseText = readText(JENKINSFILES.release);
      expect(extractGroovyDef(releaseText, 'withBuildType')).toContain("buildType=release");
      expect(extractGroovyDef(releaseText, 'syncMiniApps')).toContain('withBuildType(url)');
      expect(extractGroovyDef(releaseText, 'withPrivateGitDeps')).toContain('withBuildType(credsUrl)');
      expect(extractGroovyDef(releaseText, 'syncNativeSdks')).toContain('withBuildType(url)');

      const testText = readText(JENKINSFILES.test);
      expect(extractGroovyDef(testText, 'withBuildType')).toContain("miniAppSetType()");
      expect(extractGroovyDef(testText, 'syncMiniApps')).toContain('withBuildType(url)');
      expect(extractGroovyDef(testText, 'withPrivateGitDeps')).toContain('withBuildType(credsUrl)');
      expect(extractGroovyDef(testText, 'syncNativeSdks')).toContain('withBuildType(manifestUrl)');

      const sandboxText = readText(JENKINSFILES.sandbox);
      expect(extractGroovyDef(sandboxText, 'withBuildType')).toContain("buildType=debug");
      expect(extractGroovyDef(sandboxText, 'syncMiniApps')).toContain('withBuildType(url)');
      expect(extractGroovyDef(sandboxText, 'withPrivateGitDeps')).toContain('withBuildType(credsUrl)');

      const superappBuildText = readText(JENKINSFILES.superappBuild);
      expect(extractGroovyDef(superappBuildText, 'releaseAssemblyEndpoint')).toContain(
        'buildType=${buildSetType()}',
      );
      expect(extractGroovyDef(superappBuildText, 'syncMiniApps')).toContain(
        "releaseAssemblyEndpoint('build-miniapps')",
      );
      expect(extractGroovyDef(superappBuildText, 'withPrivateGitDeps')).toContain(
        "releaseAssemblyEndpoint('build-git-credentials')",
      );
      expect(superappBuildText).toContain("releaseAssemblyEndpoint('native-sdk-manifest')");
    });

    it('archives build-miniapps.json and native_sdks.json in release-build and superapp-build', () => {
      const releaseText = readText(JENKINSFILES.release);
      expect(releaseText).toMatch(/archiveArtifacts\s+artifacts:\s*['"]build-miniapps\.json['"]/);
      expect(releaseText).toMatch(/archiveArtifacts\s+artifacts:\s*["']\$\{env\.MOBILE_DIR\}\/native_sdks\.json["']/);
      expect(extractGroovyDef(releaseText, 'syncMiniApps')).not.toMatch(/rm -f "\$LIST"\s*\n\s*fi/);

      const superappBuildText = readText(JENKINSFILES.superappBuild);
      expect(superappBuildText).toMatch(/archiveArtifacts\s+artifacts:\s*['"]build-miniapps\.json['"]/);
      expect(superappBuildText).toMatch(/archiveArtifacts\s+artifacts:\s*['"]native_sdks\.json['"]/);
    });

    it('rejects localhost/127.0.0.1/10.0.2.2/host.docker.internal pub registries in all 4 Jenkinsfiles', () => {
      for (const filePath of Object.values(JENKINSFILES)) {
        const content = readText(filePath);
        expect(content).toMatch(
          /localhost\|127\\+\.0\\+\.0\\+\.1\|10\\+\.0\\+\.2\\+\.2\|host\\+\.docker\\+\.internal/,
        );
      }
    });

    it('performs dual release APK upload ($APK_URL and app-release.apk) in release-build and superapp-build', () => {
      const releaseText = readText(JENKINSFILES.release);
      expect(releaseText).toContain('def apkName() { return "superapp-release-${params.RELEASE_VERSION}.apk" }');
      expect(releaseText).toContain('upload "$APK" "$APK_URL"');
      expect(releaseText).toContain('upload "$APK" "${APK_URL%/*}/app-release.apk"');
      expect(releaseText).toContain("miniAppSet: 'release'");

      const superappBuildText = readText(JENKINSFILES.superappBuild);
      expect(superappBuildText).toContain(
        'def versionedApkFileName() { return params.BUILD_TYPE == \'release\' ? "superapp-release-${params.RELEASE_VERSION}.apk" : \'app-debug.apk\' }',
      );
      expect(superappBuildText).toContain('--upload-file "$VER_APK" "$VERSIONED_APK_URL"');
      expect(superappBuildText).toContain('curl -sSf -I -K - "$APK_URL"');
      expect(superappBuildText).toContain('curl -sSf -I "$APK_URL"');
      expect(superappBuildText).toContain('miniAppSet    : buildSetType()');
    });

    it('keeps withPrivateGitDeps() fail-fast on HTTP != 200 in all 4 Jenkinsfiles', () => {
      for (const filePath of Object.values(JENKINSFILES)) {
        const fn = extractGroovyDef(readText(filePath), 'withPrivateGitDeps');
        expect(fn).not.toMatch(/elif\s+\[\s*"\$code"\s*=\s*"404"\s*\]/);
        expect(fn).toMatch(/if\s+\[\s*"\$code"\s*=\s*"200"\s*\][\s\S]*else[\s\S]*exit 1/);
      }
    });
  });

  describe('build-optimized-apk.ps1 contracts', () => {
    it('syncs miniapps, enforces --strict and dual safeguards on -OfficialRelease, and gates ALLOW_CLEARTEXT', () => {
      const ps1 = readText(BUILD_APK_PS1);

      expect(ps1).toContain('/api/release-assembly/build-miniapps?buildType=$BuildSetType');
      expect(ps1).toContain('tool/sync_miniapps.dart');
      expect(ps1).toContain('if ($OfficialRelease -and (Select-String -Path $SyncScript -Pattern "--strict"');
      expect(ps1).toContain('--dart-define=SUPERAPP_BUILD=$BuildSetType');
      expect(ps1).toMatch(/if\s*\(-not \$OfficialRelease -and -not \$IsProd[^)]*\)\s*\{\s*\$buildArgs \+= "--dart-define=ALLOW_CLEARTEXT=true"/);
      expect(ps1).toContain('if (-not $OfficialRelease -and (Test-Path $BackofficePublic))');
      expect(ps1).toContain('superapp-release-$ReleaseVersion.apk');
      expect(ps1).toMatch(/catch\s*\{\s*if\s*\(\$OfficialRelease\)\s*\{[\s\S]*?exit 1\s*\}/);
    });
  });

  describe('sync-jenkins-jobs.mjs contracts & exported helpers', () => {
    it('exports expected defaults, sync mode resolution, and release parameter XML', () => {
      const syntaxCheck = spawnSync(process.execPath, ['--check', SYNC_JENKINS_MJS], {
        encoding: 'utf8',
      });
      expect(syntaxCheck.status).toBe(0);

      const url = pathToFileURL(SYNC_JENKINS_MJS).href;
      const probeScript = `
        import * as mod from ${JSON.stringify(url)};
        const out = {
          DEFAULT_BRANCH: mod.DEFAULT_BRANCH,
          modeDefault: mod.resolveSyncMode({ scm: false, legacyFreestyle: false }),
          modeScm: mod.resolveSyncMode({ scm: true, legacyFreestyle: false }),
          modeFreestyle: mod.resolveSyncMode({ scm: false, legacyFreestyle: true }),
          releaseParamsXml: mod.buildJobParametersXml('superapp-release-build'),
          storeParamsXml: mod.buildJobParametersXml('superapp-store-publish'),
          defaultXml: mod.buildDefaultJobXml('superapp-release-build', 'pipeline { agent any }'),
        };
        process.stdout.write(JSON.stringify(out));
      `;
      const probe = spawnSync(process.execPath, ['--input-type=module', '-e', probeScript], {
        encoding: 'utf8',
      });
      expect(probe.status).toBe(0);
      const mod = JSON.parse(probe.stdout);

      expect(mod.DEFAULT_BRANCH).toBe('development');
      expect(mod.modeDefault).toBe('inline-pipeline');
      expect(mod.modeScm).toBe('scm-pipeline');
      expect(mod.modeFreestyle).toBe('legacy-freestyle');

      const releaseParamsXml: string = mod.releaseParamsXml;
      expect(releaseParamsXml).toContain('<name>BUILD_AAB</name>');
      expect(releaseParamsXml).toContain('<name>REQUIRE_NON_EMPTY_MINIAPPS</name>');

      const storeParamsXml: string = mod.storeParamsXml;
      expect(storeParamsXml).toContain('<name>SOURCE_RELEASE_VERSION</name>');
      expect(storeParamsXml).toContain('<name>SOURCE_RELEASE_REF</name>');
      expect(storeParamsXml).toContain('<name>STORE_VERSION_NAME</name>');
      expect(storeParamsXml).toContain('<name>STORE_BUILD_NUMBER</name>');
      expect(storeParamsXml).toContain('<name>PLATFORM</name>');
      expect(storeParamsXml).toContain('<name>APP_STORE_CONNECT_API_KEY_CREDENTIALS_ID</name>');
      expect(storeParamsXml).toContain('store-publish-callback');
      expect(readText(SYNC_JENKINS_MJS)).toContain(
        "syncJob('superapp-store-publish'",
      );

      const buildTypeBlock = releaseParamsXml.match(
        /<hudson\.model\.ChoiceParameterDefinition>\s*<name>BUILD_TYPE<\/name>[\s\S]*?<\/hudson\.model\.ChoiceParameterDefinition>/,
      )?.[0];
      expect(buildTypeBlock).toBeDefined();
      expect(buildTypeBlock).toContain('<string>release</string>');
      expect(buildTypeBlock).not.toContain('<string>debug</string>');

      const defaultXml: string = mod.defaultXml;
      expect(defaultXml).toContain('<hudson.model.ParametersDefinitionProperty>');
      expect(defaultXml).toContain('<name>REQUIRE_NON_EMPTY_MINIAPPS</name>');
    });
  });

  describe('Executable gitConfigJs() from all 4 Jenkinsfiles', () => {
    it.each([
      ['release', JENKINSFILES.release],
      ['test', JENKINSFILES.test],
      ['sandbox', JENKINSFILES.sandbox],
      ['store', JENKINSFILES.store],
      ['superappBuild', JENKINSFILES.superappBuild],
    ])(
      '%s gitConfigJs() processes SSH (github/gitlab), token, and legacy repositoryUrl payloads',
      (_name, filePath) => {
        const script = extractGitConfigJs(readText(filePath));
        const tmpDir = makeLocalTempDir('gitcfg-');
        fs.writeFileSync(path.join(tmpDir, 'ssh_config'), '');
        fs.writeFileSync(path.join(tmpDir, 'gitconfig'), '');
        fs.writeFileSync(path.join(tmpDir, 'write-git-config.js'), script);

        fs.writeFileSync(
          path.join(tmpDir, 'git-credentials.json'),
          JSON.stringify({
            credentials: [
              {
                appId: 'ma_flutter_trust_regulator',
                repoUrl: 'https://github.com/fsa-org/ma_flutter_trust_regulator.git',
                host: 'github.com',
                path: 'fsa-org/ma_flutter_trust_regulator.git',
                type: 'ssh',
                privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nFAKEKEYDATA\n-----END OPENSSH PRIVATE KEY-----',
              },
              {
                appId: 'ma_gitlab_app',
                repoUrl: 'https://gitlab.com/fsa-org/ma_gitlab_app',
                host: 'gitlab.com',
                path: 'fsa-org/ma_gitlab_app',
                type: 'ssh',
                privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nGITLABKEY\n-----END OPENSSH PRIVATE KEY-----\n',
              },
              {
                appId: 'ma_token_app',
                repoUrl: 'https://git.fintechcenterfsa.com/miniapps/ma_token_app.git',
                host: 'git.fintechcenterfsa.com',
                path: 'miniapps/ma_token_app.git',
                type: 'token',
                token: 'tok+secret/value',
              },
              {
                appId: 'ma_legacy_repo_url',
                repositoryUrl: 'https://git.fintechcenterfsa.com/miniapps/ma_legacy.git',
                type: 'token',
                token: 'legacy-tok',
              },
            ],
            skipped: [],
          }),
        );

        const res = spawnSync(
          process.execPath,
          [path.join(tmpDir, 'write-git-config.js'), tmpDir, 'release'],
          { encoding: 'utf8' },
        );
        expect(res.status).toBe(0);

        const sshCfg = fs.readFileSync(path.join(tmpDir, 'ssh_config'), 'utf8');
        const gitCfg = fs.readFileSync(path.join(tmpDir, 'gitconfig'), 'utf8');

        expect(sshCfg).toContain('Host app-dep-0');
        expect(sshCfg).toContain('HostName ssh.github.com');
        expect(sshCfg).toContain('Port 443');
        expect(sshCfg).toContain('Host app-dep-1');
        expect(sshCfg).toContain('HostName altssh.gitlab.com');

        expect(fs.existsSync(path.join(tmpDir, 'app_key_0'))).toBe(true);
        expect(fs.existsSync(path.join(tmpDir, 'app_key_1'))).toBe(true);
        expect(fs.existsSync(path.join(tmpDir, 'app_key_2'))).toBe(false);
        expect(fs.existsSync(path.join(tmpDir, 'app_key_3'))).toBe(false);

        expect(gitCfg).toContain(
          '[url "app-dep-0:fsa-org/ma_flutter_trust_regulator.git"]\n\tinsteadOf = https://github.com/fsa-org/ma_flutter_trust_regulator.git',
        );
        expect(gitCfg).toContain(
          '[url "app-dep-1:fsa-org/ma_gitlab_app.git"]\n\tinsteadOf = https://gitlab.com/fsa-org/ma_gitlab_app',
        );
        expect(gitCfg).toContain(
          '[url "https://oauth2:tok%2Bsecret%2Fvalue@git.fintechcenterfsa.com/miniapps/ma_token_app.git"]\n\tinsteadOf = https://git.fintechcenterfsa.com/miniapps/ma_token_app.git',
        );
        expect(gitCfg).toContain(
          '[url "https://oauth2:legacy-tok@git.fintechcenterfsa.com/miniapps/ma_legacy.git"]\n\tinsteadOf = https://git.fintechcenterfsa.com/miniapps/ma_legacy.git',
        );
      },
    );

    it('fails non-zero for invalid credential payloads and skipped credentials in release mode', () => {
      const script = extractGitConfigJs(readText(JENKINSFILES.release));
      const tmpDir = makeLocalTempDir('gitcfg-fail-');
      fs.writeFileSync(path.join(tmpDir, 'ssh_config'), '');
      fs.writeFileSync(path.join(tmpDir, 'gitconfig'), '');
      fs.writeFileSync(path.join(tmpDir, 'write-git-config.js'), script);

      // Missing token for token credential
      fs.writeFileSync(
        path.join(tmpDir, 'git-credentials.json'),
        JSON.stringify({
          credentials: [
            {
              appId: 'broken_token',
              repoUrl: 'https://git.example.com/org/broken.git',
              type: 'token',
            },
          ],
          skipped: [],
        }),
      );
      const missingTokenRes = spawnSync(
        process.execPath,
        [path.join(tmpDir, 'write-git-config.js'), tmpDir, 'release'],
        { encoding: 'utf8' },
      );
      expect(missingTokenRes.status).not.toBe(0);

      // Skipped repository in release mode
      fs.writeFileSync(
        path.join(tmpDir, 'git-credentials.json'),
        JSON.stringify({
          credentials: [],
          skipped: [{ appId: 'ma_flutter_trust_regulator', reason: 'missing deploy key' }],
        }),
      );
      const skippedReleaseRes = spawnSync(
        process.execPath,
        [path.join(tmpDir, 'write-git-config.js'), tmpDir, 'release'],
        { encoding: 'utf8' },
      );
      expect(skippedReleaseRes.status).not.toBe(0);
    });
  });

  describe('Executable build-miniapps.json validator from Jenkinsfiles', () => {
    it('enforces release validator rules (ACTIVE skipped -> fail, ACTIVE included -> pass, REQUIRE_NON_EMPTY_MINIAPPS)', () => {
      const validatorJs = extractBuildMiniappsValidatorJs(readText(JENKINSFILES.release));
      const tmpDir = makeLocalTempDir('plan-rel-');
      const planFile = path.join(tmpDir, 'build-miniapps.json');

      // 1. ACTIVE included -> exit 0
      fs.writeFileSync(
        planFile,
        JSON.stringify({
          buildType: 'release',
          packages: [{ appId: 'ma_flutter_trust_regulator', packageName: 'ma_flutter_trust_regulator' }],
          skipped: [],
          registryDart: '// AUTO-GENERATED\n',
        }),
      );
      const okRes = spawnSync(process.execPath, ['-e', validatorJs, planFile], {
        env: { ...process.env, REQUIRE_NON_EMPTY_MINIAPPS: 'true' },
        encoding: 'utf8',
      });
      expect(okRes.status).toBe(0);

      // 2. ACTIVE skipped -> exit non-zero
      fs.writeFileSync(
        planFile,
        JSON.stringify({
          buildType: 'release',
          packages: [],
          skipped: [{ appId: 'ma_flutter_trust_regulator', stage: 'ACTIVE', reason: 'invalid constraint' }],
          registryDart: '// AUTO-GENERATED\n',
        }),
      );
      const skippedRes = spawnSync(process.execPath, ['-e', validatorJs, planFile], {
        env: { ...process.env, REQUIRE_NON_EMPTY_MINIAPPS: 'false' },
        encoding: 'utf8',
      });
      expect(skippedRes.status).not.toBe(0);

      // 3. Empty packages with REQUIRE_NON_EMPTY_MINIAPPS=true -> exit non-zero
      fs.writeFileSync(
        planFile,
        JSON.stringify({
          buildType: 'release',
          packages: [],
          skipped: [],
          registryDart: '// AUTO-GENERATED\n',
        }),
      );
      const emptyFailRes = spawnSync(process.execPath, ['-e', validatorJs, planFile], {
        env: { ...process.env, REQUIRE_NON_EMPTY_MINIAPPS: 'true' },
        encoding: 'utf8',
      });
      expect(emptyFailRes.status).not.toBe(0);
    });

    it('enforces debug validator rules in test-build (TESTING scan fail -> pass, ACTIVE skipped -> fail, unexpected reason -> fail)', () => {
      const validatorJs = extractBuildMiniappsValidatorJs(readText(JENKINSFILES.test));
      const tmpDir = makeLocalTempDir('plan-dbg-');
      const planFile = path.join(tmpDir, 'build-miniapps.json');

      // 1. TESTING app skipped for security scan failed -> exit 0
      fs.writeFileSync(
        planFile,
        JSON.stringify({
          buildType: 'debug',
          packages: [{ appId: 'ma_flutter_trust_regulator', packageName: 'ma_flutter_trust_regulator' }],
          skipped: [{ appId: 'ma_in_testing', stage: 'TESTING', reason: 'security scan failed' }],
          registryDart: '// AUTO-GENERATED\n',
        }),
      );
      const testingSkippedOk = spawnSync(process.execPath, ['-e', validatorJs, planFile], {
        env: { ...process.env, BUILD_SET_TYPE: 'debug', REQUIRE_NON_EMPTY_MINIAPPS: 'false' },
        encoding: 'utf8',
      });
      expect(testingSkippedOk.status).toBe(0);

      // 2. ACTIVE app skipped in debug build -> exit non-zero
      fs.writeFileSync(
        planFile,
        JSON.stringify({
          buildType: 'debug',
          packages: [],
          skipped: [{ appId: 'ma_flutter_trust_regulator', stage: 'ACTIVE', reason: 'security scan failed' }],
          registryDart: '// AUTO-GENERATED\n',
        }),
      );
      const activeSkippedFail = spawnSync(process.execPath, ['-e', validatorJs, planFile], {
        env: { ...process.env, BUILD_SET_TYPE: 'debug', REQUIRE_NON_EMPTY_MINIAPPS: 'false' },
        encoding: 'utf8',
      });
      expect(activeSkippedFail.status).not.toBe(0);

      // 3. Unexpected skip reason in debug build -> exit non-zero
      fs.writeFileSync(
        planFile,
        JSON.stringify({
          buildType: 'debug',
          packages: [],
          skipped: [{ appId: 'ma_broken_dep', stage: 'TESTING', reason: 'invalid version constraint ^v1.0.0' }],
          registryDart: '// AUTO-GENERATED\n',
        }),
      );
      const unexpectedFail = spawnSync(process.execPath, ['-e', validatorJs, planFile], {
        env: { ...process.env, BUILD_SET_TYPE: 'debug', REQUIRE_NON_EMPTY_MINIAPPS: 'false' },
        encoding: 'utf8',
      });
      expect(unexpectedFail.status).not.toBe(0);
    });

    it('enforces release validator in superapp-build when BUILD_SET_TYPE=release', () => {
      const validatorJs = extractBuildMiniappsValidatorJs(readText(JENKINSFILES.superappBuild));
      const tmpDir = makeLocalTempDir('plan-sab-');
      const planFile = path.join(tmpDir, 'build-miniapps.json');

      fs.writeFileSync(
        planFile,
        JSON.stringify({
          buildType: 'release',
          packages: [],
          skipped: [{ appId: 'ma_flutter_trust_regulator', stage: 'ACTIVE', reason: 'broken' }],
          registryDart: '// AUTO-GENERATED\n',
        }),
      );
      const releaseFail = spawnSync(process.execPath, ['-e', validatorJs, planFile, 'release'], {
        env: { ...process.env, REQUIRE_NON_EMPTY_MINIAPPS: 'false' },
        encoding: 'utf8',
      });
      expect(releaseFail.status).not.toBe(0);
    });
  });
});
