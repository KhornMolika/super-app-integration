import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';

export const REPO_ROOT = path.resolve(__dirname, '../../../..');
export const BACKEND_ROOT = path.resolve(__dirname, '../../..');
export const SUPER_APP_ROOT = path.resolve(REPO_ROOT, 'super-app');
export const JENKINS_DIR = path.resolve(BACKEND_ROOT, 'ci/jenkins');
export const TRUST_REGULATOR_ROOT = path.resolve(
  REPO_ROOT,
  '../superapp-miniapps/ma_flutter_trust_regulator',
);

export function createTempDir(prefix = 'superapp-e2e-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function removeDirSafe(dir: string | undefined | null): void {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Best-effort temp cleanup
  }
}

export function copyMinimalSuperAppToTemp(tempMobileDir: string): {
  mobileDir: string;
  pubspecPath: string;
  registryGeneratedPath: string;
  syncScriptPath: string;
} {
  const filesToCopy = [
    'tool/sync_miniapps.dart',
    'pubspec.yaml',
    'lib/core/miniapp/mini_app_registry.generated.dart',
  ];

  for (const rel of filesToCopy) {
    const src = path.join(SUPER_APP_ROOT, rel);
    const dst = path.join(tempMobileDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }

  return {
    mobileDir: tempMobileDir,
    pubspecPath: path.join(tempMobileDir, 'pubspec.yaml'),
    registryGeneratedPath: path.join(
      tempMobileDir,
      'lib/core/miniapp/mini_app_registry.generated.dart',
    ),
    syncScriptPath: path.join(tempMobileDir, 'tool/sync_miniapps.dart'),
  };
}

export function runDartSyncMiniapps(opts: {
  mobileDir: string;
  plan: unknown;
  args?: string[];
  omitPlanFile?: boolean;
}): {
  status: number | null;
  stdout: string;
  stderr: string;
  pubspecText: string;
  registryDartText: string;
  planJsonPath: string;
} {
  const planDir = createTempDir('superapp-plan-');
  const planJsonPath = path.join(planDir, 'build-miniapps.json');
  try {
    if (!opts.omitPlanFile) {
      fs.writeFileSync(
        planJsonPath,
        typeof opts.plan === 'string' ? opts.plan : JSON.stringify(opts.plan, null, 2),
        'utf8',
      );
    }

    const syncScript = path.join(opts.mobileDir, 'tool/sync_miniapps.dart');
    const cliArgs = [syncScript, ...(opts.args ?? []), planJsonPath, opts.mobileDir];
    const winDartExe = 'C:\\flutter\\flutter\\bin\\cache\\dart-sdk\\bin\\dart.exe';
    const useWinExe = process.platform === 'win32' && fs.existsSync(winDartExe);

    const res = spawnSync(
      useWinExe ? winDartExe : process.platform === 'win32' ? 'dart.bat' : 'dart',
      cliArgs,
      {
        cwd: opts.mobileDir,
        encoding: 'utf8',
        ...(process.platform === 'win32' && !useWinExe ? { shell: true } : {}),
      },
    );

    const pubspecPath = path.join(opts.mobileDir, 'pubspec.yaml');
    const registryPath = path.join(
      opts.mobileDir,
      'lib/core/miniapp/mini_app_registry.generated.dart',
    );

    return {
      status: res.status,
      stdout: res.stdout || '',
      stderr: res.stderr || '',
      pubspecText: fs.existsSync(pubspecPath) ? fs.readFileSync(pubspecPath, 'utf8') : '',
      registryDartText: fs.existsSync(registryPath)
        ? fs.readFileSync(registryPath, 'utf8')
        : '',
      planJsonPath,
    };
  } finally {
    removeDirSafe(planDir);
  }
}

export function readJenkinsfile(
  filename: 'Jenkinsfile.superapp-release-build' | 'Jenkinsfile.superapp-test-build',
): string {
  return fs.readFileSync(path.join(JENKINS_DIR, filename), 'utf8');
}

export function extractJenkinsGitConfigScript(
  filename: 'Jenkinsfile.superapp-release-build' | 'Jenkinsfile.superapp-test-build',
): string {
  const content = readJenkinsfile(filename);
  const match = content.match(/def gitConfigJs\(\)\s*\{\s*return\s*'''([\s\S]*?)'''\s*\}/);
  if (!match) {
    throw new Error(`Could not extract gitConfigJs() from ${filename}`);
  }
  return match[1];
}

export function runJenkinsGitConfigScriptInTemp(
  filename: 'Jenkinsfile.superapp-release-build' | 'Jenkinsfile.superapp-test-build',
  credentialsPayload: unknown,
  mode?: 'release' | 'debug',
): {
  status: number | null;
  stdout: string;
  stderr: string;
  sshConfig: string;
  gitConfig: string;
  files: string[];
} {
  const tempSecretsDir = createTempDir('superapp-git-secrets-');
  try {
    const js = extractJenkinsGitConfigScript(filename);
    const scriptPath = path.join(tempSecretsDir, 'write-git-config.js');
    const credsPath = path.join(tempSecretsDir, 'git-credentials.json');
    fs.writeFileSync(scriptPath, js, 'utf8');
    fs.writeFileSync(credsPath, JSON.stringify(credentialsPayload), 'utf8');
    fs.writeFileSync(path.join(tempSecretsDir, 'ssh_config'), '', 'utf8');
    fs.writeFileSync(path.join(tempSecretsDir, 'gitconfig'), '', 'utf8');

    const effectiveMode =
      mode ?? (filename === 'Jenkinsfile.superapp-release-build' ? 'release' : 'debug');
    const res = spawnSync('node', [scriptPath, tempSecretsDir, effectiveMode], {
      cwd: tempSecretsDir,
      encoding: 'utf8',
    });

    const sshPath = path.join(tempSecretsDir, 'ssh_config');
    const gitPath = path.join(tempSecretsDir, 'gitconfig');
    return {
      status: res.status,
      stdout: res.stdout || '',
      stderr: res.stderr || '',
      sshConfig: fs.existsSync(sshPath) ? fs.readFileSync(sshPath, 'utf8') : '',
      gitConfig: fs.existsSync(gitPath) ? fs.readFileSync(gitPath, 'utf8') : '',
      files: fs.readdirSync(tempSecretsDir),
    };
  } finally {
    removeDirSafe(tempSecretsDir);
  }
}
