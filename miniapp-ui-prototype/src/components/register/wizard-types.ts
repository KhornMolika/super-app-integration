import { CapabilityEntry, IntegrationMethod } from "@/lib/types";

export interface CompatibilityCheckItem {
  code: string;
  passed: boolean;
  title: string;
  message: string;
  suggestion?: string;
  file?: string;
}

export interface WizardForm {
  method: IntegrationMethod;

  // 2.1 WEBVIEW
  productionUrl: string;
  stagingUrl: string;
  allowedDomains: string[];
  bridgeApiVersion: string;
  verificationToken: string;
  isDomainVerified: boolean;
  domainVerifiedAt: string;

  // 2.2 FLUTTER_PACKAGE
  sourceType: "ARTIFACT" | "GIT";
  packageName: string;
  versionConstraint: string;
  packageStoragePath: string;
  packageUrl: string;
  archiveChecksum: string;
  dartSdkCompatible: boolean;
  entryPointVerified: boolean;
  flutterCompatible: boolean | null;
  flutterChecks: CompatibilityCheckItem[];
  flutterRawLog: string;
  gitUrl: string;
  gitBranch: string;
  gitPath: string;
  isPrivateRepo: boolean;
  authMethod: "none" | "deploy_key" | "token";
  deployKeyTitle: string;
  deployKey: string;
  gitAccessToken: string;

  // 2.3 NATIVE_SDK
  androidArtifactFilename: string;
  androidPackageName: string;
  androidObjectName: string;
  androidMinSdkVersion: string;
  androidMavenGroupId: string;
  androidMavenArtifactId: string;
  androidMavenVersion: string;
  androidStoragePath: string;
  androidChecksum: string;
  androidDetectedPermissions: string[];

  iosArtifactFilename: string;
  iosModuleName: string;
  iosTypeName: string;
  iosVersion: string;
  iosStoragePath: string;
  iosChecksum: string;
  iosDetectedPermissions: string[];

  // 2.4 DEEP_LINK
  urlScheme: string;
  deepLinkPackageName: string;
  bundleId: string;
  playStoreUrl: string;
  appStoreUrl: string;
  webFallbackUrl: string;

  // 3. Capabilities
  capabilities: CapabilityEntry[];

  // 4. App Profile & Legal
  name: string;
  appId: string;
  slug: string;
  currentReleaseVersion: string;
  tagline: string;
  shortDescription: string;
  fullDescription: string;
  iconBg: string;
  homeWidgetEnabled: boolean;
  homeWidgetClass: string;
  homeWidgetViewId: string;
  homeWidgetUrl: string;
  organization: string;
  targetAudience: "PUBLIC" | "ALL_FSA_STAFF" | "ORGANIZATION_ONLY";
  ownerName: string;
  ownerEmail: string;
  supportEmail: string;
  supportUrl: string;
  teamName: string;
  teamTelegramChatId: string;
  alertTelegramChatId: string;
  termsUrl: string;
  termsDescription: string;
  privacyPolicyUrl: string;
  privacyPolicyDescription: string;
}
