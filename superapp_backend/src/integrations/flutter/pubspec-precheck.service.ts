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
  message: string;
  rawOutput?: string;
}

const execFileAsync = promisify(child_process.execFile);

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
          const key = String(item.key);
          const val = item.value;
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
  ): Promise<HostDryRunResult> {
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

    try {
      await execFileAsync(flutterBin, ['--version'], {
        timeout: 15000,
        windowsHide: true,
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
      rewritePathDeps(deps);
      rewritePathDeps(overrides);

      let targetDeps = deps;
      if (!targetDeps) {
        targetDeps = new YAML.YAMLMap();
        hostDoc.set('dependencies', targetDeps);
      }
      targetDeps.set(pkgName, { path: packageRoot.replace(/\\/g, '/') });

      fs.writeFileSync(path.join(hostDir, 'pubspec.yaml'), hostDoc.toString(), 'utf-8');

      // 1. Run `flutter pub get` in isolated temp host
      try {
        await execFileAsync(flutterBin, ['pub', 'get'], {
          cwd: hostDir,
          timeout: 90000,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
        });
      } catch (err: any) {
        const rawOut = `${err.stdout || ''}\n${err.stderr || ''}`.trim();
        const snippet = rawOut.split('\n').slice(-12).join('\n');
        return {
          executed: true,
          compatible: false,
          stage: 'pub_get',
          message: `Host-merged "flutter pub get" failed for "${pkgName}": ${snippet || err.message}`,
          rawOutput: rawOut,
        };
      }

      // 2. Copy resolved .dart_tool/package_config.json into mini-app and run `dart analyze`
      const hostPkgConfig = path.join(hostDir, '.dart_tool', 'package_config.json');
      if (fs.existsSync(hostPkgConfig)) {
        const miniDartTool = path.join(packageRoot, '.dart_tool');
        fs.mkdirSync(miniDartTool, { recursive: true });
        fs.copyFileSync(hostPkgConfig, path.join(miniDartTool, 'package_config.json'));
      }

      try {
        await execFileAsync(dartBin, ['analyze', '--no-fatal-warnings', '.'], {
          cwd: packageRoot,
          timeout: 90000,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
        });
      } catch (err: any) {
        const rawOut = `${err.stdout || ''}\n${err.stderr || ''}`.trim();
        const errorLines = rawOut
          .split('\n')
          .filter((l) => /\berror\b/i.test(l))
          .slice(0, 8)
          .join('\n');
        return {
          executed: true,
          compatible: false,
          stage: 'analyze',
          message: `Host-merged "dart analyze" failed for "${pkgName}": ${errorLines || rawOut.split('\n').slice(-10).join('\n') || err.message}`,
          rawOutput: rawOut,
        };
      }

      return {
        executed: true,
        compatible: true,
        message: `Host-merged "flutter pub get" and "dart analyze" passed for "${pkgName}".`,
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
