import { parsePubRegistryAuthFailure } from '../../common/utils/pub-registry-auth.util';

export type FailureStage =
  | 'SCAN'
  | 'BUILD'
  | 'HOST_COMPATIBILITY'
  | 'PUBLISH'
  | 'VALIDATION'
  | 'GENERAL';

export type FailureAudience = 'DEVELOPER' | 'PLATFORM';

export interface FailureFix {
  audience: FailureAudience;
  text: string;
}

export interface FailureDiagnosis {
  version: 1;
  code: string;
  stage: FailureStage;
  title: string;
  summary: string;
  causes: string[];
  fixes: FailureFix[];
  technicalDetails?: string;
  action?: { label: string; url?: string };
  occurredAt?: string;
}

export interface FailureDiagnosisInput {
  stage: FailureStage;
  appName?: string;
  version?: string;
  errorMessage?: string;
  buildType?: string;
  detailsUrl?: string;
  offendingPackages?: string[];
  conflicts?: string[];
  occurredAt?: string;
}

const MAX_TECHNICAL_DETAILS = 4000;

function clean(value?: string | null): string {
  return String(value || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function truncate(value: string, max = MAX_TECHNICAL_DETAILS): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function appLabel(input: Pick<FailureDiagnosisInput, 'appName'>): string {
  const raw = String(input.appName || '').trim();
  if (!raw) return 'this MiniApp';
  const display = raw.toLowerCase() === 'superapp' ? 'FSA SuperApp' : raw;
  return `"${display}"`;
}

function versionLabel(input: Pick<FailureDiagnosisInput, 'version'>): string {
  return input.version ? ` (${input.version})` : '';
}

function extractPackage(error: string): string | undefined {
  const explicit = error.match(/trying to find package\s+([A-Za-z0-9_.-]+)/i);
  if (explicit) return explicit[1];
  const pubspec = error.match(/Because\s+([A-Za-z0-9_]+)\s+depends on/i);
  return pubspec?.[1];
}

function extractRegistryHost(error: string): string | undefined {
  const url = error.match(/https?:\/\/[^\s)'",]+/i);
  if (!url) return undefined;
  try {
    return new URL(url[0]).origin;
  } catch {
    return url[0];
  }
}

/**
 * Produces one plain-language explanation for a failed pipeline event. Every
 * delivery channel (in-app, Telegram, email) renders this same object instead
 * of trying to interpret raw Jenkins output independently.
 */
export function buildFailureDiagnosis(
  input: FailureDiagnosisInput,
): FailureDiagnosis {
  const raw = clean(input.errorMessage);
  const app = appLabel(input);
  const ver = versionLabel(input);
  const technicalDetails = raw ? truncate(raw) : undefined;
  const occurredAt = input.occurredAt || new Date().toISOString();
  const action = input.detailsUrl
    ? { label: input.stage === 'BUILD' || input.stage === 'PUBLISH' ? 'View build details' : 'View scan details', url: input.detailsUrl }
    : undefined;
  const base = {
    version: 1 as const,
    technicalDetails,
    action,
    occurredAt,
  };

  const groovyFailure =
    /MultipleCompilationErrorsException|WorkflowScript:|unexpected char:|groovy\.lang|startup failed/i.test(
      raw,
    );

  if (groovyFailure) {
    const isScan = input.stage === 'SCAN';
    return {
      ...base,
      code: isScan ? 'SCAN_PIPELINE_SCRIPT_ERROR' : 'PIPELINE_SCRIPT_ERROR',
      stage: input.stage,
      title: isScan ? 'Security scan could not start' : 'Build pipeline could not start',
      summary: isScan
        ? `The security scan for ${app} stopped before checking the app because the Jenkins pipeline script failed to load.`
        : `The build for ${app} stopped before compiling because the Jenkins pipeline script failed to load.`,
      causes: [
        'The Jenkins pipeline script has a syntax or configuration error.',
        'This is a platform pipeline problem, not a finding or defect in the app.',
      ],
      fixes: [
        {
          audience: 'PLATFORM',
          text: 'Fix the pipeline script in the Jenkins job, then run the job again.',
        },
        {
          audience: 'DEVELOPER',
          text: 'No app change is needed for this failure. Your saved work is safe; wait for the platform fix and retry.',
        },
      ],
    };
  }

  const registryAuth = parsePubRegistryAuthFailure(raw);
  if (registryAuth) {
    const registryLabel = registryAuth.registryUrl
      ? ` for ${registryAuth.registryUrl}`
      : '';
    return {
      ...base,
      code: 'PUB_REGISTRY_AUTH_ERROR',
      stage: input.stage,
      title: 'Package registry credential is missing on the runner',
      summary: `${input.stage === 'SCAN' ? 'The security scan' : 'The build'} for ${app}${ver} could not resolve Flutter packages because the runner is missing environment variable "${registryAuth.envVar}"${registryLabel}.`,
      causes: [
        `The saved pub credential${registryLabel} requires environment variable "${registryAuth.envVar}", but it is not defined in the runner process.`,
        'This is a runner/CI configuration problem, not a dependency conflict or a defect in the MiniApp.',
      ],
      fixes: [
        {
          audience: 'PLATFORM',
          text: `Set "${registryAuth.envVar}" in the backend/Jenkins runner environment (pub gateway token), verify the registry${registryLabel} is reachable, then retry.`,
        },
        {
          audience: 'DEVELOPER',
          text: 'No pubspec.yaml change is required for this error unless the registry URL configured for the host is wrong.',
        },
      ],
    };
  }

  const packageName = extractPackage(raw);
  const registryHost = extractRegistryHost(raw);
  const registryFailure =
    /Got socket error trying to find package|SocketException|Failed host lookup|HandshakeException|CERTIFICATE_VERIFY_FAILED|pub get failed|Resolving dependencies/i.test(
      raw,
    ) && Boolean(packageName || registryHost || /pub-group|repository|socket error/i.test(raw));

  if (registryFailure) {
    const pkgLabel = packageName ? `package ${packageName}` : 'a Flutter package';
    const hostLabel = registryHost ? ` from ${registryHost}` : ' from the Flutter package registry';
    return {
      ...base,
      code: input.stage === 'SCAN' ? 'SCAN_PACKAGE_REGISTRY_UNREACHABLE' : 'BUILD_PACKAGE_REGISTRY_UNREACHABLE',
      stage: input.stage,
      title:
        input.stage === 'SCAN'
          ? 'Security scan could not download a package'
          : input.buildType === 'release'
            ? 'Release build could not download a Flutter package'
            : 'Test build could not download a Flutter package',
      summary: `${input.stage === 'SCAN' ? 'The security scan' : 'The SuperApp build'} for ${app}${ver} stopped while downloading ${pkgLabel}${hostLabel}.`,
      causes: [
        `The build machine could not connect to the package registry${registryHost ? ` at ${registryHost}` : ''}.`,
        'This is usually a runner network, DNS, firewall, or TLS certificate trust problem.',
      ],
      fixes: [
        {
          audience: 'PLATFORM',
          text: `Verify the Jenkins runner can reach${registryHost ? ` ${registryHost}` : ' the package registry'} and trusts its TLS certificate, then retry.`,
        },
        {
          audience: 'DEVELOPER',
          text: packageName
            ? `If you recently changed the dependency, confirm ${packageName} and its version exist. Otherwise no app change is proven; retry after the platform confirms registry access.`
            : 'No app change is proven yet. Retry after the platform confirms registry access.',
        },
      ],
    };
  }

  const hostFailure =
    input.stage === 'HOST_COMPATIBILITY' ||
    /HOST_COMPATIBILITY|SuperApp Host Compatibility|conflicts with.*host|dependency constraints.*host/i.test(
      raw,
    );

  if (hostFailure) {
    const packages = (input.offendingPackages || []).filter(Boolean);
    const conflicts = (input.conflicts || []).filter(Boolean);
    return {
      ...base,
      code: 'HOST_COMPATIBILITY_ERROR',
      stage: 'HOST_COMPATIBILITY',
      title: 'App conflicts with the SuperApp host',
      summary: `${app}${ver} uses dependencies that cannot be installed alongside the SuperApp host.`,
      causes: [
        packages.length
          ? `Conflicting packages: ${packages.join(', ')}.`
          : 'One or more package versions conflict with the SuperApp host.',
        ...conflicts.slice(0, 3),
      ],
      fixes: [
        {
          audience: 'DEVELOPER',
          text: 'Align the listed package versions and constraints with the SuperApp host, remove incompatible dependencies, then upload and scan again.',
        },
        {
          audience: 'PLATFORM',
          text: 'If the dependency is required, update the SuperApp host compatibility range before asking the developer to retry.',
        },
      ],
    };
  }

  if (/did not start|timed out|never reached|CALLBACK_BASE_URL|CALLBACK_TOKEN|status:?\s*401|finished on Jenkins, but its results/i.test(raw)) {
    return {
      ...base,
      code: 'SCAN_INFRASTRUCTURE_TIMEOUT',
      stage: 'SCAN',
      title: 'Security scan did not complete',
      summary: `The security scan for ${app} started or waited on Jenkins but no result reached the platform.`,
      causes: [
        'Jenkins did not finish the scan, or it could not send the result back to the backend.',
        'This is a platform/Jenkins connectivity or configuration problem, not an app finding.',
      ],
      fixes: [
        {
          audience: 'PLATFORM',
          text: 'Check Jenkins job availability, CALLBACK_BASE_URL, and CALLBACK_TOKEN, then run the scan again.',
        },
        {
          audience: 'DEVELOPER',
          text: 'No app change is needed. Retry once the platform confirms Jenkins can run and call back.',
        },
      ],
    };
  }

  if (/publish|upload.*(nexus|repository|artifact)|apk-releases|artifact.*(missing|not found)/i.test(raw)) {
    return {
      ...base,
      code: 'ARTIFACT_PUBLISH_FAILED',
      stage: 'PUBLISH',
      title: 'Built app could not be published',
      summary: `The build for ${app}${ver} completed but the artifact could not be uploaded to the distribution repository.`,
      causes: [
        'The build runner could not upload or verify the artifact in Nexus/MinIO.',
        technicalDetails && raw.length <= 240 ? raw : 'The repository may be unavailable, misconfigured, or missing credentials.',
      ],
      fixes: [
        {
          audience: 'PLATFORM',
          text: 'Check artifact repository connectivity, credentials, and the build upload step, then rebuild.',
        },
        {
          audience: 'DEVELOPER',
          text: 'No source change is proven for this failure unless the log names a missing file in your package.',
        },
      ],
    };
  }

  if (input.stage === 'SCAN') {
    return {
      ...base,
      code: 'SCAN_PIPELINE_FAILED',
      stage: 'SCAN',
      title: 'Security scan stopped before completing',
      summary: `The automated security scan for ${app} failed before it could return a complete result.`,
      causes: [
        'The Jenkins validation pipeline stopped unexpectedly.',
        'The raw error below is kept for the platform team; it may not describe an app defect.',
      ],
      fixes: [
        {
          audience: 'PLATFORM',
          text: 'Inspect the Jenkins scan console, fix the pipeline or runner failure, then re-run the scan.',
        },
        {
          audience: 'DEVELOPER',
          text: 'No app change is proven yet. Check the scan details; if no security finding is listed, wait for the platform fix and retry.',
        },
      ],
    };
  }

  if (input.stage === 'BUILD') {
    return {
      ...base,
      code: 'BUILD_PIPELINE_FAILED',
      stage: 'BUILD',
      title: input.buildType === 'release' ? 'Release build failed' : 'Test build failed',
      summary: `${input.buildType === 'release' ? 'The release build' : 'The test build'} for ${app}${ver} stopped before producing the app.`,
      causes: [
        'The build pipeline returned an error while preparing or compiling the app.',
        'The raw error below and the build log identify the exact failing step.',
      ],
      fixes: [
        {
          audience: 'DEVELOPER',
          text: 'Open the build details, find the first compile or dependency error, fix it in the app, then rebuild.',
        },
        {
          audience: 'PLATFORM',
          text: 'If the error is in the runner, registry, or Jenkinsfile rather than app code, fix the pipeline and retry.',
        },
      ],
    };
  }

  return {
    ...base,
    code: `${input.stage}_FAILED`,
    stage: input.stage,
    title: input.stage === 'VALIDATION' ? 'Validation failed' : 'Operation failed',
    summary: `The ${input.stage.toLowerCase()} step for ${app}${ver} did not complete.`,
    causes: [technicalDetails || 'The platform returned an error without a more specific diagnosis.'],
    fixes: [
      {
        audience: 'DEVELOPER',
        text: 'Review the details, fix any app issue named there, then retry.',
      },
      {
        audience: 'PLATFORM',
        text: 'If no app issue is named, inspect the platform logs before asking the developer to change the app.',
      },
    ],
  };
}

/** Human-readable fallback used for notification lists, snippets, and old clients. */
export function formatFailureMessage(diagnosis: FailureDiagnosis): string {
  const cause = diagnosis.causes[0] || diagnosis.summary;
  const fix = diagnosis.fixes[0]?.text || '';
  return [diagnosis.summary, cause, fix].filter(Boolean).join(' ');
}

/** Shared metadata fields for notification rows and issue rows. */
export function failureNotificationMetadata(
  diagnosis: FailureDiagnosis,
  extra: Record<string, any> = {},
): Record<string, any> {
  return {
    ...extra,
    failureDiagnosis: diagnosis,
    diagnosisCode: diagnosis.code,
  };
}
