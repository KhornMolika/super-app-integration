'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { forMiniApp, useLiveEvent, useLiveRefresh } from '@/lib/realtime';
import { useSidebar } from '@/components/ui/SidebarContext';
import {
  CreateMiniAppDto,
  FlutterPackageConfigDto,
  NativeSdkConfigDto,
  IntegrationMethod,
  SourceType,
} from '@/types/miniapp.types';
import { miniappsApi, telegramApi } from '@/api';
import { permissionsApi } from '@/api/permissions.api';
import { toast } from '@/components/ui/Toast';
import { SubmissionModalState } from '@/components/ui/SubmissionModal';
import { validateMiniAppStep } from '@/lib/miniapp-form.validator';
import { validateUrlFormat } from '@/components/ui/ValidatedUrlInput';
import {
  deriveNativeSdkDefaults,
  generateClientSlug,
} from '@/components/forms/IntegrationForm';
import {
  formatCompliantPurpose,
  normalizeCapabilityKey,
} from '@/components/forms/CapabilitiesForm';
import { getInitialRegisterFormData } from '../constants';
import {
  prepareDraftPayload,
  prepareSubmitPayload,
  uploadPendingSdkFiles,
  extractValidationErrors,
} from '../utils/registerPayload.utils';
import {
  isWizardStepComplete,
  getStepsCompletionMap,
  getWizardStepMissing,
  joinMissing,
} from '../utils/stepValidation.utils';
import {
  clearGitFieldsForArtifact,
  sanitizeFlutterConfigForSubmit,
  GIT_ONLY_FLUTTER_KEYS,
} from '../utils/flutterConfig.utils';
import { STEP_SECTIONS, STEP_TITLES, TOTAL_STEPS } from '../constants';

export const DRAFT_STORAGE_KEY = 'fsa_register_miniapp_draft';

function inferNativeTargetPlatform(config: Record<string, any>): 'both' | 'ios' | 'android' | undefined {
  const hasIos = Boolean(
    config.iosArtifactFilename ||
      config.iosModuleName ||
      config.iosTypeName ||
      config.iosMinioKey ||
      config.iosStoragePath ||
      config.iosNexusZipUrl,
  );
  const hasAndroid = Boolean(
    config.androidPackageName ||
      config.androidObjectName ||
      config.androidArtifactFilename ||
      config.androidMavenArtifactId ||
      config.androidMavenGroupId ||
      config.androidMinioKey ||
      config.androidStoragePath ||
      config.androidNexusMavenUrl,
  );
  if (hasIos && hasAndroid) return 'both';
  if (hasIos) return 'ios';
  if (hasAndroid) return 'android';
  return undefined;
}

/**
 * Turns GET /mini-apps/:id (draft app, or live app with a staged revision)
 * into the wizard form shape. The API stores one flat `integrationConfig`
 * per app/version; the wizard keeps one config object per method and its
 * WebView allowedDomains field as a comma-separated text value.
 */
function hydrateRegisterFormData(app: any): Partial<CreateMiniAppDto> {
  const base = getInitialRegisterFormData();
  const revision =
    app?.pendingRevision && typeof app.pendingRevision === 'object'
      ? app.pendingRevision
      : null;
  const src: any = revision ? { ...app, ...revision } : app || {};
  const rawConfig: Record<string, any> =
    src.integrationConfig && typeof src.integrationConfig === 'object'
      ? src.integrationConfig
      : app?.integrationConfig && typeof app.integrationConfig === 'object'
        ? app.integrationConfig
        : {};
  const method = String(
    src.integrationMethod || app?.integrationMethod || IntegrationMethod.WEBVIEW,
  ).toUpperCase() as IntegrationMethod;
  const legal = src.legal || app?.legal || {};
  const permissionSource =
    src.permissions ?? src.capabilities ?? app?.permissions ?? app?.capabilities;
  const permissions = Array.isArray(permissionSource)
    ? permissionSource
        .map((p: any) =>
          typeof p === 'string'
            ? { type: p, purpose: '' }
            : {
                ...p,
                type: p?.type || p?.key || p?.name || '',
                purpose: p?.purpose || '',
              },
        )
        .filter((p: any) => Boolean(p.type))
    : [];

  const verificationToken =
    rawConfig.verificationToken || src.verificationToken || base.verificationToken;

  const webViewConfig =
    method === IntegrationMethod.WEBVIEW
      ? {
          ...(base.integrationConfigWebView || {}),
          ...rawConfig,
          productionUrl: rawConfig.productionUrl || '',
          stagingUrl: rawConfig.stagingUrl || '',
          allowedDomains: Array.isArray(rawConfig.allowedDomains)
            ? rawConfig.allowedDomains.join(', ')
            : rawConfig.allowedDomains || '',
          verificationToken,
        }
      : base.integrationConfigWebView;

  const flutterConfig =
    method === IntegrationMethod.FLUTTER_PACKAGE
      ? {
          ...(base.integrationConfigFlutter || {}),
          ...rawConfig,
          sourceType: rawConfig.sourceType || SourceType.ARTIFACT,
        }
      : base.integrationConfigFlutter;

  const nativeSdkConfig =
    method === IntegrationMethod.NATIVE_SDK
      ? {
          ...(base.integrationConfigNativeSdk || {}),
          ...rawConfig,
          targetPlatform:
            rawConfig.targetPlatform || inferNativeTargetPlatform(rawConfig),
        }
      : base.integrationConfigNativeSdk;

  const deepLinkConfig =
    method === IntegrationMethod.DEEP_LINK
      ? {
          ...(base.integrationConfigDeepLink || {}),
          ...rawConfig,
        }
      : base.integrationConfigDeepLink;

  return {
    ...base,
    ...(app?.id ? { id: app.id } : {}),
    name: src.name ?? app?.name ?? '',
    slug: src.slug ?? app?.slug ?? src.appId ?? app?.appId ?? '',
    appId: src.appId ?? app?.appId ?? '',
    tagline: src.tagline ?? src.shortDescription ?? app?.tagline ?? app?.shortDescription ?? '',
    description: src.description ?? src.fullDescription ?? app?.description ?? app?.fullDescription ?? '',
    shortDescription:
      src.shortDescription ?? src.tagline ?? app?.shortDescription ?? app?.tagline ?? '',
    fullDescription:
      src.fullDescription ?? src.description ?? app?.fullDescription ?? app?.description ?? '',
    logo: src.logo ?? src.iconUrl ?? app?.logo ?? app?.iconUrl ?? '',
    organization:
      typeof src.organization === 'string'
        ? src.organization
        : src.organization?.name || app?.organization?.name || app?.organization || '',
    organizationCode:
      src.organizationCode ||
      app?.organizationCode ||
      src.organization?.code ||
      app?.organization?.code ||
      '',
    organizationId:
      src.organizationId ||
      app?.organizationId ||
      src.organization?.id ||
      app?.organization?.id ||
      '',
    targetAudience: src.targetAudience || app?.targetAudience || 'PUBLIC',
    integrationMethod: method,
    integrationConfigWebView: webViewConfig as any,
    integrationConfigFlutter: flutterConfig as any,
    integrationConfigNativeSdk: nativeSdkConfig as any,
    integrationConfigDeepLink: deepLinkConfig as any,
    verificationToken,
    isDomainVerified: Boolean(
      src.isDomainVerified ??
        rawConfig.isDomainVerified ??
        app?.isDomainVerified ??
        rawConfig.domainVerified ??
        app?.domainVerifiedAt,
    ),
    domainVerifiedAt: src.domainVerifiedAt ?? app?.domainVerifiedAt ?? undefined,
    permissions,
    capabilities: permissions as any,
    securityChecks: Array.isArray(src.securityChecks)
      ? src.securityChecks
      : Array.isArray(app?.securityChecks)
        ? app.securityChecks
        : [],
    homeWidget: src.homeWidget ?? app?.homeWidget ?? null,
    termsUrl: src.termsUrl ?? legal.termsUrl ?? app?.termsUrl ?? '',
    termsDescription:
      src.termsDescription ?? legal.termsDescription ?? app?.termsDescription ?? '',
    privacyPolicyUrl:
      src.privacyPolicyUrl ?? legal.privacyPolicyUrl ?? app?.privacyPolicyUrl ?? '',
    privacyPolicyDescription:
      src.privacyPolicyDescription ??
      legal.privacyPolicyDescription ??
      app?.privacyPolicyDescription ??
      '',
    ownerName: src.ownerName ?? app?.ownerName ?? app?.owner?.name ?? '',
    ownerEmail: src.ownerEmail ?? app?.ownerEmail ?? app?.owner?.email ?? '',
    supportEmail: src.supportEmail ?? app?.supportEmail ?? '',
    supportUrl: src.supportUrl ?? app?.supportUrl ?? '',
    teamName: src.teamName ?? app?.teamName ?? '',
    teamTelegramChatId:
      src.teamTelegramChatId ?? app?.teamTelegramChatId ?? '',
    alertTelegramChatId:
      src.alertTelegramChatId ?? app?.alertTelegramChatId ?? '',
  } as Partial<CreateMiniAppDto>;
}

export function useMiniAppRegister() {
  const router = useRouter();
  const { can, user } = useAuth();
  const searchParams = useSearchParams();
  const { setCompletedWizardSteps } = useSidebar();

  // Permission guard
  useEffect(() => {
    if (!can('miniapp:create')) {
      router.push('/miniapps');
    }
  }, [can, router]);

  const [formData, setFormData] = useState<Partial<CreateMiniAppDto>>(getInitialRegisterFormData());
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [allowedCapabilityKeys, setAllowedCapabilityKeys] = useState<string[]>([]);
  const [errorSteps, setErrorSteps] = useState<Record<number, boolean>>({});
  const draftId = searchParams?.get('draftId') || null;

  const buildRegisterUrl = useCallback(
    (targetStep: number) => {
      const params = new URLSearchParams();
      if (draftId) params.set('draftId', draftId);
      params.set('step', String(targetStep));
      return `/miniapps/register?${params.toString()}`;
    },
    [draftId],
  );

  useEffect(() => {
    permissionsApi
      .getAllowedKeys()
      .then((keys) => setAllowedCapabilityKeys(Array.isArray(keys) ? keys : []))
      .catch(() => setAllowedCapabilityKeys([]));
  }, []);

  // Restore draft from localStorage on initial mount (unless editing a server draftId)
  useEffect(() => {
    if (typeof window === 'undefined' || draftId) return;
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.formData && typeof parsed.formData === 'object') {
          const restored = { ...parsed.formData };
          // Browser localStorage cannot persist File objects across refreshes;
          // clear un-uploaded pending filenames so the UI prompts to re-select them.
          if (restored.integrationConfigNativeSdk) {
            const sdk = { ...restored.integrationConfigNativeSdk };
            if (!sdk.androidMinioKey && !sdk.androidStoragePath && !sdk.androidNexusMavenUrl) {
              delete sdk.androidArtifactFilename;
              delete sdk.androidSha256;
            }
            if (!sdk.iosMinioKey && !sdk.iosStoragePath && !sdk.iosNexusZipUrl) {
              delete sdk.iosArtifactFilename;
              delete sdk.iosSha256;
            }
            restored.integrationConfigNativeSdk = sdk;
          }
          if (restored.integrationConfigFlutter) {
            const fl = { ...restored.integrationConfigFlutter };
            if (!fl.storagePath && !fl.minioKey) {
              delete fl.archiveFilename;
              delete fl.fileSize;
              delete fl.sha256;
            }
            restored.integrationConfigFlutter = fl;
          }
          setFormData((prev) => ({
            ...prev,
            ...restored,
          }));
          if (parsed.savedAt) setDraftSavedAt(parsed.savedAt);
          setHasRestoredDraft(true);
          const restoredStep = parsed.step;
          if (!searchParams?.get('step') && restoredStep && restoredStep >= 1 && restoredStep <= TOTAL_STEPS) {
            setStepState(restoredStep);
            setMaxVisitedStep(restoredStep);
          }
        }
      }
    } catch (e) {
      console.warn('[RegistrationDraft] Failed to restore draft:', e);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Load server draft when ?draftId= is present and route to the first incomplete step
  useEffect(() => {
    if (!draftId) return;
    let cancelled = false;
    miniappsApi
      .getById(draftId)
      .then((app: any) => {
        if (cancelled || !app) return;
        const hydrated = hydrateRegisterFormData(app);
        setFormData(hydrated);
        setModalState((prev) => ({ ...prev, createdId: app.id || draftId }));

        if (!searchParams?.get('step')) {
          let firstIncomplete: number = TOTAL_STEPS;
          for (let s = 1; s < TOTAL_STEPS; s++) {
            if (!isWizardStepComplete(s, hydrated)) {
              firstIncomplete = s;
              break;
            }
          }
          setStepState(firstIncomplete);
          setMaxVisitedStep(firstIncomplete);
          router.replace(buildRegisterUrl(firstIncomplete), { scroll: false });
        }
      })
      .catch(() => {
        if (!cancelled) toast.error('Could not load saved draft.');
      });
    return () => {
      cancelled = true;
    };
  }, [draftId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-bind ownership and alert contacts directly from active authenticated user session
  useEffect(() => {
    if (user) {
      setFormData((prev) => ({
        ...prev,
        ownerName: prev.ownerName || user.name || '',
        ownerEmail: prev.ownerEmail || user.email || '',
        supportEmail: prev.supportEmail || user.email || '',
        teamName: prev.teamName || (user.organization?.name ? `${user.organization.name} Team` : 'MiniApp Development Team'),
      }));
    }
  }, [user]);

  useEffect(() => {
    telegramApi
      .getStatus()
      .then((data) => {
        if (data?.user) {
          const defaultChat =
            data.user.alertTelegramChatId ||
            data.user.teamTelegramChatId ||
            data.user.telegramChatId ||
            '';
          setFormData((prev) => ({
            ...prev,
            ownerName: prev.ownerName || data.user.name || '',
            ownerEmail: prev.ownerEmail || data.user.email || '',
            supportEmail: prev.supportEmail || data.user.email || '',
            teamTelegramChatId: prev.teamTelegramChatId || defaultChat,
            alertTelegramChatId: prev.alertTelegramChatId || defaultChat,
          }));
        }
      })
      .catch(() => {});
  }, []);

  // Step state with query parameter synchronization
  const stepQuery = searchParams?.get('step');
  const parsedStep = stepQuery ? parseInt(stepQuery, 10) : 1;
  const initialStep = !isNaN(parsedStep) && parsedStep >= 1 && parsedStep <= TOTAL_STEPS ? parsedStep : 1;
  const [step, setStepState] = useState(initialStep);
  const [maxVisitedStep, setMaxVisitedStep] = useState(initialStep);

  const setStep = (newStep: number | ((prev: number) => number)) => {
    const resolved = typeof newStep === 'function' ? newStep(step) : newStep;
    const clamped = Math.max(1, Math.min(TOTAL_STEPS, resolved));

    // Guard: do not allow advancing if any previous step is incomplete
    if (clamped > 1) {
      for (let s = 1; s < clamped; s++) {
        if (!isWizardStepComplete(s, formData, pendingArchiveFile, { android: pendingAndroidFile, ios: pendingIosFile })) {
          toast.warning(`Finish step ${s} first.`, 'Missing information');
          setStepState(s);
          router.replace(buildRegisterUrl(s), { scroll: false });
          return;
        }
      }
    }

    setStepState(clamped);
    setMaxVisitedStep((oldMax) => Math.max(oldMax, clamped));
    router.replace(buildRegisterUrl(clamped), { scroll: false });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (stepQuery) {
      const p = parseInt(stepQuery, 10);
      if (!isNaN(p) && p >= 1 && p <= TOTAL_STEPS) {
        setStepState((prev) => (prev !== p ? p : prev));
        setMaxVisitedStep((oldMax) => Math.max(oldMax, p));
      }
    }
  }, [stepQuery]);

  // Auto-save form progress to localStorage (debounced 600ms)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!formData.name && !formData.description && !formData.slug && !formData.appId) return;

    const timer = setTimeout(() => {
      try {
        const toSave = {
          formData,
          step,
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(toSave));
        setDraftSavedAt(toSave.savedAt);
      } catch (e) {
        console.warn('[RegistrationDraft] Failed to auto-save draft:', e);
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [formData, step]);

  const handleDiscardDraft = () => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch (_) {}
    const initial = getInitialRegisterFormData();
    const userOrg = user?.organization;
    const userOrgName = typeof userOrg === 'string' ? userOrg : userOrg?.name || '';
    const userOrgCode = typeof userOrg === 'object' ? userOrg?.code || '' : '';
    const userOrgId = user?.organizationId || (typeof userOrg === 'object' ? userOrg?.id : '') || '';

    setFormData({
      ...initial,
      ownerName: user?.name || '',
      ownerEmail: user?.email || '',
      supportEmail: user?.email || '',
      teamName: userOrgName ? `${userOrgName} Team` : 'MiniApp Development Team',
      ...(userOrgName ? {
        organization: userOrgName,
        organizationCode: userOrgCode,
        organizationId: userOrgId,
      } : {}),
    });
    setStep(1);
    setMaxVisitedStep(1);
    setPendingArchiveFile(null);
    setPendingIosFile(null);
    setPendingAndroidFile(null);
    setLocalErrors({});
    setHasRestoredDraft(false);
    setDraftSavedAt(null);
    toast.info('Saved form cleared. Started with a blank form.', 'Form Reset');
  };

  // Modal and submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalState, setModalState] = useState<SubmissionModalState>({
    isOpen: false,
    status: 'loading',
  });
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [uniquenessErrors, setUniquenessErrors] = useState<Record<string, string>>({});
  const [customPermission, setCustomPermission] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [pendingArchiveFile, setPendingArchiveFile] = useState<File | null>(null);
  const [pendingIosFile, setPendingIosFile] = useState<File | null>(null);
  const [pendingAndroidFile, setPendingAndroidFile] = useState<File | null>(null);
  const [showUnsupportedModal, setShowUnsupportedModal] = useState(false);

  // Step completion calculation
  const pendingSdkFiles = useMemo(
    () => ({ android: pendingAndroidFile, ios: pendingIosFile }),
    [pendingAndroidFile, pendingIosFile],
  );

  const completionMap = useMemo(() => {
    return getStepsCompletionMap(formData, pendingArchiveFile, maxVisitedStep, pendingSdkFiles);
  }, [formData, pendingArchiveFile, maxVisitedStep, pendingSdkFiles]);

  // Check if all required info for current step is completed
  const isCurrentStepComplete = useMemo(() => {
    return isWizardStepComplete(step, formData, pendingArchiveFile, pendingSdkFiles);
  }, [step, formData, pendingArchiveFile, pendingSdkFiles]);

  const missingForStep = useMemo(
    () => getWizardStepMissing(step, formData, pendingArchiveFile, pendingSdkFiles),
    [step, formData, pendingArchiveFile, pendingSdkFiles],
  );

  // Synchronize completed steps to the sidebar navigation
  useEffect(() => {
    setCompletedWizardSteps(completionMap);
  }, [completionMap, setCompletedWizardSteps]);

  // Ensure user cannot stay on an advanced step if previous steps become incomplete
  useEffect(() => {
    if (step > 1) {
      for (let s = 1; s < step; s++) {
        if (!isWizardStepComplete(s, formData, pendingArchiveFile, pendingSdkFiles)) {
          setStepState(s);
          router.replace(buildRegisterUrl(s), { scroll: false });
          break;
        }
      }
    }
  }, [step, formData, pendingArchiveFile, pendingSdkFiles, router, buildRegisterUrl]);

  // Auto-populate owner & Telegram details from telegram profile and auth user
  useEffect(() => {
    const loadUserProfile = async () => {
      try {
        const data = await telegramApi.getStatus();
        if (data && data.user) {
          setFormData((prev) => ({
            ...prev,
            ownerName: prev.ownerName || data.user?.name || '',
            ownerEmail: prev.ownerEmail || data.user?.email || '',
            supportEmail: prev.supportEmail || data.user?.email || '',
            teamTelegramChatId:
              prev.teamTelegramChatId ||
              data.user?.teamTelegramChatId ||
              data.user?.telegramChatId ||
              '',
          }));
        }
      } catch (_) {}
    };

    loadUserProfile();
  }, []);

  useEffect(() => {
    if (user) {
      const isSuperAdmin =
        user.role === 'SUPER_ADMIN' ||
        user.roles?.some(
          (r: any) => (typeof r === 'string' ? r : r?.name)?.toUpperCase() === 'SUPER_ADMIN',
        );
      const userOrg = user.organization;
      const userOrgName = typeof userOrg === 'string' ? userOrg : userOrg?.name || '';
      const userOrgCode = typeof userOrg === 'object' ? userOrg?.code || '' : '';
      const userOrgId = user.organizationId || (typeof userOrg === 'object' ? userOrg?.id : '') || '';

      setFormData((prev) => ({
        ...prev,
        ownerName: prev.ownerName || user.name || '',
        ownerEmail: prev.ownerEmail || user.email || '',
        supportEmail: prev.supportEmail || user.email || '',
        teamName: prev.teamName || (userOrgName ? `${userOrgName} Team` : 'MiniApp Development Team'),
        ...(userOrgName && (!isSuperAdmin || !prev.organization) ? {
          organization: prev.organization || userOrgName,
          organizationCode: prev.organizationCode || userOrgCode,
          organizationId: prev.organizationId || userOrgId,
        } : {}),
      }));
    }
  }, [user]);

  // Auto-derive Slug from MiniApp Name
  useEffect(() => {
    if (formData.name && formData.name.trim()) {
      const generatedSlug = generateClientSlug(formData.name);
      setFormData((prev) => ({
        ...prev,
        slug: generatedSlug,
        appId: prev.appId || `com.fsa.${generatedSlug.replace(/-/g, '_')}`,
      }));
    } else {
      setFormData((prev) => ({ ...prev, slug: '' }));
    }
  }, [formData.name]);

  // Auto-Detection Bridge: Wire package-to-app_id detection directly into Integration step
  useEffect(() => {
    let detectedId = '';
    if (formData.integrationMethod === IntegrationMethod.FLUTTER_PACKAGE) {
      detectedId = formData.integrationConfigFlutter?.packageName?.trim() || '';
    } else if (formData.integrationMethod === IntegrationMethod.NATIVE_SDK) {
      detectedId =
        (
          formData.integrationConfigNativeSdk?.androidPackageName ||
          formData.integrationConfigNativeSdk?.iosModuleName
        )?.trim() || '';
    } else if (formData.integrationMethod === IntegrationMethod.DEEP_LINK) {
      const pkg =
        formData.integrationConfigDeepLink?.packageName?.trim() ||
        formData.integrationConfigDeepLink?.bundleId?.trim() ||
        formData.integrationConfigDeepLink?.iosBundleId?.trim();
      if (pkg) {
        detectedId = pkg;
      } else if (formData.slug) {
        detectedId = `com.fsa.${formData.slug.replace(/-/g, '_')}`;
      } else {
        const rawScheme = formData.integrationConfigDeepLink?.urlScheme?.trim() || '';
        const cleanScheme = rawScheme.replace(/:\/\/.*/, '').replace(/[^a-z0-9_.-]/gi, '_').toLowerCase();
        detectedId = cleanScheme ? `com.fsa.${cleanScheme}` : '';
      }
    } else if (formData.integrationMethod === IntegrationMethod.WEBVIEW) {
      if (formData.slug) {
        detectedId = `com.fsa.${formData.slug.replace(/-/g, '_')}`;
      }
    }

    if (detectedId) {
      setFormData((prev) =>
        prev.appId !== detectedId
          ? {
              ...prev,
              appId: detectedId,
            }
          : prev,
      );
    }
  }, [
    formData.integrationMethod,
    formData.integrationConfigFlutter?.packageName,
    formData.integrationConfigNativeSdk?.androidPackageName,
    formData.integrationConfigNativeSdk?.iosModuleName,
    formData.integrationConfigDeepLink?.packageName,
    formData.integrationConfigDeepLink?.bundleId,
    formData.integrationConfigDeepLink?.iosBundleId,
    formData.integrationConfigDeepLink?.urlScheme,
    formData.slug,
  ]);

  // Real-time client side field validation & uniqueness checking
  useEffect(() => {
    const errors: Record<string, string> = {};
    if (formData.appId && !/^[a-z0-9_.-]+$/.test(formData.appId)) {
      errors.appId =
        'MiniApp ID can only contain lowercase letters, numbers, and underscores (e.g. miniapp_8f32a1)';
    }
    if (formData.ownerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.ownerEmail)) {
      errors.ownerEmail = 'Owner Email must be a valid email';
    }
    if (formData.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.supportEmail)) {
      errors.supportEmail = 'Support Email must be a valid email';
    }
    if (formData.name && formData.name.length < 2) {
      errors.name = 'MiniApp Name must be at least 2 characters';
    }

    if (
      formData.integrationMethod === IntegrationMethod.WEBVIEW &&
      formData.integrationConfigWebView?.productionUrl
    ) {
      const prodUrl = formData.integrationConfigWebView.productionUrl;
      const envVal = (
        process.env.NEXT_PUBLIC_ENVIRONMENT ||
        process.env.ENVIRONMENT ||
        process.env.NODE_ENV ||
        ''
      ).toUpperCase();
      const isDev =
        envVal !== 'PROD' &&
        (envVal === 'DEV' ||
          (typeof window !== 'undefined' &&
            (window.location.hostname === 'localhost' ||
              window.location.hostname === '127.0.0.1' ||
              window.location.hostname.endsWith('.local') ||
              window.location.hostname.endsWith('.orb.local') ||
              /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(
                window.location.hostname
              ))));

      if (!isDev) {
        if (!prodUrl.startsWith('https://')) {
          errors['integrationConfigWebView.productionUrl'] =
            'Production URL must use HTTPS in PROD mode.';
        } else if (prodUrl.includes('localhost') || prodUrl.includes('127.0.0.1')) {
          errors['integrationConfigWebView.productionUrl'] =
            'Production URL cannot be localhost in PROD mode.';
        }
      }
    }

    if (formData.termsUrl && formData.termsUrl.trim()) {
      const v = validateUrlFormat(formData.termsUrl, 'Terms of Service URL', true);
      if (!v.valid && v.error) {
        errors.termsUrl = v.error;
      }
    }

    if (formData.privacyPolicyUrl && formData.privacyPolicyUrl.trim()) {
      const v = validateUrlFormat(formData.privacyPolicyUrl, 'Privacy Policy URL', true);
      if (!v.valid && v.error) {
        errors.privacyPolicyUrl = v.error;
      }
    }

    const formatValidatedValues: Record<string, string | undefined> = {
      appId: formData.appId,
      ownerEmail: formData.ownerEmail,
      supportEmail: formData.supportEmail,
      name: formData.name,
      'integrationConfigWebView.productionUrl': formData.integrationConfigWebView?.productionUrl,
      termsUrl: formData.termsUrl,
      privacyPolicyUrl: formData.privacyPolicyUrl,
    };

    setLocalErrors((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [key, val] of Object.entries(formatValidatedValues)) {
        if (errors[key]) {
          if (next[key] !== errors[key]) {
            next[key] = errors[key];
            changed = true;
          }
        } else if (val && val.trim().length > 0 && next[key]) {
          delete next[key];
          changed = true;
        }
      }
      if (formData.logo && next.logo) {
        delete next.logo;
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [
    formData.appId,
    formData.name,
    formData.ownerEmail,
    formData.supportEmail,
    formData.logo,
    formData.termsUrl,
    formData.privacyPolicyUrl,
    formData.integrationMethod,
    formData.integrationConfigWebView?.productionUrl,
  ]);

  /**
   * Asks the backend whether the name or App ID is already used by another
   * mini app. Kept apart from localErrors because the field-validation effect
   * above rebuilds localErrors on every keystroke and would wipe this result.
   */
  const checkUniqueness = async (): Promise<Record<string, string>> => {
    const params: { appId?: string; name?: string; excludeId?: string; slug?: string } = {};
    if (formData.appId && /^[a-z0-9_.-]+$/.test(formData.appId)) params.appId = formData.appId;
    if (formData.name && formData.name.trim().length >= 2) params.name = formData.name.trim();
    if (formData.slug && /^[a-z0-9-]+$/.test(formData.slug)) params.slug = formData.slug;
    if (!params.appId && !params.name && !params.slug) return {};
    if (modalState.createdId) params.excludeId = modalState.createdId;
    const data = await miniappsApi.checkExists(params);
    const errs: Record<string, string> = {};
    if (data?.appIdExists) errs.appId = 'This MiniApp ID is already taken.';
    if (data?.nameExists) errs.name = 'This MiniApp Name is already taken.';
    if (data?.slugExists) errs.slug = 'This URL slug is already taken.';
    return errs;
  };

  // Live (debounced) uniqueness feedback while typing
  useEffect(() => {
    let cancelled = false;
    const timeoutId = setTimeout(async () => {
      try {
        const errs = await checkUniqueness();
        if (!cancelled) setUniquenessErrors(errs);
      } catch (_) {
        // Network hiccup: Continue / Submit re-check and the backend enforces it too
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.appId, formData.name, formData.slug]);

  /** Re-checks uniqueness right now; returns false (and shows why) when taken. */
  const ensureUnique = async (): Promise<boolean> => {
    let errs: Record<string, string> = {};
    try {
      errs = await checkUniqueness();
    } catch (_) {
      return true; // cannot reach the check endpoint; backend still rejects duplicates
    }
    setUniquenessErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error(Object.values(errs).join(' '), 'Already registered');
      return false;
    }
    return true;
  };

  // Aggregate errors based on active integration method
  const allRawErrors = { ...localErrors, ...uniquenessErrors, ...(modalState.errors || {}) };
  const allErrors = Object.entries(allRawErrors).reduce((acc, [key, val]) => {
    if (
      formData.integrationMethod !== IntegrationMethod.WEBVIEW &&
      key.startsWith('integrationConfigWebView')
    ) {
      return acc;
    }
    if (
      formData.integrationMethod !== IntegrationMethod.FLUTTER_PACKAGE &&
      key.startsWith('integrationConfigFlutter')
    ) {
      return acc;
    }
    if (
      formData.integrationMethod !== IntegrationMethod.NATIVE_SDK &&
      key.startsWith('integrationConfigNativeSdk')
    ) {
      return acc;
    }
    if (
      formData.integrationMethod !== IntegrationMethod.DEEP_LINK &&
      key.startsWith('integrationConfigDeepLink')
    ) {
      return acc;
    }
    acc[key] = val;
    return acc;
  }, {} as Record<string, string>);
  const hasErrors = Object.keys(allErrors).length > 0;

  // Handlers
  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    if (name === 'organization') {
      const isSuperAdmin =
        user?.role === 'SUPER_ADMIN' ||
        user?.roles?.some(
          (r: any) => (typeof r === 'string' ? r : r?.name)?.toUpperCase() === 'SUPER_ADMIN',
        );
      const userOrg = user?.organization;
      const userOrgName = typeof userOrg === 'string' ? userOrg : userOrg?.name;
      // Allow assigning organization if empty or if matching user's organization
      if (!isSuperAdmin && userOrgName && value && value !== userOrgName) {
        return; // Disallow changing organization when bound to user's organization (non-super-admins)
      }
      setFormData((prev) => ({
        ...prev,
        organization: value,
      }));
      return;
    }
    if (name === 'organizationCode') {
      const isSuperAdmin =
        user?.role === 'SUPER_ADMIN' ||
        user?.roles?.some(
          (r: any) => (typeof r === 'string' ? r : r?.name)?.toUpperCase() === 'SUPER_ADMIN',
        );
      const userOrg = user?.organization;
      const userOrgCode = typeof userOrg === 'object' ? userOrg?.code : null;
      // Allow assigning organization code if empty or if matching user's organization code
      if (!isSuperAdmin && userOrgCode && value && value !== userOrgCode) {
        return; // Disallow changing organization code (non-super-admins)
      }
      setFormData((prev) => ({
        ...prev,
        organizationCode: value,
      }));
      return;
    }
    if (name === 'organizationId') {
      setFormData((prev) => ({
        ...prev,
        organizationId: value,
      }));
      setLocalErrors((prev) => {
        if (!prev.organizationId) return prev;
        const next = { ...prev };
        delete next.organizationId;
        return next;
      });
      return;
    }
    if (name === 'integrationMethod') {
      const newMethod = value;
      if (newMethod !== IntegrationMethod.WEBVIEW) {
        setLocalErrors((prev) => {
          const next = { ...prev };
          delete next['integrationConfigWebView.domainVerification'];
          delete next['integrationConfigWebView.productionUrl'];
          delete next['integrationConfigWebView.stagingUrl'];
          delete next['integrationConfigWebView.allowedDomains'];
          return next;
        });
      }
      if (newMethod === IntegrationMethod.NATIVE_SDK) {
        setFormData((prev) => {
          const existing: Partial<NativeSdkConfigDto> = prev.integrationConfigNativeSdk || {};
          if (!existing.iosModuleName && !existing.androidPackageName) {
            const defaults = deriveNativeSdkDefaults(
              prev.name,
              prev.appId,
              prev.organization || prev.teamName,
              prev.organizationCode
            );
            const nextSdk: Partial<NativeSdkConfigDto> = {
              ...existing,
              iosModuleName: existing.iosModuleName || defaults.iosModuleName,
              iosTypeName: existing.iosTypeName || defaults.iosTypeName,
              androidMavenGroupId: existing.androidMavenGroupId || defaults.androidMavenGroupId,
              androidMavenArtifactId:
                existing.androidMavenArtifactId || defaults.androidMavenArtifactId,
              androidMavenVersion: existing.androidMavenVersion || defaults.androidMavenVersion,
              androidPackageName: existing.androidPackageName || defaults.androidPackageName,
              androidObjectName: existing.androidObjectName || defaults.androidObjectName,
            };
            return {
              ...prev,
              integrationMethod: newMethod as IntegrationMethod,
              integrationConfigNativeSdk: nextSdk as NativeSdkConfigDto,
            };
          }
          return { ...prev, integrationMethod: newMethod as IntegrationMethod };
        });
        return;
      }
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
    setLocalErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const handleWebViewChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const isUrlChange = e.target.name === 'productionUrl';
    setFormData((prev) => ({
      ...prev,
      isDomainVerified: isUrlChange ? false : prev.isDomainVerified,
      integrationConfigWebView: {
        ...prev.integrationConfigWebView!,
        [e.target.name]: e.target.value,
      },
    }));
    if (isUrlChange && formData.integrationMethod === IntegrationMethod.WEBVIEW) {
      setLocalErrors((prev) => {
        const next = { ...prev };
        delete next[`integrationConfigWebView.${e.target.name}`];
        next['integrationConfigWebView.domainVerification'] =
          'Domain ownership has not been verified. Please host the verification association file and verify domain ownership before proceeding to the next step.';
        return next;
      });
    } else {
      setLocalErrors((prev) => {
        const key = `integrationConfigWebView.${e.target.name}`;
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleFlutterChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      integrationConfigFlutter: { ...prev.integrationConfigFlutter!, [name]: value },
    }));
    setLocalErrors((prev) => {
      const next = { ...prev };
      delete next[`integrationConfigFlutter.${name}`];
      return next;
    });
  };

  const handleUpdateFlutterConfig = (
    updates: Partial<FlutterPackageConfigDto>,
    extraData?: { archiveFile?: File; detectedPermissions?: any[] }
  ) => {
    if (extraData?.archiveFile) {
      setPendingArchiveFile(extraData.archiveFile);
    } else if (updates.sourceType === SourceType.GIT) {
      // Switched to Git: an archive picked earlier must not be uploaded and scanned
      setPendingArchiveFile(null);
    }
    setFormData((prev) => {
      const mergedFlutter: FlutterPackageConfigDto = {
        sourceType: SourceType.ARTIFACT,
        ...(prev.integrationConfigFlutter || {}),
        ...updates,
      };
      const nextFlutter: FlutterPackageConfigDto =
        updates.sourceType === SourceType.ARTIFACT || mergedFlutter.sourceType !== SourceType.GIT
          ? (clearGitFieldsForArtifact(mergedFlutter) as FlutterPackageConfigDto)
          : mergedFlutter;
      const nextPermissions =
        extraData?.detectedPermissions && extraData.detectedPermissions.length > 0
          ? extraData.detectedPermissions.map((p: any) => ({
              ...p,
              purpose: formatCompliantPurpose(p.type, p.purpose, prev.name),
            }))
          : prev.permissions;

      return {
        ...prev,
        integrationConfigFlutter: nextFlutter,
        permissions: nextPermissions,
      };
    });

    setLocalErrors((prev) => {
      const next = { ...prev };
      Object.keys(updates).forEach((key) => {
        delete next[`integrationConfigFlutter.${key}`];
      });
      if (updates.sourceType === SourceType.ARTIFACT) {
        GIT_ONLY_FLUTTER_KEYS.forEach((key) => {
          delete next[`integrationConfigFlutter.${key}`];
        });
      }
      if (extraData?.archiveFile || updates.packageStoragePath || updates.archiveChecksum) {
        delete next['integrationConfigFlutter.archiveFile'];
      }
      return next;
    });
  };

  const handleNativeSdkChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      integrationConfigNativeSdk: { ...prev.integrationConfigNativeSdk!, [name]: value } as any,
    }));
    setLocalErrors((prev) => {
      const next = { ...prev };
      delete next[`integrationConfigNativeSdk.${name}`];
      return next;
    });
  };

  const handleUpdateNativeSdkConfig = (
    updates: Partial<NativeSdkConfigDto>,
    extraData?: { iosFile?: File; androidFile?: File; detectedPermissions?: any[] }
  ) => {
    if (extraData?.iosFile) setPendingIosFile(extraData.iosFile);
    if (extraData?.androidFile) setPendingAndroidFile(extraData.androidFile);

    setFormData((prev) => {
      const nextSdk: NativeSdkConfigDto = {
        ...(prev.integrationConfigNativeSdk as NativeSdkConfigDto),
        ...updates,
      };
      const mappedIncoming = (extraData?.detectedPermissions || []).map((p: any) => ({
        ...p,
        purpose: formatCompliantPurpose(p.type, p.purpose, prev.name),
      }));
      const nextPermissions =
        mappedIncoming.length > 0
          ? [
              ...(prev.permissions || []).filter(
                (p) => !mappedIncoming.some((dp) => dp.type === p.type)
              ),
              ...mappedIncoming,
            ]
          : prev.permissions;

      return {
        ...prev,
        integrationConfigNativeSdk: nextSdk,
        permissions: nextPermissions,
      };
    });

    setLocalErrors((prev) => {
      const next = { ...prev };
      Object.keys(updates).forEach((key) => {
        delete next[`integrationConfigNativeSdk.${key}`];
      });
      if (extraData?.androidFile || updates.androidStoragePath || updates.androidArtifactFilename) {
        delete next['integrationConfigNativeSdk.androidArtifactFilename'];
      }
      if (extraData?.iosFile || updates.iosStoragePath || updates.iosArtifactFilename) {
        delete next['integrationConfigNativeSdk.iosArtifactFilename'];
        delete next['integrationConfigNativeSdk.androidArtifactFilename'];
      }
      if (updates.targetPlatform === 'android') {
        delete next['integrationConfigNativeSdk.iosArtifactFilename'];
        delete next['integrationConfigNativeSdk.iosModuleName'];
        delete next['integrationConfigNativeSdk.iosTypeName'];
      } else if (updates.targetPlatform === 'ios') {
        delete next['integrationConfigNativeSdk.androidArtifactFilename'];
        delete next['integrationConfigNativeSdk.androidPackageName'];
        delete next['integrationConfigNativeSdk.androidObjectName'];
        delete next['integrationConfigNativeSdk.androidMavenGroupId'];
        delete next['integrationConfigNativeSdk.androidMavenArtifactId'];
        delete next['integrationConfigNativeSdk.androidMavenVersion'];
      }
      return next;
    });
  };

  const handleDeepLinkChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      integrationConfigDeepLink: {
        ...formData.integrationConfigDeepLink!,
        [name]: value,
      } as any,
    });
    setLocalErrors((prev) => {
      const key = `integrationConfigDeepLink.${name}`;
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const togglePermission = (type: string) => {
    const canon = normalizeCapabilityKey(type);
    setFormData((prev: any) => {
      const exists = prev.permissions?.find(
        (p: any) => normalizeCapabilityKey(p.type) === canon || p.type?.toLowerCase() === type.toLowerCase()
      );
      if (exists) {
        return {
          ...prev,
          permissions: prev.permissions?.filter(
            (p: any) => normalizeCapabilityKey(p.type) !== canon && p.type?.toLowerCase() !== type.toLowerCase()
          ),
        };
      } else {
        const defaultPurpose = formatCompliantPurpose(type, '', prev.name);
        return {
          ...prev,
          permissions: [
            ...(prev.permissions || []),
            { type, purpose: defaultPurpose, termsUrl: '' },
          ],
        };
      }
    });
  };

  const handlePermissionFieldChange = (type: string, field: string, value: any) => {
    const canon = normalizeCapabilityKey(type);
    setFormData((prev: any) => ({
      ...prev,
      permissions: (prev.permissions || []).map((p: any) =>
        normalizeCapabilityKey(p.type) === canon || p.type?.toLowerCase() === type.toLowerCase()
          ? { ...p, [field]: value }
          : p
      ),
    }));
  };

  const handleDomainVerified = (data: any) => {
    const isVerified = Boolean(data.verified === true || data.isDomainVerified === true);
    setFormData((prev) => ({
      ...prev,
      isDomainVerified: isVerified,
      domainVerifiedAt: isVerified ? data.domainVerifiedAt || new Date().toISOString() : undefined,
      verificationToken: data.verificationToken || prev.verificationToken,
      integrationConfigWebView: {
        productionUrl: prev.integrationConfigWebView?.productionUrl || '',
        ...prev.integrationConfigWebView,
        verificationToken:
          data.verificationToken || prev.integrationConfigWebView?.verificationToken,
        allowedDomains:
          data.allowedDomains && Array.isArray(data.allowedDomains)
            ? data.allowedDomains.join(', ')
            : prev.integrationConfigWebView?.allowedDomains || '',
      },
    }));
    if (formData.integrationMethod === IntegrationMethod.WEBVIEW) {
      setLocalErrors((prev) => {
        const next = { ...prev };
        if (isVerified) {
          delete next['integrationConfigWebView.domainVerification'];
        } else {
          next['integrationConfigWebView.domainVerification'] =
            'Domain ownership has not been verified. Please host the verification association file and verify domain ownership before proceeding to the next step.';
        }
        return next;
      });
    }
  };

  /** Validates every section behind a wizard step. */
  const validateStep = async (wizardStep: number) => {
    let ok = true;
    for (const section of STEP_SECTIONS[wizardStep - 1] || []) {
      ok = (await validateSection(section)) && ok;
    }
    return ok;
  };

  const validateSection = async (currentStep: number) => {
    const result = await validateMiniAppStep(currentStep, {
      ...formData,
      pendingArchiveFile: pendingArchiveFile || undefined,
      pendingIosFile: pendingIosFile || undefined,
      pendingAndroidFile: pendingAndroidFile || undefined,
    } as any);
    if (!result.isValid) {
      setLocalErrors((prev) => ({ ...prev, ...result.errors }));
    } else {
      setLocalErrors((prev) => {
        const next = { ...prev };
        Object.keys(result.errors).forEach((k) => delete next[k]);
        return next;
      });
      if (result.detectedPermissions) {
        setFormData((prev) => ({ ...prev, permissions: result.detectedPermissions }));
      }
    }
    return result.isValid;
  };

  const nextStep = async () => {
    setIsSubmitting(true);
    const valid = await validateStep(step);
    // Name is set on step 1; for Deep link / Flutter / Native SDK the App ID is
    // re-derived from the package name on Integration (step 2), so re-check both there.
    const unique = step === 1 || step === 2 ? await ensureUnique() : true;
    const stepOk = valid && isCurrentStepComplete && unique;
    setIsSubmitting(false);
    if (stepOk) {
      setErrorSteps((prev) => ({ ...prev, [step]: false }));
      setStep((prev) => prev + 1);
    } else {
      setErrorSteps((prev) => ({ ...prev, [step]: true }));
      if (!valid || !isCurrentStepComplete) {
        toast.warning('Fix the highlighted fields on this step to continue.', 'Cannot continue yet');
      }
      if (typeof window !== 'undefined') {
        const mainEl = document.querySelector('main');
        if (mainEl && mainEl.scrollTop > 0) {
          mainEl.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    }
  };

  const selectStep = async (targetStep: number) => {
    if (targetStep === step || isSubmitting) return;
    if (targetStep < step) {
      setStep(targetStep);
      return;
    }
    if (!isCurrentStepComplete) {
      toast.warning('Fill in the missing fields to continue.', 'Missing information');
      await validateStep(step);
      setErrorSteps((prev) => ({ ...prev, [step]: true }));
      return;
    }
    setIsSubmitting(true);
    const valid = await validateStep(step);
    const unique = valid && (step === 1 || step === 2) ? await ensureUnique() : true;
    setIsSubmitting(false);
    if (valid && unique) {
      setErrorSteps((prev) => ({ ...prev, [step]: false }));
      setStep(targetStep);
    } else if (!valid) {
      setErrorSteps((prev) => ({ ...prev, [step]: true }));
      toast.warning('Fix the highlighted fields on this step to continue.', 'Cannot continue yet');
    }
  };

  const prevStep = () => setStep((prev) => prev - 1);

  /**
   * Sends the chosen Native SDK files to MinIO quarantine once the mini app
   * exists, then forgets them so a retry does not send them twice.
   */
  const sendSdkFiles = async (appId: string, payload: Partial<CreateMiniAppDto>) => {
    if (payload.integrationMethod !== IntegrationMethod.NATIVE_SDK) return;
    if (!pendingIosFile && !pendingAndroidFile) return;
    const failed = await uploadPendingSdkFiles(
      appId,
      { ios: pendingIosFile, android: pendingAndroidFile },
      payload.integrationConfigNativeSdk as any,
    );
    if (!failed.includes('iOS')) setPendingIosFile(null);
    if (!failed.includes('Android')) setPendingAndroidFile(null);
    if (failed.length) {
      toast.error(`The ${failed.join(' and ')} SDK file could not be uploaded. Open the mini app and upload it again.`);
    }
  };

  const handleSaveDraft = async () => {
    setIsSubmitting(true);
    if (!(await ensureUnique())) {
      setIsSubmitting(false);
      return;
    }
    const sdkFiles = { ios: pendingIosFile, android: pendingAndroidFile };
    const payload = await prepareDraftPayload(formData, pendingArchiveFile, sdkFiles);

    try {
      const existingId = draftId || modalState.createdId;
      const draft = existingId
        ? await miniappsApi.update(existingId, payload)
        : await miniappsApi.createDraft(payload);
      try {
        if (typeof window !== 'undefined') {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        }
      } catch (_) {}
      setHasRestoredDraft(false);
      setDraftSavedAt(null);

      if (draft?.id || existingId) {
        await sendSdkFiles(draft?.id || existingId!, payload);
      }
      toast.success('Draft saved successfully.');
      router.push('/miniapps');
    } catch (err: any) {
      setIsSubmitting(false);
      const msg = err?.response?.data?.message || err?.message || 'Failed to save draft.';
      toast.error(msg, 'Save Draft Failed');
    }
  };

  // After submitting: re-read the new app whenever the backend reports scan
  // progress on it, until the scan settles (5 minute limit)
  const [watchingId, setWatchingId] = useState<string | null>(null);
  const checkRegistration = useCallback(async () => {
    const appId = watchingId;
    if (!appId) return;
    try {
      const appData = await miniappsApi.getById(appId);
      if (appData) {
        if (appData.validationStages) {
          setModalState((prev) => ({
            ...prev,
            stages: appData.validationStages,
          }));
        }

        const statusUpper = (appData.status || '').toUpperCase();
        const valStatusUpper = (appData.validationStatus || '').toUpperCase();

        if (
          statusUpper === 'PROCESSING' ||
          ['RUNNING', 'QUEUED', 'PENDING'].includes(valStatusUpper)
        ) {
          return;
        }

        const hasValidationIssues =
          valStatusUpper === 'FAILED' ||
          (appData.validationErrors && Object.keys(appData.validationErrors).length > 0) ||
          (appData.issues && appData.issues.length > 0);

        if (hasValidationIssues) {
          setWatchingId(null);
          const displayErrors = extractValidationErrors(appData);

          setModalState({
            isOpen: true,
            status: 'error',
            message:
              'Security audit identified blocking issues. Please review and resolve the flagged violations.',
            errors: displayErrors,
            createdId: appId,
            integrationMethod: appData.integrationMethod || formData.integrationMethod,
            securityChecks: appData.securityChecks || formData.securityChecks,
          });
          setIsSubmitting(false);
        } else {
          setWatchingId(null);
          try {
            if (typeof window !== 'undefined') {
              localStorage.removeItem(DRAFT_STORAGE_KEY);
            }
          } catch (_) {}
          setHasRestoredDraft(false);
          setDraftSavedAt(null);
          setModalState((prev) => ({ ...prev, isOpen: true, status: 'success' }));
          setTimeout(() => router.push(`/miniapps/${appId}`), 1200);
        }
      }
    } catch (_) {}
  }, [watchingId, router, formData.integrationMethod, formData.securityChecks]);
  useLiveRefresh(forMiniApp([watchingId], ['miniapp', 'scan', 'issue']), checkRegistration, {
    enabled: Boolean(watchingId),
    debounceMs: 250,
  });
  const onScanStage = useCallback(
    (data: any) => {
      if (data && watchingId && data.miniAppId === watchingId) void checkRegistration();
    },
    [watchingId, checkRegistration],
  );
  useLiveEvent('miniapp.stage_updated', onScanStage, Boolean(watchingId));
  useEffect(() => {
    if (!watchingId) return;
    const appId = watchingId;
    void checkRegistration();
    const limit = setTimeout(() => {
      setWatchingId(null);
      setModalState({
        isOpen: true,
        status: 'error',
        message: 'Validation timed out.',
        createdId: appId,
      });
      setIsSubmitting(false);
    }, 300000);
    return () => clearTimeout(limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchingId]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setIsSubmitting(true);

    const nextErrorSteps: Record<number, boolean> = {};
    let firstInvalidStep: number | null = null;
    for (let s = 1; s < TOTAL_STEPS; s++) {
      const valid = await validateStep(s);
      if (!valid) {
        nextErrorSteps[s] = true;
        if (firstInvalidStep === null) firstInvalidStep = s;
      }
    }
    setErrorSteps(nextErrorSteps);

    if (firstInvalidStep !== null) {
      setIsSubmitting(false);
      const missingItems = getWizardStepMissing(firstInvalidStep, formData, pendingArchiveFile);
      const stepLabel = STEP_TITLES[firstInvalidStep - 1] || `Step ${firstInvalidStep}`;
      const detail =
        missingItems.length > 0
          ? `Add ${joinMissing(missingItems)}.`
          : 'Please fix the highlighted required fields.';
      toast.error(`Step ${firstInvalidStep} (${stepLabel}): ${detail}`, 'Incomplete Information');
      setStep(firstInvalidStep);
      return;
    }

    if (!(await ensureUnique())) {
      setIsSubmitting(false);
      setErrorSteps((prev) => ({ ...prev, 1: true }));
      toast.error('Step 1 (Basic Information): Please use a unique MiniApp name and App ID.', 'Validation Error');
      setStep(1);
      return;
    }

    setModalState((prev) => ({ isOpen: true, status: 'loading', createdId: prev.createdId }));
    let payload: Awaited<ReturnType<typeof prepareSubmitPayload>>;
    try {
      payload = await prepareSubmitPayload(formData, pendingArchiveFile, {
        ios: pendingIosFile,
        android: pendingAndroidFile,
      });
    } catch (err) {
      // The archive did not reach MinIO: stop here instead of submitting without it
      setModalState((prev) => ({
        isOpen: true,
        status: 'error',
        message: err instanceof Error ? err.message : 'The package archive could not be uploaded.',
        createdId: prev.createdId,
      }));
      setIsSubmitting(false);
      return;
    }

    try {
      let appId: string | undefined;
      let resData: any;
      if (modalState.createdId) {
        // Existing draft (or live app requesting a new version): save the
        // latest form data first, then explicitly submit it for review so the
        // scan and its progress modal start.
        resData = await miniappsApi.update(modalState.createdId, payload);
        appId = resData?.id || modalState.createdId;
        await miniappsApi.triggerAction(appId as string, 'submit');
      } else {
        resData = await miniappsApi.create(payload);
        appId = resData?.id;
      }

      if (appId) {
        setModalState((prev) => ({
          ...prev,
          isOpen: true,
          status: 'loading',
          createdId: appId,
          integrationMethod: formData.integrationMethod,
          securityChecks: formData.securityChecks,
        }));
        await sendSdkFiles(appId, payload);
        // Followed live until the scan settles (see checkRegistration)
        setWatchingId(appId);
      }
    } catch (error: any) {
      let errorsObj: Record<string, string> | undefined = undefined;
      if (Array.isArray(error?.message)) {
        errorsObj = {};
        const errs = errorsObj as Record<string, string>;
        error.message.forEach((msg: string) => {
          const field = msg.split(' ')[0];
          errs[field] = msg;
        });
      }
      setModalState({
        isOpen: true,
        status: 'error',
        message: Array.isArray(error?.message)
          ? undefined
          : error?.message || 'Failed to register mini app.',
        errors: errorsObj,
      });
      setIsSubmitting(false);
    }
  };

  const handleConfirmUnsupported = async () => {
    const unsupported = (formData.permissions || []).filter(
      (p: any) => !allowedCapabilityKeys.includes(normalizeCapabilityKey(p.type || ''))
    );
    for (const perm of unsupported) {
      try {
        await permissionsApi.createProposal({
          permissionKey: perm.type,
          permissionName: perm.type,
          description:
            perm.purpose || `Capability requested for MiniApp "${formData.name || 'Draft MiniApp'}"`,
          metadata: {
            miniAppName: formData.name,
            miniAppId: formData.appId,
            purpose: perm.purpose,
            requestedSource: 'MINIAPP_REGISTRATION_WIZARD',
          },
        });
      } catch (e) {
        console.warn('Failed to auto-create permission proposal on proceed:', e);
      }
    }
    toast.success('Capability proposal submitted! Admins can now review and inject code.');
    setShowUnsupportedModal(false);
    setStep(STEP_SECTIONS.findIndex((secs) => secs.includes(5)) + 1);
  };

  const handleFixLater = async () => {
    setModalState((prev) => ({ ...prev, status: 'loading' }));
    const payload = { ...formData };
    if (payload.integrationMethod !== 'WEBVIEW') delete payload.integrationConfigWebView;
    if (payload.integrationMethod !== 'FLUTTER_PACKAGE') {
      delete payload.integrationConfigFlutter;
    } else if (payload.integrationConfigFlutter) {
      payload.integrationConfigFlutter = sanitizeFlutterConfigForSubmit(
        payload.integrationConfigFlutter,
      ) as FlutterPackageConfigDto;
    }

    try {
      await miniappsApi.createDraft(payload);
      try {
        if (typeof window !== 'undefined') {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        }
      } catch (_) {}
      setHasRestoredDraft(false);
      setDraftSavedAt(null);
      setModalState({ isOpen: false, status: 'success' });
      router.push('/miniapps');
    } catch (e: any) {
      setModalState((prev) => ({
        ...prev,
        status: 'error',
        message: e?.message || 'Failed to save draft',
      }));
    }
  };

  return {
    formData,
    setFormData,
    step,
    setStep,
    selectStep,
    nextStep,
    prevStep,
    isCurrentStepComplete,
    missingForStep,
    completionMap,
    errorSteps,
    maxVisitedStep,
    isSubmitting,
    setIsSubmitting,
    modalState,
    setModalState,
    localErrors,
    allErrors,
    hasErrors,
    customPermission,
    setCustomPermission,
    showPreview,
    setShowPreview,
    previewUrl,
    setPreviewUrl,
    showUnsupportedModal,
    setShowUnsupportedModal,
    handleChange,
    handleWebViewChange,
    handleFlutterChange,
    handleUpdateFlutterConfig,
    handleNativeSdkChange,
    handleUpdateNativeSdkConfig,
    handleDeepLinkChange,
    handleDomainVerified,
    togglePermission,
    handlePermissionFieldChange,
    handleSaveDraft,
    handleSubmit,
    handleConfirmUnsupported,
    handleFixLater,
    hasRestoredDraft,
    draftSavedAt,
    handleDiscardDraft,
    allowedCapabilityKeys,
  };
}
