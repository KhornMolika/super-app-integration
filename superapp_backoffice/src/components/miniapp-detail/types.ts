import { CreateMiniAppDto, IntegrationMethod, NativeSdkConfigDto, SourceType } from '@/types/miniapp.types';

export type CapabilityUnsupportedReason =
  | 'NOT_IN_CATALOG'
  | 'DISALLOWED_BY_POLICY'
  | 'RETIRED'
  | 'REQUIRES_NEWER_SUPER_APP';

export interface CapabilityGateEvaluation {
  key: string;
  required: boolean;
  supported: boolean;
  reason?: CapabilityUnsupportedReason;
  availableFrom?: string | null;
}

export interface CapabilityAvailability {
  capabilities: CapabilityGateEvaluation[];
  launchable: boolean;
  unavailableReason: string | null;
  availableFrom: string | null;
  hostVersion: string | null;
}

export type MiniAppDetailFormData = Partial<CreateMiniAppDto> & {
  /** Gate evaluation returned by GET /api/mini-apps/:id for the declared capabilities. */
  capabilityAvailability?: CapabilityAvailability;
  id?: string;
  _id?: string;
  status?: string;
  slug?: string;
  tagline?: string;
  validationErrors?: Record<string, string>;
  validationStatus?: string;
  validationStages?: any;
  validationReport?: any;
  buildStages?: any;
  buildStatus?: string;
  buildError?: string;
  issues?: any[];
  pendingRevision?: any;
  activeTestVersion?: string;
  currentReleaseVersion?: string;
  draftVersion?: string;
  version?: string;
  versionHistory?: any[];
  integrationConfig?: any;
  isDomainVerified?: boolean;
  domainVerifiedAt?: string;
  updatedAt?: string;
  ownerId?: string;
  availabilityStatus?: string;
  appStatus?: string;
  versionStage?: string | null;
  allowedActions?: {
    phase?: string;
    actions?: Record<string, boolean>;
    reasons?: Record<string, string>;
    edit?: {
      info: 'editable' | 'new-version' | 'locked';
      config: 'editable' | 'new-version' | 'locked';
    };
    targets?: { rollback?: Array<{ versionId: string; version: string; passedAt: string }> };
  };
  suspension?: {
    reason: string;
    suspendedByName?: string;
    suspendedAt?: string;
    archivedAt?: string;
  } | null;
  archiveRequest?: {
    reason: string;
    requestedByName?: string;
    requestedAt?: string;
  } | null;
};

export type LifecycleActionType =
  | 'submit'
  | 'approve'
  | 'reject'
  | 'request-changes'
  | 'start-testing'
  | 'pass-testing'
  | 'fail-testing'
  | 'activate'
  | 'suspend'
  | 'publish-revision'
  | 'discard-revision'
  | 'delete-revision'
  | 'revert-to-draft'
  | 'request-rollback'
  | 'cancel-rollback-request'
  | 'decide-rollback'
  | 'resume'
  | 'request-archive'
  | 'archive'
  | 'decline-archive'
  | 'restore';

export interface LifecycleReasonModalState {
  isOpen: boolean;
  action:
    | 'reject'
    | 'request-changes'
    | 'fail-testing'
    | 'discard-revision'
    | 'delete-revision'
    | 'revert-to-draft'
    | 'suspend'
    | 'request-archive'
    | 'archive'
    | 'decline-archive'
    | 'delete-permanently';
  title: string;
  description: string;
  confirmText: string;
  confirmVariant: 'danger' | 'warning';
  quickSuggestions: string[];
  placeholder: string;
  required?: boolean;
  checkboxLabel?: string;
  checkboxHint?: string;
  audienceNote?: string;
  matchValue?: string;
  inputLabel?: string;
}

export const INITIAL_MINIAPP_FORM_DATA: MiniAppDetailFormData = {
  name: '',
  slug: '',
  appId: '',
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
  integrationConfigWebView: { productionUrl: '' },
  integrationConfigFlutter: { sourceType: SourceType.ARTIFACT, packageName: '', versionConstraint: '' },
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
  integrationConfigNativeSdk: {
    iosModuleName: '',
    iosTypeName: '',
    iosArtifactFilename: '',
    androidPackageName: '',
    androidObjectName: '',
    androidArtifactFilename: '',
    androidMavenGroupId: '',
    androidMavenArtifactId: '',
    androidMavenVersion: '',
  },
  permissions: [],
  securityChecks: [],
  status: 'DRAFT',
  validationErrors: undefined,
  pendingRevision: undefined,
  activeTestVersion: undefined,
  currentReleaseVersion: undefined,
  draftVersion: undefined,
  version: undefined,
  versionHistory: undefined,
};
