import { IntegrationMethod, SourceType, CreateMiniAppDto } from '@/types/miniapp.types';
import { generateClientVerificationToken } from '@/components/forms/IntegrationForm';

export const STEP_TITLES = [
  'Basic Information',
  'Integration',
  'Capabilities',
  'Security & Compliance',
  'Terms & Privacy',
  'Review & Submit',
] as const;

export const STEP_DESCRIPTIONS = [
  'Name, icon and description shown in the Super App.',
  'How the Super App runs your app.',
  'Device features your app needs, and why.',
  'Automated security gating configured for submission.',
  'Optional. Recommended before the app goes live.',
  'Check everything, then submit for review.',
] as const;

export const TOTAL_STEPS = STEP_TITLES.length;

/**
 * Validation sections (the numbers the validators use) behind each wizard
 * step: 1 basics, 3 integration, 4 capabilities, 5 security, 2 terms & privacy.
 */
export const STEP_SECTIONS: readonly (readonly number[])[] = [[1], [3], [4], [5], [2], []];

/** The wizard step that shows a validation section. */
export function stepOfSection(section: number): number {
  const i = STEP_SECTIONS.findIndex((secs) => secs.includes(section));
  return i >= 0 ? i + 1 : 1;
}

export function getInitialRegisterFormData(): Partial<CreateMiniAppDto> {
  const savedPreverifyToken =
    typeof window !== 'undefined'
      ? localStorage.getItem('superapp_preverification_token')
      : null;
  const initialVerificationToken =
    savedPreverifyToken && savedPreverifyToken.startsWith('tok_live_')
      ? savedPreverifyToken
      : generateClientVerificationToken();

  return {
    name: '',
    appId: '',
    organization: '',
    organizationCode: '',
    targetAudience: 'PUBLIC',
    shortDescription: '',
    fullDescription: '',
    logo: '',
    termsUrl: '',
    termsDescription: '',
    privacyPolicyUrl: '',
    privacyPolicyDescription: '',
    teamName: '',
    ownerName: '',
    ownerEmail: '',
    supportEmail: '',
    teamTelegramChatId: '',
    integrationMethod: IntegrationMethod.WEBVIEW,
    verificationToken: initialVerificationToken,
    integrationConfigWebView: {
      productionUrl: '',
      verificationToken: initialVerificationToken,
    },
    integrationConfigFlutter: {
      sourceType: SourceType.ARTIFACT,
      packageName: '',
      versionConstraint: '',
    },
    integrationConfigNativeSdk: {
      iosModuleName: '',
      iosTypeName: '',
      iosArtifactFilename: '',
      androidPackageName: '',
      androidObjectName: '',
      androidArtifactFilename: '',
      androidMavenGroupId: 'com.fsa.sdk',
      androidMavenArtifactId: '',
      androidMavenVersion: '1.0.0',
    },
    integrationConfigDeepLink: {
      urlScheme: '',
      packageName: '',
      bundleId: '',
      iosBundleId: '',
      appStoreUrl: '',
      playStoreUrl: '',
      webFallbackUrl: '',
    },
    homeWidget: null,
    permissions: [],
    securityChecks: [],
  };
}
