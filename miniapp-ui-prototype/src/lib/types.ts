export type IntegrationMethod =
  | "WEBVIEW"
  | "FLUTTER_PACKAGE"
  | "NATIVE_SDK"
  | "DEEP_LINK";

export type LifecycleStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "IN_REVIEW"
  | "CHANGES_REQUESTED"
  | "APPROVED"
  | "REJECTED";

export type AvailabilityStatus =
  | "NOT_RELEASED"
  | "TESTING"
  | "PRODUCTION"
  | "SUSPENDED"
  | "ARCHIVED";

export type SecurityScanStatus =
  | "NOT_STARTED"
  | "RUNNING"
  | "PASSED"
  | "FAILED";

export type BuildStatus =
  | "NOT_STARTED"
  | "BUILDING"
  | "SUCCESS"
  | "FAILED";

export type Role =
  | "SUPER_ADMIN"
  | "PLATFORM_ADMIN"
  | "APP_REVIEWER"
  | "ORG_ADMIN"
  | "MA_DEVELOPER"
  | "STAFF";

export type StepState =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "NEEDS_ATTENTION";

export interface CapabilityEntry {
  type: string;
  label: string;
  purpose: string;
  required: boolean;
  termsUrl?: string;
  source: "detected" | "requested" | "proposed";
}

export interface MiniAppVersionItem {
  version: string;
  status: "ACTIVE" | "STAGED" | "ARCHIVED" | "IN_REVIEW" | "REJECTED";
  releasedAt: string;
  author: string;
  changelog: string;
  packageRef: string;
  checksum: string;
  capabilitiesAdded?: string[];
}

export interface DiagnosticReport {
  title: string;
  category: "INFRASTRUCTURE" | "DEPENDENCY" | "SANDBOX";
  owner: string;
  rootCause: string;
  resolution: string;
  consoleLog: string;
}

export interface MiniAppConfig {
  // WebView
  productionUrl?: string;
  stagingUrl?: string;
  allowedDomains?: string[];
  bridgeApiVersion?: string;
  verificationToken?: string;
  isDomainVerified?: boolean;
  domainVerifiedAt?: string;

  // Flutter Package
  sourceType?: "ARTIFACT" | "GIT";
  packageName?: string;
  versionConstraint?: string;
  packageStoragePath?: string;
  packageUrl?: string;
  archiveChecksum?: string;
  gitUrl?: string;
  gitBranch?: string;
  gitPath?: string;
  isPrivateRepo?: boolean;
  authMethod?: "none" | "deploy_key" | "token";
  deployKeyTitle?: string;
  deployKey?: string;
  gitAccessToken?: string;

  // Native SDK
  androidArtifactFilename?: string;
  androidPackageName?: string;
  androidObjectName?: string;
  androidMinSdkVersion?: string;
  androidMavenGroupId?: string;
  androidMavenArtifactId?: string;
  androidMavenVersion?: string;
  androidStoragePath?: string;
  androidChecksum?: string;
  androidDetectedPermissions?: string[];

  iosArtifactFilename?: string;
  iosModuleName?: string;
  iosTypeName?: string;
  iosVersion?: string;
  iosStoragePath?: string;
  iosChecksum?: string;
  iosDetectedPermissions?: string[];

  // Deep Link
  urlScheme?: string;
  bundleId?: string;
  playStoreUrl?: string;
  appStoreUrl?: string;
  webFallbackUrl?: string;
}

export interface MiniAppRecord {
  id: string;
  appId: string;
  slug?: string;
  name: string;
  tagline: string;
  description: string;
  fullDescription?: string;
  organization: string;
  ownerName: string;
  ownerEmail: string;
  supportEmail: string;
  supportUrl?: string;
  teamName?: string;
  teamTelegramChatId: string;
  alertTelegramChatId?: string;
  method: IntegrationMethod;
  currentVersion: string;
  targetAudience: "PUBLIC" | "ALL_FSA_STAFF" | "ORGANIZATION_ONLY";
  lifecycle: LifecycleStatus;
  availability: AvailabilityStatus;
  securityScan: SecurityScanStatus;
  latestBuild: BuildStatus;
  updatedAt: string;
  iconBg: string;
  iconLetter: string;
  homeWidget?: {
    enabled: boolean;
    widgetClass?: string;
    viewId?: string;
    url?: string;
  };
  termsUrl: string;
  termsDescription?: string;
  privacyPolicyUrl: string;
  privacyPolicyDescription?: string;
  config: MiniAppConfig;
  capabilities: CapabilityEntry[];
  diagnostic?: DiagnosticReport;
  versions: MiniAppVersionItem[];
  reviewerNotes?: {
    reviewer: string;
    date: string;
    verdict: string;
    items: { label: string; resolved: boolean }[];
  };
  activity: {
    id: string;
    actor: string;
    action: string;
    detail: string;
    time: string;
  }[];
}
