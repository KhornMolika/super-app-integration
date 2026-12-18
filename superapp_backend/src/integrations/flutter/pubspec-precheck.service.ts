import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as child_process from 'child_process';
import { promisify } from 'util';
import AdmZip from 'adm-zip';
import * as YAML from 'yaml';
import { PubspecInjectorService } from './pubspec-injector.service';
import { PrecheckConflictDto } from './dto/pubspec-injector.dto';
import { normalizeVersionConstraint } from './miniapp-dependency.util';
import {
  parsePubRegistryAuthFailure,
  type PubRegistryAuthFailure,
} from '../../common/utils/pub-registry-auth.util';

export interface PrecheckConflictResult {
  compatible: boolean;
  packageName: string;
  isPendingPublication?: boolean;
  directConflicts: string[];
  transitiveBumps: Array<{
    package: string;
    oldVersion?: string;
    newVersion: string;
  }>;
  newPackages: Array<{ package: string; version: string }>;
  message: string;
  rawOutput: string;
}

export interface HostDryRunResult {
  executed: boolean;
  compatible: boolean;
  stage?: 'pub_get' | 'analyze';
  failureKind?:
    | 'registry_auth'
    | 'platform_registry'
    | 'compatibility'
    | 'compile';
  message: string;
  rawOutput?: string;
  /** Short, actionable incompatibility lines (why it failed). */
  conflicts?: string[];
  /** Dependency/package names involved in the incompatibility. */
  offendingPackages?: string[];
  /** Diagnostic lines for non-conflict platform failures. */
  diagnostics?: string[];
  registryAuth?: PubRegistryAuthFailure;
  /** SuperApp host constraints for conflicting packages, e.g. csslib: ^0.14.0 */
  hostConstraints?: Record<string, string>;
}

function readDependencyConstraints(node: any): Record<string, string> {
  const constraints: Record<string, string> = {};
  if (!node || !Array.isArray(node.items)) return constraints;
  for (const item of node.items) {
    const key = String(item?.key?.value ?? item?.key ?? '').trim();
    if (!key) continue;
    const raw = item.value as any;
    const value =
      raw && typeof raw.toJSON === 'function'
        ? raw.toJSON()
        : raw && typeof raw === 'object' && 'value' in raw
          ? raw.value
          : raw;
    if (typeof value === 'string' && value.trim()) {
      constraints[key] = value.trim();
    } else if (value && typeof value === 'object') {
      if (typeof value.version === 'string' && value.version.trim()) {
        constraints[key] = value.version.trim();
      } else if (typeof value.path === 'string' && value.path.trim()) {
        constraints[key] = `path: ${value.path.trim()}`;
      }
    }
  }
  return constraints;
}

function extractHostConstraintFromConflicts(
  rawOutput: string,
  hostPackageName: string,
  pkg: string,
): string | undefined {
  const escapedPkg = pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedHost = (hostPackageName || 'mobile_super_app').replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&',
  );
  const hostNames = `${escapedHost}|mobile_super_app|super[-_ ]?app|superapp|host`;
  for (const line of String(rawOutput || '').split(/\r?\n/)) {
    const match = line.match(
      new RegExp(
        `(?:${hostNames})[^\\n]*?(?:depends on|requires)\\s+(?:both\\s+)?${escapedPkg}\\s+([^\\s,;)]+)`,
        'i',
      ),
    );
    if (match?.[1]) return match[1].trim();
  }
  return undefined;
}

const execFileAsync = promisify(child_process.execFile);

function uniqueLines(lines: string[], max = 5): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || seen.has(line)) continue;
    seen.add(line);
    out.push(line);
    if (out.length >= max) break;
  }
  return out;
}

function dependencyNamesFrom(text: string, rootPackage: string): string[] {
  const stop = new Set([
    'both', 'version', 'solving', 'failed', 'sdk', 'the', 'and', 'because',
    'depends', 'on', 'requires', 'current', 'constraint', 'dart', 'flutter',
    'host', 'superapp', 'super', 'app', 'package', 'packages', 'platform',
  ]);
  const names = new Set<string>();
  const add = (name: string) => {
    const n = String(name || '').trim();
    if (
      /^[a-zA-Z][a-zA-Z0-9_]{1,}$/.test(n) &&
      n !== rootPackage &&
      !stop.has(n.toLowerCase())
    ) {
      names.add(n);
    }
  };
  for (const m of text.matchAll(/(?:depends on|requires)\s+(?:both\s+)?([a-zA-Z][a-zA-Z0-9_]*)/gi)) {
    add(m[1]);
  }
  for (const m of text.matchAll(/hosted\/pub\.dev\/([a-zA-Z0-9_-]+)-([0-9][^/\\\s:]+)/gi)) {
    add(m[1]);
  }
  for (const m of text.matchAll(/\bpackage:([a-zA-Z][a-zA-Z0-9_]*)\//g)) {
    add(m[1]);
  }
  return [...names].slice(0, 8);
}

/** Pulls the "Because X depends on Y ... version solving failed" lines out of pub output. */
export function parsePubGetIncompatibility(
  rawOutput: string,
  rootPackage = '',
): { conflicts: string[]; packages: string[] } {
  const lines = String(rawOutput || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const picked: string[] = [];
  for (const line of lines) {
    if (/^Because\s+/i.test(line) ||
        /^So, because\s+/i.test(line) ||
        /^And because\s+/i.test(line) ||
        /^Thus,\s+/i.test(line) ||
        /requires SDK version/i.test(line) ||
        /version solving failed/i.test(line) ||
        /could not find package/i.test(line)) {
      picked.push(line);
    } else if (/^pub get failed\s*\(\d+;/i.test(line)) {
      const inner = line.replace(/^pub get failed\s*\(\d+;\s*/i, '').replace(/\)\s*$/, '');
      if (/because|failed|requires|version/i.test(inner)) picked.push(inner);
    }
  }
  const conflicts = uniqueLines(picked, 5);
  return {
    conflicts,
    packages: dependencyNamesFrom(conflicts.join('\n'), rootPackage),
  };
}

/** Pulls compiler error lines and the packages they come from. */
export function parseAnalyzeIncompatibility(
  rawOutput: string,
  rootPackage = '',
): { conflicts: string[]; packages: string[] } {
  const lines = String(rawOutput || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const errorLines = lines.filter(
    (l) => /\berror\b/i.test(l) && !/^Failed to update packages/i.test(l),
  );
  const conflicts = uniqueLines(errorLines, 6);
  const packages = dependencyNamesFrom([...errorLines, ...lines].join('\n'), rootPackage);
  return { conflicts, packages };
}

@Injectable()
export class PubspecPrecheckService {
  private readonly logger = new Logger(PubspecPrecheckService.name);
  private simulationLock: Promise<void> = Promise.resolve();

  constructor(
    private readonly configService: ConfigService,
    private readonly pubspecService: PubspecInjectorService,
  ) {}

  /**
   * Returns current root dependencies and version constraints pinned by the SuperApp container.
   */
  getPackageConstraints(): Record<string, string> {
    const constraints: Record<string, string> = {};
    try {
      const pubspecPath = this.pubspecService.getPubspecPath();
      if (!pubspecPath || !fs.existsSync(pubspecPath)) {
        return constraints;
      }

      const { document } = this.pubspecService.readPubspecDocument();
      const deps = document.get('dependencies') as YAML.YAMLMap | null;

      if (deps && deps.items) {
        for (const item of deps.items) {
          const key = String((item.key as any)?.value ?? item.key);
          const rawVal = item.value as any;
          const val =
            rawVal && typeof rawVal.toJSON === 'function'
              ? rawVal.toJSON()
              : rawVal && 'value' in rawVal
                ? rawVal.value
                : rawVal;
          if (typeof val === 'string') {
            constraints[key] = val;
          } else if (val && typeof val === 'object') {
            try {
              constraints[key] = JSON.stringify(val);
            } catch (_) {
              constraints[key] = 'configured';
            }
          }
        }
      }
    } catch (err: any) {
      this.logger.warn(`Could not read package constraints: ${err.message}`);
    }

    return constraints;
  }

  /**
   * Simulates candidate dependency injection and runs a non-destructive dry-run conflict check.
   */
  async simulateCandidate(
    dto: PrecheckConflictDto,
  ): Promise<PrecheckConflictResult> {
    const {
      packageName,
      gitUrl,
      ref,
      path: localPath,
      version,
      isHosted,
      hostedUrl,
    } = dto;

    if (!packageName) {
      throw new BadRequestException(
        'Package name is required for pre-check simulation',
      );
    }

    // 1. Direct name collision check with base framework packages
    const CORE_PACKAGES = new Set([
      'flutter',
      'flutter_test',
      'cupertino_icons',
      'get',
      'webview_flutter',
      'http',
      'geolocator',
      'image_picker',
      'local_auth',
      'url_launcher',
      'webview_flutter_web',
      'dps_core_package',
      'superapp_core',
    ]);

    if (CORE_PACKAGES.has(packageName)) {
      return {
        compatible: false,
        packageName,
        directConflicts: [
          `Package name "${packageName}" conflicts directly with a reserved SuperApp core framework package.`,
        ],
        transitiveBumps: [],
        newPackages: [],
        message: `Package name "${packageName}" conflicts directly with SuperApp core container.`,
        rawOutput: `Reserved core framework package conflict: ${packageName}`,
      };
    }

    // Acquire simulation lock to avoid concurrent pubspec modifications
    let releaseLock: () => void = () => {};
    const lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const currentLock = this.simulationLock;
    this.simulationLock = this.simulationLock.then(() => lockPromise);
    await currentLock;

    const pubspecPath = this.pubspecService.getPubspecPath();
    if (!pubspecPath || !fs.existsSync(pubspecPath)) {
      releaseLock();
      return {
        compatible: true,
        packageName,
        directConflicts: [],
        transitiveBumps: [],
        newPackages: [],
        message:
          'Pre-check completed (Server running in remote/CI mode without local flutter workspace). Full validation will be executed by Jenkins CI pipeline.',
        rawOutput: 'OK',
      };
    }

    const simBackupPath = `${pubspecPath}.precheck_sim_${Date.now()}`;

    try {
      // 1. Backup original pubspec.yaml
      fs.copyFileSync(pubspecPath, simBackupPath);

      // 2. Compute candidate dependency entry
      let dependencyValue: any;
      if (gitUrl) {
        const gitConfig: Record<string, string> = { url: gitUrl };
        if (ref) gitConfig.ref = ref;
        if (localPath) gitConfig.path = localPath;
        dependencyValue = { git: gitConfig };
      } else if (isHosted) {
        const nexusPubGroup =
          hostedUrl ||
          `${(this.configService.get<string>('NEXUS_BASE_URL') || 'http://localhost:8081').replace(/\/+$/, '')}/repository/pub-group`;
        dependencyValue = {
          hosted: {
            name: packageName,
            url: nexusPubGroup,
          },
          version: normalizeVersionConstraint(version),
        };
      } else if (localPath) {
        dependencyValue = { path: localPath };
      } else {
        const workspaceMap = this.pubspecService.discoverWorkspacePackages();
        if (workspaceMap.has(packageName)) {
          dependencyValue = { path: workspaceMap.get(packageName) };
        } else {
          dependencyValue = normalizeVersionConstraint(version);
        }
      }

      // 3. Inject candidate into pubspec.yaml AST temporarily
      const rawContent = fs.readFileSync(pubspecPath, 'utf-8');
      const doc = YAML.parseDocument(rawContent);
      let dependenciesNode = doc.get('dependencies') as YAML.YAMLMap | null;
      if (!dependenciesNode) {
        doc.set('dependencies', new YAML.YAMLMap());
        dependenciesNode = doc.get('dependencies') as YAML.YAMLMap;
      }
      dependenciesNode.set(packageName, dependencyValue);
      fs.writeFileSync(pubspecPath, doc.toString(), 'utf-8');

      // 4. Run `flutter pub get --dry-run` with deploy key support
      const validation = await this.pubspecService.validateDependencies({
        dryRun: true,
        deployKey: dto.deployKey,
      });

      // 5. Parse output for transitive bumps and new packages
      const transitiveBumps: Array<{
        package: string;
        oldVersion?: string;
        newVersion: string;
      }> = [];
      const newPackages: Array<{ package: string; version: string }> = [];

      const fullOutput = `${validation.stdout}\n${validation.stderr}`;
      const lines = fullOutput.split('\n');

      for (const line of lines) {
        const trimmed = line.trim();
        // Match newly added packages: "+ <package> <version>"
        const addMatch = trimmed.match(
          /^\+\s+([a-zA-Z0-9_-]+)\s+([0-9a-zA-Z.+_-]+)/,
        );
        if (addMatch && addMatch[1] !== packageName) {
          newPackages.push({ package: addMatch[1], version: addMatch[2] });
        }

        // Match version bumps: "~ <package> <oldVersion> (was ...) -> <newVersion>" or similar
        const bumpMatch = trimmed.match(
          /^~\s+([a-zA-Z0-9_-]+)\s+([0-9a-zA-Z.+_-]+)/,
        );
        if (bumpMatch) {
          transitiveBumps.push({
            package: bumpMatch[1],
            newVersion: bumpMatch[2],
          });
        }
      }

      const compatible = validation.success;
      const rawOut = validation.stderr || validation.stdout || '';
      const isSshKeyDenied =
        !compatible &&
        (rawOut.includes('Permission denied (publickey)') ||
          rawOut.includes('Could not read from remote repository'));
      const isUnpublishedInNexus =
        !compatible &&
        (rawOut.includes(`could not find package ${packageName}`) ||
          rawOut.includes(
            `which doesn't exist (could not find package ${packageName}`,
          ));

      let finalMessage = compatible
        ? `Package "${packageName}" is fully compatible with SuperApp container (0 version conflicts).`
        : `Dependency conflict detected for "${packageName}".`;

      const conflicts = [...(validation.conflicts || [])];

      if (isSshKeyDenied) {
        finalMessage = `Git authentication failed for "${dto.gitUrl || packageName}". Deploy Key is not yet authorized in repository.`;
        conflicts.unshift(
          `🔑 SSH Deploy Key Not Authorized: Git returned "Permission denied (publickey)". Please copy the Public Deploy Key displayed in the portal above and add it to your GitHub/GitLab repository settings under Deploy Keys (Read-only), then click Pre-check Conflicts again.`,
        );
      } else if (isUnpublishedInNexus) {
        finalMessage = `Package "${packageName}" is pending review and has not yet been published to Nexus. It will be published automatically upon approval.`;
        conflicts.unshift(
          `ℹ️ Pending Registry Publication: "${packageName}" is not yet published in Nexus (Status: PENDING Approval). Direct HTTP resolution will succeed automatically once published during review approval.`,
        );
      }

      return {
        compatible,
        packageName,
        isPendingPublication: isUnpublishedInNexus,
        directConflicts: conflicts,
        transitiveBumps,
        newPackages,
        message: finalMessage,
        rawOutput: validation.stderr || validation.stdout,
      };
    } finally {
      // 6. Restore original pubspec.yaml unconditionally
      if (fs.existsSync(simBackupPath)) {
        try {
          fs.copyFileSync(simBackupPath, pubspecPath);
          fs.unlinkSync(simBackupPath);
        } catch (err: any) {
          this.logger.error(
            `Failed to restore simulated pubspec backup: ${err.message}`,
          );
        }
      }
      releaseLock();
    }
  }

  /**
   * Extracts a Flutter package zip into an isolated temp directory, merges it
   * into a temporary copy of the SuperApp host pubspec.yaml, and runs
   * `flutter pub get` + `dart analyze` so transitive dependency or compile errors
   * (e.g., flutter_html / csslib mismatches) are caught before Jenkins release assembly.
   */
  async runHostDryRunForArchive(
    archiveBuffer: Buffer,
    expectedPackageName?: string,
    options: { pubGetTimeoutMs?: number; bundleTimeoutMs?: number } = {},
  ): Promise<HostDryRunResult> {
    const pubGetTimeoutMs = options.pubGetTimeoutMs ?? 90000;
    const bundleTimeoutMs = options.bundleTimeoutMs ?? 90000;
    const hostPubspecPath = this.pubspecService.getPubspecPath();
    if (!hostPubspecPath || !fs.existsSync(hostPubspecPath)) {
      return {
        executed: false,
        compatible: true,
        message: 'Host dry-run skipped: super-app pubspec.yaml is not present on this server.',
      };
    }

    const flutterBin = process.platform === 'win32' ? 'flutter.bat' : 'flutter';
    const dartBin = process.platform === 'win32' ? 'dart.bat' : 'dart';
    const useShell = process.platform === 'win32';

    try {
      await execFileAsync(flutterBin, ['--version'], {
        timeout: 15000,
        windowsHide: true,
        shell: useShell,
      });
    } catch {
      return {
        executed: false,
        compatible: true,
        message: 'Host dry-run skipped: Flutter SDK CLI is not available on this server.',
      };
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'superapp-dryrun-'));
    const pkgDir = path.join(tmpRoot, 'miniapp');
    const hostDir = path.join(tmpRoot, 'host');

    try {
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.mkdirSync(hostDir, { recursive: true });

      const zip = new AdmZip(archiveBuffer);
      zip.extractAllTo(pkgDir, true);

      // Locate package root (either at root or one subfolder deep)
      let packageRoot = pkgDir;
      if (!fs.existsSync(path.join(packageRoot, 'pubspec.yaml'))) {
        const subdirs = fs
          .readdirSync(pkgDir, { withFileTypes: true })
          .filter((d) => d.isDirectory() && !d.name.startsWith('__MACOSX'));
        const found = subdirs.find((d) =>
          fs.existsSync(path.join(pkgDir, d.name, 'pubspec.yaml')),
        );
        if (found) {
          packageRoot = path.join(pkgDir, found.name);
        }
      }

      const miniPubspecFile = path.join(packageRoot, 'pubspec.yaml');
      if (!fs.existsSync(miniPubspecFile)) {
        return {
          executed: false,
          compatible: true,
          message: 'Host dry-run skipped: no pubspec.yaml found in archive.',
        };
      }

      const miniDoc = YAML.parseDocument(fs.readFileSync(miniPubspecFile, 'utf-8'));
      const pkgName = String(miniDoc.get('name') || expectedPackageName || '').trim();
      if (!pkgName) {
        return {
          executed: false,
          compatible: true,
          message: 'Host dry-run skipped: package name missing in pubspec.yaml.',
        };
      }

      // Build isolated copy of host pubspec.yaml with path dependencies resolved to real super-app dir
      const realHostRoot = path.dirname(hostPubspecPath);
      const hostDoc = YAML.parseDocument(fs.readFileSync(hostPubspecPath, 'utf-8'));

      const rewritePathDeps = (mapNode: YAML.YAMLMap | null) => {
        if (!mapNode || !mapNode.items) return;
        for (const item of mapNode.items) {
          const val = item.value as any;
          if (val && typeof val.get === 'function') {
            const rel = val.get('path');
            if (typeof rel === 'string' && !path.isAbsolute(rel)) {
              val.set('path', path.resolve(realHostRoot, rel).replace(/\\/g, '/'));
            }
          }
        }
      };

      const deps = hostDoc.get('dependencies') as YAML.YAMLMap | null;
      const overrides = hostDoc.get('dependency_overrides') as YAML.YAMLMap | null;
      const hostPackageName = String(hostDoc.get('name') || 'mobile_super_app');
      const hostConstraintMap = {
        ...readDependencyConstraints(deps),
        ...readDependencyConstraints(overrides),
      };
      rewritePathDeps(deps);
      rewritePathDeps(overrides);

      // Keep the isolated host copy environment-aware: rewrite hosted package
      // URLs to the currently configured pub gateway so a stale office IP in a
      // generated pubspec.yaml cannot break dependency resolution.
      // On a local/LAN dev environment the backend process can use the local
      // HTTP Nexus group directly; the HTTPS LAN proxy certificate is trusted
      // by the Jenkins Flutter container, not necessarily by the host Flutter
      // SDK running this dry-run.
      const configuredPubGateway = String(
        this.configService.get<string>('SUPER_APP_PUB_URL') || '',
      )
        .trim()
        .replace(/\/+$/, '');
      const nexusPubGroup = String(
        this.configService.get<string>('NEXUS_PUB_GROUP_URL') || '',
      )
        .trim()
        .replace(/\/+$/, '');
      const configuredIsLan =
        /^https?:\/\/(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(
          configuredPubGateway,
        );
      const explicitDryRunGateway = String(
        process.env.HOST_DRY_RUN_PUB_URL || '',
      )
        .trim()
        .replace(/\/+$/, '');
      const dryRunGateway =
        explicitDryRunGateway ||
        (configuredIsLan && nexusPubGroup ? nexusPubGroup : configuredPubGateway);
      const rewriteHostedUrls = (mapNode: YAML.YAMLMap | null) => {
        if (!mapNode || !mapNode.items || !dryRunGateway) return;
        if (!/^https?:\/\/[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._~%/-]*)?$/.test(dryRunGateway)) {
          return;
        }
        for (const item of mapNode.items) {
          const val = item.value as any;
          if (val && typeof val.get === 'function') {
            const hosted = val.get('hosted');
            if (hosted && typeof hosted.get === 'function' && typeof hosted.set === 'function') {
              hosted.set('url', dryRunGateway);
            }
          }
        }
      };
      rewriteHostedUrls(deps);
      rewriteHostedUrls(overrides);

      let targetDeps = deps;
      if (!targetDeps) {
        targetDeps = new YAML.YAMLMap();
        hostDoc.set('dependencies', targetDeps);
      }
      targetDeps.set(pkgName, { path: packageRoot.replace(/\\/g, '/') });

      fs.writeFileSync(path.join(hostDir, 'pubspec.yaml'), hostDoc.toString(), 'utf-8');

      // 1. Run `flutter pub get` in isolated temp host.
      // The developer machine / backend process often relies on a saved pub
      // token that references FSA_PUB_TOKEN. Jenkins exports it from
      // CALLBACK_TOKEN; the backend host dry-run must provide the same secret
      // so dependency resolution is not misreported as a host conflict.
      const pubToken = String(
        process.env.FSA_PUB_TOKEN ||
          this.configService.get<string>('RELEASE_CALLBACK_TOKEN') ||
          '',
      ).trim();
      try {
        await execFileAsync(flutterBin, ['pub', 'get'], {
          cwd: hostDir,
          timeout: pubGetTimeoutMs,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
          shell: useShell,
          env: {
            ...process.env,
            ...(pubToken ? { FSA_PUB_TOKEN: pubToken } : {}),
          },
        });
      } catch (err: any) {
        const rawOut = `${err.stdout || ''}\n${err.stderr || ''}`.trim();
        const snippet = rawOut.split('\n').slice(-8).join(' | ');
        const registryAuth = parsePubRegistryAuthFailure(rawOut);
        if (registryAuth) {
          const registryNote = registryAuth.registryUrl
            ? ` for "${registryAuth.registryUrl}"`
            : '';
          return {
            executed: true,
            compatible: false,
            stage: 'pub_get',
            failureKind: 'registry_auth',
            message:
              `Dependency resolution could not run because the scan runner is missing environment variable "${registryAuth.envVar}"${registryNote}. ` +
              'This is a scan environment configuration problem, not a dependency conflict or a defect in the MiniApp.',
            rawOutput: rawOut,
            conflicts: [],
            offendingPackages: [],
            diagnostics: registryAuth.diagnostics,
            registryAuth,
          };
        }
        const platformRegistryError =
          /Got TLS error|TLS error|HandshakeException|CERTIFICATE_VERIFY_FAILED|Got socket error|SocketException|Failed host lookup|Connection refused|Connection timed out|timed out|Permission denied \(publickey\)|Could not read from remote/i.test(
            rawOut,
          );
        if (platformRegistryError) {
          const rawLines = rawOut
            .split(/\r?\n/)
            .map((line) => line.replace(/\s+/g, ' ').trim())
            .filter(Boolean);
          const packageNameMatch = rawOut.match(
            /(?:trying to find package|package)\s+([A-Za-z][A-Za-z0-9_]*)/i,
          );
          const registryMatch = rawOut.match(
            /(?:at|to)\s+(https?:\/\/[^\s)'"]+)/i,
          );
          const affectedPackage = packageNameMatch?.[1] || pkgName;
          const registryUrl = registryMatch?.[1]?.replace(/[.,;]+$/, '');
          const reasonLine =
            rawLines.find((line) =>
              /TLS error|socket error|Handshake|CERTIFICATE|Permission denied|Could not read|timed out/i.test(
                line,
              ),
            ) ||
            rawLines[rawLines.length - 1] ||
            'Registry access failed';
          const diagnostics = [
            `The scan runner could not reach the package registry${registryUrl ? ` at ${registryUrl}` : ''} while resolving "${affectedPackage}".`,
            `Flutter/Dart error: ${reasonLine}`,
            'No MiniApp dependency conflict was identified. This is a platform/scan-runner registry access or TLS trust problem.',
          ];
          return {
            executed: true,
            compatible: false,
            stage: 'pub_get',
            failureKind: 'platform_registry',
            message:
              `Host compatibility check could not run because the scan runner could not access the package registry while resolving "${affectedPackage}".`,
            rawOutput: rawOut,
            conflicts: [],
            offendingPackages: [],
            diagnostics,
          };
        }
        const parsed = parsePubGetIncompatibility(rawOut, pkgName);
        const hostConstraints: Record<string, string> = {};
        for (const dep of parsed.packages) {
          const target =
            hostConstraintMap[dep] ||
            extractHostConstraintFromConflicts(rawOut, hostPackageName, dep);
          if (target) hostConstraints[dep] = target;
        }
        const packageNote = parsed.packages.length
          ? ` Conflicting packages: ${parsed.packages.join(', ')}.`
          : '';
        const reason = parsed.conflicts.length
          ? parsed.conflicts.join(' | ')
          : snippet || err.message;
        return {
          executed: true,
          compatible: false,
          stage: 'pub_get',
          failureKind: 'compatibility',
          message:
            `Dependency resolution failed for MiniApp "${pkgName}" when merged with SuperApp host.${packageNote} ` +
            `Reason: ${reason}`,
          rawOutput: rawOut,
          conflicts: parsed.conflicts,
          offendingPackages: parsed.packages,
          diagnostics: parsed.conflicts.length ? parsed.conflicts : [reason],
          hostConstraints,
        };
      }

      // 2. Create a minimal entrypoint importing the mini-app and run `flutter build bundle --no-pub`
      //    so Dart kernel compilation catches transitive pub dependency errors (e.g. flutter_html/csslib).
      const hostLibDir = path.join(hostDir, 'lib');
      fs.mkdirSync(hostLibDir, { recursive: true });
      const pkgLibDir = path.join(packageRoot, 'lib');
      let entryImport = `package:${pkgName}/${pkgName}.dart`;
      if (fs.existsSync(pkgLibDir)) {
        const dartFiles = fs
          .readdirSync(pkgLibDir)
          .filter((f) => f.endsWith('.dart'))
          .sort();
        if (dartFiles.includes(`${pkgName}.dart`)) {
          entryImport = `package:${pkgName}/${pkgName}.dart`;
        } else if (dartFiles.includes('main.dart')) {
          entryImport = `package:${pkgName}/main.dart`;
        } else if (dartFiles.length > 0) {
          entryImport = `package:${pkgName}/${dartFiles[0]}`;
        }
      }
      fs.writeFileSync(
        path.join(hostLibDir, 'main.dart'),
        `// ignore_for_file: unused_import\nimport '${entryImport}';\nvoid main() {}\n`,
        'utf-8',
      );

      try {
        await execFileAsync(flutterBin, ['build', 'bundle', '--no-pub'], {
          cwd: hostDir,
          timeout: bundleTimeoutMs,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
          shell: useShell,
        });
      } catch (err: any) {
        const rawOut = `${err.stdout || ''}\n${err.stderr || ''}`.trim();
        const parsed = parseAnalyzeIncompatibility(rawOut, pkgName);
        const errorLines = parsed.conflicts.join('\n');
        const pkgMatch = rawOut.match(/hosted\/pub\.dev\/([a-zA-Z0-9_-]+)-([0-9][^/\\]+)/);
        const offendingPkg = pkgMatch ? `${pkgMatch[1]} (${pkgMatch[2]})` : null;
        const packageNote = parsed.packages.length
          ? ` Affected packages: ${parsed.packages.join(', ')}.`
          : '';
        const fixHint = offendingPkg
          ? `Responsible: MiniApp Developer — your package "${pkgName}" pulls in incompatible transitive package "${offendingPkg}". Upgrade or replace "${pkgMatch![1]}" in your pubspec.yaml, verify with "flutter build bundle" locally, and re-upload.`
          : `Responsible: MiniApp Developer — fix the Dart compile errors in "${pkgName}" (or its dependencies), verify with "flutter build bundle" locally, and re-upload.`;
        return {
          executed: true,
          compatible: false,
          stage: 'analyze',
          failureKind: 'compile',
          message: `Compile compatibility check failed for MiniApp "${pkgName}" against SuperApp host.${packageNote} ${fixHint} Errors: ${errorLines || rawOut.split('\n').slice(-8).join('\n') || err.message}`,
          rawOutput: rawOut,
          conflicts: parsed.conflicts,
          offendingPackages: parsed.packages,
        };
      }

      return {
        executed: true,
        compatible: true,
        message: `Compatible with SuperApp host: MiniApp "${pkgName}" resolved all dependencies and compiled cleanly.`,
      };
    } finally {
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {
        // best-effort temp cleanup
      }
    }
  }
}
