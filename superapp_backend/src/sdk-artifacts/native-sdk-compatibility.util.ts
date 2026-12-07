import type { EntryDetection, ScannedNativeSdkResult } from './artifact-scanner.service';

export interface NativeSdkCompatibilityCheckItem {
  code: string;
  passed: boolean;
  platform: 'ANDROID' | 'IOS';
  title: string;
  message: string;
  suggestion?: string;
}

export interface NativeSdkCompatibilityResult {
  compatible: boolean;
  checks: NativeSdkCompatibilityCheckItem[];
  message?: string;
}

export interface NativeSdkHostTargets {
  minSdkVersion: number;
  targetSdkVersion: number;
  minIosVersion: string;
}

/**
 * Default host targets matching super-app:
 * - Android minSdk = 24, compileSdk/targetSdk = 36 (fsa-superapp-miniapp-native-sdk/android/build.gradle.kts)
 * - iOS IPHONEOS_DEPLOYMENT_TARGET = 13.0 (ios/Runner.xcodeproj/project.pbxproj)
 */
export function getHostNativeSdkTargets(): NativeSdkHostTargets {
  const minSdkEnv = Number(process.env.SUPERAPP_HOST_MIN_SDK);
  const targetSdkEnv = Number(process.env.SUPERAPP_HOST_TARGET_SDK);
  return {
    minSdkVersion: Number.isFinite(minSdkEnv) && minSdkEnv > 0 ? minSdkEnv : 24,
    targetSdkVersion:
      Number.isFinite(targetSdkEnv) && targetSdkEnv > 0 ? targetSdkEnv : 36,
    minIosVersion: process.env.SUPERAPP_HOST_MIN_IOS?.trim() || '13.0',
  };
}

const RESERVED_ANDROID_PACKAGES = new Set([
  'com.example.mobile_super_app',
  'fsasuperappdev.fsa.gov.kh',
  'com.fsasuperapp.miniapp.native_sdk',
]);

const RESERVED_IOS_MODULES = new Set([
  'runner',
  'fsa_superapp_miniapp_native_sdk',
  'fsasuperappminiappnativesdk',
]);

function parseNumericVersionTuple(raw: string): number[] | null {
  const cleaned = raw.trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+)*$/.test(cleaned)) return null;
  return cleaned.split('.').map((part) => Number(part));
}

/** Returns > 0 if a > b, < 0 if a < b, 0 if equal, or null if either is unparseable. */
export function compareIosVersions(a: string, b: string): number | null {
  const va = parseNumericVersionTuple(a);
  const vb = parseNumericVersionTuple(b);
  if (!va || !vb) return null;
  const len = Math.max(va.length, vb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (va[i] ?? 0) - (vb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export interface NativeSdkCompatibilityInput {
  platform?: 'ANDROID' | 'IOS';
  androidPackageName?: string;
  androidMinSdkVersion?: number;
  minSdkVersion?: number;
  androidEntryDetection?: EntryDetection;
  iosModuleName?: string;
  iosMinVersion?: string;
  minIosVersion?: string;
  iosEntryDetection?: EntryDetection;
}

/**
 * Checks whether an uploaded or configured Native SDK (.aar / .xcframework)
 * is compatible with the SuperApp host's Android minSdk, iOS deployment target,
 * and reserved package/module names.
 */
export function checkNativeSdkCompatibility(
  input: NativeSdkCompatibilityInput | ScannedNativeSdkResult,
  hostTargets: NativeSdkHostTargets = getHostNativeSdkTargets(),
): NativeSdkCompatibilityResult {
  const checks: NativeSdkCompatibilityCheckItem[] = [];
  const raw = input as NativeSdkCompatibilityInput;
  const platform = raw.platform;

  const androidMinSdk = raw.minSdkVersion ?? raw.androidMinSdkVersion;
  const androidPkg = raw.androidPackageName?.trim();
  const iosMin = raw.minIosVersion?.trim() || raw.iosMinVersion?.trim();
  const iosMod = raw.iosModuleName?.trim();

  const checkAndroid = platform ? platform === 'ANDROID' : Boolean(androidMinSdk !== undefined || androidPkg || raw.androidEntryDetection);
  const checkIos = platform ? platform === 'IOS' : Boolean(iosMin || iosMod || raw.iosEntryDetection);

  if (checkAndroid) {
    if (androidMinSdk !== undefined && Number.isFinite(androidMinSdk)) {
      const passed = androidMinSdk <= hostTargets.minSdkVersion;
      checks.push({
        code: 'ANDROID_MIN_SDK',
        platform: 'ANDROID',
        passed,
        title: 'Android minSdkVersion',
        message: passed
          ? `AAR minSdkVersion (${androidMinSdk}) is compatible with SuperApp host minSdk (${hostTargets.minSdkVersion}).`
          : `AAR requires minSdkVersion ${androidMinSdk}, which is higher than SuperApp host minSdk (${hostTargets.minSdkVersion}).`,
        ...(passed
          ? {}
          : {
              suggestion: `Lower minSdkVersion in your Android module build.gradle to <= ${hostTargets.minSdkVersion} so Gradle manifest merger can include it.`,
            }),
      });
    }

    if (androidPkg) {
      const reserved = RESERVED_ANDROID_PACKAGES.has(androidPkg.toLowerCase());
      checks.push({
        code: 'ANDROID_PACKAGE_CONFLICT',
        platform: 'ANDROID',
        passed: !reserved,
        title: 'Android Package Namespace',
        message: reserved
          ? `Android package "${androidPkg}" conflicts with the SuperApp host or SDK namespace.`
          : `Android package "${androidPkg}" does not conflict with SuperApp host namespaces.`,
        ...(reserved
          ? {
              suggestion:
                'Use your own organization reverse-DNS package name (e.g. com.yourorg.miniapp).',
            }
          : {}),
      });
    }

    if (raw.androidEntryDetection) {
      const passed = raw.androidEntryDetection !== 'none';
      checks.push({
        code: 'ANDROID_ENTRY_CONTRACT',
        platform: 'ANDROID',
        passed,
        title: 'Android Entry Contract',
        message:
          raw.androidEntryDetection === 'contract'
            ? 'Detected class implementing FSAMiniAppNativeEntry.'
            : raw.androidEntryDetection === 'guess'
            ? 'Candidate Android entry class inferred by name; verify androidObjectName.'
            : 'No class implementing FSAMiniAppNativeEntry was detected in classes.jar.',
        ...(passed
          ? {}
          : {
              suggestion:
                'Ensure your AAR exposes a Kotlin object implementing FSAMiniAppNativeEntry and set androidObjectName.',
            }),
      });
    }
  }

  if (checkIos) {
    if (iosMin) {
      const cmp = compareIosVersions(iosMin, hostTargets.minIosVersion);
      if (cmp !== null) {
        const passed = cmp <= 0;
        checks.push({
          code: 'IOS_MIN_OS',
          platform: 'IOS',
          passed,
          title: 'iOS Deployment Target',
          message: passed
            ? `XCFramework MinimumOSVersion (${iosMin}) is compatible with SuperApp host iOS ${hostTargets.minIosVersion}.`
            : `XCFramework requires iOS ${iosMin}, which is higher than SuperApp host deployment target (${hostTargets.minIosVersion}).`,
          ...(passed
            ? {}
            : {
                suggestion: `Lower IPHONEOS_DEPLOYMENT_TARGET (MinimumOSVersion) in Xcode to <= ${hostTargets.minIosVersion}.`,
              }),
        });
      }
    }

    if (iosMod) {
      const reserved = RESERVED_IOS_MODULES.has(iosMod.toLowerCase());
      checks.push({
        code: 'IOS_MODULE_CONFLICT',
        platform: 'IOS',
        passed: !reserved,
        title: 'iOS Module Namespace',
        message: reserved
          ? `iOS module "${iosMod}" conflicts with the SuperApp host or SDK module name.`
          : `iOS module "${iosMod}" does not conflict with SuperApp host modules.`,
        ...(reserved
          ? {
              suggestion:
                'Rename your XCFramework module to a unique product module name.',
            }
          : {}),
      });
    }

    if (raw.iosEntryDetection) {
      const passed = raw.iosEntryDetection !== 'none';
      checks.push({
        code: 'IOS_ENTRY_CONTRACT',
        platform: 'IOS',
        passed,
        title: 'iOS Entry Contract',
        message:
          raw.iosEntryDetection === 'contract'
            ? 'Detected Swift type conforming to FSAMiniAppNativeProtocol.'
            : raw.iosEntryDetection === 'guess'
            ? 'Candidate Swift entry type inferred by name; verify iosTypeName.'
            : 'No Swift type conforming to FSAMiniAppNativeProtocol was detected in the XCFramework.',
        ...(passed
          ? {}
          : {
              suggestion:
                'Ensure your XCFramework exposes a public Swift class/struct conforming to FSAMiniAppNativeProtocol and set iosTypeName.',
            }),
      });
    }
  }

  const blockingFailures = checks.filter(
    (c) =>
      !c.passed &&
      c.code !== 'ANDROID_ENTRY_CONTRACT' &&
      c.code !== 'IOS_ENTRY_CONTRACT',
  );
  const compatible = blockingFailures.length === 0;
  const message = compatible
    ? undefined
    : blockingFailures.map((f) => f.message).join(' ');

  return {
    compatible,
    checks,
    ...(message ? { message } : {}),
  };
}
