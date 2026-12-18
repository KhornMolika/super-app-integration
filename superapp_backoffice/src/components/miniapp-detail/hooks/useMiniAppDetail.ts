'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { forMiniApp, useLiveEvent, useLiveRefresh } from '@/lib/realtime';
import { miniappsApi, superAppApi, unwrapItem } from '@/api';
import { toast } from '@/components/ui/Toast';
import { validateUrlFormat } from '@/components/ui/ValidatedUrlInput';
import { missingArtifactFiles } from '@/lib/miniapp-form.validator';
import { formatCompliantPurpose, normalizeCapabilityKey } from '@/components/forms/CapabilitiesForm';
import { IntegrationMethod, NativeSdkConfigDto, SourceType } from '@/types/miniapp.types';
import { SubmissionModalState } from '@/components/ui/SubmissionModal';
import { BuildProgressModalState } from '@/components/ui/BuildProgressModal';
import { MiniAppDetailFormData, INITIAL_MINIAPP_FORM_DATA } from '../types';
import { hasAccess, toAccessLevel } from '@/lib/miniappAccess';
import {
  clearGitFieldsForArtifact,
  sanitizeFlutterConfigForSubmit,
  GIT_ONLY_FLUTTER_KEYS,
} from '@/components/miniapp-register/utils/flutterConfig.utils';

export function useMiniAppDetail(
  id: string,
  can: (permission: string) => boolean,
  canViewBuildProgress = true,
) {
  const router = useRouter();

  const [formData, setFormData] = useState<MiniAppDetailFormData>(INITIAL_MINIAPP_FORM_DATA);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  const [isEditingUnlocked, setIsEditingUnlocked] = useState(false);
  const [latestTestVersion, setLatestTestVersion] = useState<string>('v0.0.1');
  const [pendingArchiveFile, setPendingArchiveFile] = useState<File | null>(null);

  const [showPreview, setShowPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [customPermission, setCustomPermission] = useState('');

  const [modalState, setModalState] = useState<SubmissionModalState>({ isOpen: false, status: 'loading' });
  const [buildModalState, setBuildModalState] = useState<BuildProgressModalState>({
    isOpen: false,
    status: 'building',
  });
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);

  // Field Validation & Uniqueness check
  useEffect(() => {
    const errors: Record<string, string> = {};
    if (formData.appId && !/^[a-z0-9_.-]+$/.test(formData.appId)) {
      errors.appId = 'MiniApp ID can only contain lowercase letters, numbers, and underscores (e.g. miniapp_8f32a1)';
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

    if (formData.integrationMethod === IntegrationMethod.WEBVIEW && formData.integrationConfigWebView?.productionUrl) {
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
              /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(window.location.hostname))));

      if (!isDev) {
        if (!prodUrl.startsWith('https://')) {
          errors['integrationConfigWebView.productionUrl'] = 'Production URL must use HTTPS in PROD mode.';
        } else if (prodUrl.includes('localhost') || prodUrl.includes('127.0.0.1')) {
          errors['integrationConfigWebView.productionUrl'] = 'Production URL cannot be localhost in PROD mode.';
        }
      }
    }

    setLocalErrors(errors);

    if (formData.appId || formData.name) {
      const timeoutId = setTimeout(async () => {
        try {
          const paramsToCheck: { appId?: string; name?: string; excludeId?: string } = {};
          if (formData.appId && !errors.appId) paramsToCheck.appId = formData.appId;
          if (formData.name && !errors.name) paramsToCheck.name = formData.name;

          if (paramsToCheck.appId || paramsToCheck.name) {
            // Send the row UUID when known; the backend also resolves slugs/App IDs.
            paramsToCheck.excludeId = formData.id || id || undefined;
            const data = await miniappsApi.checkExists(paramsToCheck);
            if (data) {
              setLocalErrors((prev) => {
                const newErrors = { ...prev };
                if (data.appIdExists) newErrors.appId = 'This MiniApp ID is already taken.';
                if (data.nameExists) newErrors.name = 'This MiniApp Name is already taken.';
                return newErrors;
              });
            }
          }
        } catch (_) { }
      }, 600);
      return () => clearTimeout(timeoutId);
    }
  }, [formData.appId, formData.name, formData.ownerEmail, formData.supportEmail, formData.logo, formData.integrationMethod, formData.integrationConfigWebView?.productionUrl, id, formData.id]);

  // Aggregate active integration errors
  const rawErrors = { ...localErrors, ...(formData.validationErrors || {}) };
  const allErrors = Object.entries(rawErrors).reduce((acc, [key, val]) => {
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
      formData.integrationMethod !== IntegrationMethod.DEEP_LINK &&
      key.startsWith('integrationConfigDeepLink')
    ) {
      return acc;
    }
    if (
      formData.integrationMethod !== IntegrationMethod.NATIVE_SDK &&
      key.startsWith('integrationConfigNativeSdk')
    ) {
      return acc;
    }
    acc[key] = val;
    return acc;
  }, {} as Record<string, string>);

  const hasErrors = Object.keys(allErrors).length > 0;
  // Editing needs the role permission and EDIT on this app (owner, Developer or
  // Maintainer collaborator, org admin): the API refuses the save otherwise
  const isEditable =
    can('miniapp:update') &&
    hasAccess(toAccessLevel((formData as any).myAccess), 'EDIT') &&
    isEditingUnlocked;

  const formDataIdRef = useRef(formData?.id);
  useEffect(() => {
    formDataIdRef.current = formData?.id;
  }, [formData?.id]);

  // Fetch MiniApp Configuration
  const fetchApp = useCallback(async (isRetry = false, isSilent = false) => {
    if (!id || id === 'superapp') return;
    // If formData already has an id (data has already been loaded), always treat background fetches as silent
    // to prevent unmounting the page / triggering full-screen loading spinners.
    const silent = isSilent || Boolean(formDataIdRef.current);
    if (!silent) setIsLoading(true);
    if (!isRetry && !silent) setFetchError(null);

    try {
      const raw = await miniappsApi.getById(id);
      const data = unwrapItem(raw);
      if (data && data.id) {
        setFetchError(null);
        setHasRemoteChanges(false);
        const activeOrRev = data.pendingRevision ? { ...data, ...data.pendingRevision } : data;
        setFormData({
          ...data,
          ...activeOrRev,
          versionStage:
            data.pendingRevision?.revisionStatus ?? data.versionStage ?? null,
          pendingRevision: data.pendingRevision,
          homeWidget: activeOrRev.homeWidget ?? null,
          permissions: Array.isArray(activeOrRev.permissions) ? activeOrRev.permissions : [],
          integrationConfigWebView: activeOrRev.integrationMethod === IntegrationMethod.WEBVIEW ? {
            ...activeOrRev.integrationConfig,
            allowedDomains: Array.isArray(activeOrRev.integrationConfig?.allowedDomains)
              ? activeOrRev.integrationConfig.allowedDomains.join(', ')
              : (activeOrRev.integrationConfig?.allowedDomains || ''),
          } : { productionUrl: '', allowedDomains: '', stagingUrl: '' },
          integrationConfigFlutter: activeOrRev.integrationMethod === IntegrationMethod.FLUTTER_PACKAGE ? activeOrRev.integrationConfig : { sourceType: SourceType.ARTIFACT, packageName: '', versionConstraint: '' },
          integrationConfigDeepLink: activeOrRev.integrationMethod === IntegrationMethod.DEEP_LINK ? activeOrRev.integrationConfig : { urlScheme: '', packageName: '', bundleId: '', appStoreUrl: '', playStoreUrl: '', webFallbackUrl: '' },
          integrationConfigNativeSdk: activeOrRev.integrationMethod === IntegrationMethod.NATIVE_SDK ? (activeOrRev.integrationConfig || {}) : {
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
        });

        // Ecosystem test version
        try {
          const eco = await superAppApi.getEcosystemStatus();
          if (eco && (eco.superAppTestVersion || eco.superAppVersion)) {
            setLatestTestVersion(eco.superAppTestVersion || eco.superAppVersion);
          }
        } catch (_) { }

        // Auto-open Sandbox Preview if query param indicates
        if (typeof window !== 'undefined') {
          const urlParams = new URLSearchParams(window.location.search);
          if (
            urlParams.get('preview') === 'true' ||
            urlParams.get('preview') === '1' ||
            urlParams.get('sandbox') === 'true' ||
            urlParams.get('tab') === 'sandbox' ||
            urlParams.get('tab') === 'preview'
          ) {
            if (activeOrRev.integrationMethod === IntegrationMethod.WEBVIEW) {
              setPreviewUrl(activeOrRev.integrationConfig?.productionUrl || '');
            } else if (activeOrRev.integrationMethod === IntegrationMethod.DEEP_LINK) {
              setPreviewUrl(
                activeOrRev.integrationConfig?.urlScheme ||
                (activeOrRev as any).integrationConfig?.urlScheme ||
                'app://open',
              );
            } else {
              const conf = activeOrRev.integrationConfig;
              const nexusBase = (process.env.NEXT_PUBLIC_NEXUS_URL || 'http://localhost:8081').replace(/\/+$/, '');
              const target =
                conf?.sourceType === SourceType.GIT
                  ? conf.gitUrl || ''
                  : `${nexusBase}/repository/pub-group/api/packages/${conf?.packageName || 'ma_flutter_trust_regulator'}`;
              setPreviewUrl(target);
            }
            setShowPreview(true);
          }
        }
      } else {
        if (!isRetry) {
          setTimeout(() => fetchApp(true, isSilent), 500);
          return;
        }
        setFetchError('MiniApp not found or failed to load configuration.');
        toast.error('Failed to fetch mini app details.', 'Load Failed');
      }
    } catch (error: any) {
      if (!isRetry) {
        setTimeout(() => fetchApp(true, isSilent), 500);
        return;
      }
      setFetchError(error?.message || 'Error connecting to backend.');
      toast.error('Error connecting to backend.', 'Connection Error');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchApp();
  }, [fetchApp]);

  // Builds: refreshed whenever the backend reports a change to this app's builds
  const isBuilding =
    (formData.status === 'BUILDING' && formData.buildStatus !== 'FAILED') ||
    (buildModalState.isOpen && buildModalState.status === 'building');
  const refreshBuild = useCallback(async () => {
    if (isSubmitting) return;

    try {
      const updated = await miniappsApi.getById(id);
      if (updated) {
        setFormData((prev: any) => ({
          ...prev,
          ...updated,
          status: updated.status || prev.status,
          buildStages: updated.buildStages || prev.buildStages,
          buildStatus: updated.buildStatus || prev.buildStatus,
          buildError: updated.buildError || prev.buildError,
          activeTestVersion: updated.activeTestVersion || prev.activeTestVersion,
        }));

        if (canViewBuildProgress) setBuildModalState((prev) => {
          if (!prev.isOpen) return prev;

          const hasFailedStage =
            updated.buildStages &&
            Object.values(updated.buildStages).some(
              (s: any) => s?.status === 'FAILED',
            );
          const isFailed =
            updated.status === 'BUILD_FAILED' ||
            updated.buildStatus === 'FAILED' ||
            Boolean(updated.buildError) ||
            hasFailedStage;

          // Priority 1: If failed, immediately stop spinner and transition to error state
          if (isFailed) {
            return {
              ...prev,
              status: 'error',
              stages: updated.buildStages || prev.stages,
              errorMessage:
                updated.buildError ||
                prev.errorMessage ||
                (Object.values(updated.buildStages || {}).find(
                  (s: any) => s?.status === 'FAILED',
                ) as any)?.details ||
                'The SuperApp Fastlane build pipeline encountered an error. Check Jenkins console for details.',
              releaseVersion: updated.activeTestVersion || prev.releaseVersion,
            };
          }

          // Priority 2: If actively building, keep spinner running (even if app.status is TESTING during a rebuild)
          const hasRunningStage =
            updated.buildStages &&
            Object.values(updated.buildStages).some(
              (s: any) => s?.status === 'RUNNING',
            );
          const isCurrentlyBuilding =
            updated.status === 'BUILDING' ||
            updated.buildStatus === 'BUILDING' ||
            updated.buildStatus === 'QUEUED' ||
            updated.buildStatus === 'RUNNING' ||
            Boolean(hasRunningStage);

          if (isCurrentlyBuilding) {
            return {
              ...prev,
              status: 'building',
              stages: updated.buildStages || prev.stages,
              releaseVersion: updated.activeTestVersion || prev.releaseVersion,
            };
          }

          // Priority 3: If completed, transition to success
          const isSuccess =
            updated.buildStatus === 'COMPLETED' ||
            updated.buildStatus === 'SUCCESS' ||
            (updated.status === 'TESTING' && updated.buildStatus !== 'BUILDING');
          if (isSuccess) {
            return {
              ...prev,
              status: 'success',
              stages: updated.buildStages || prev.stages,
              releaseVersion: updated.activeTestVersion || prev.releaseVersion,
            };
          }

          return {
            ...prev,
            stages: updated.buildStages || prev.stages,
            releaseVersion: updated.activeTestVersion || prev.releaseVersion,
          };
        });
      }
    } catch (_) {}
  }, [isSubmitting, id, canViewBuildProgress]);
  useLiveRefresh(forMiniApp([id, formData.id], ['build', 'miniapp']), refreshBuild, {
    enabled: isBuilding,
    debounceMs: 250,
  });

  // Detailed build pushes for this app, applied as they arrive
  const isThisApp = useCallback(
    (data: any) =>
      Boolean(data) &&
      [data.miniAppId, data.appId].some((v) => Boolean(v) && (v === id || v === formData.id)),
    [id, formData.id],
  );
  const onBuildStage = useCallback(
    (data: any) => {
      if (!isThisApp(data)) return;
      if (data.stage) {
        const isStageFailed = data.stage.status === 'FAILED';
        if (canViewBuildProgress) setBuildModalState((prev) => {
          const currentStages = {
            ...(prev.stages || {}),
            [data.stage.id]: data.stage,
          };
          return {
            ...prev,
            status: isStageFailed ? 'error' : prev.status,
            stages: currentStages,
            errorMessage: isStageFailed
              ? data.stage.details || 'Build stage failed in Jenkins'
              : prev.errorMessage,
          };
        });

        setFormData((prev: any) => {
          const currentStages = {
            ...(prev.buildStages || {}),
            [data.stage.id]: data.stage,
          };
          return {
            ...prev,
            buildStages: currentStages,
            buildStatus: isStageFailed ? 'FAILED' : prev.buildStatus,
            buildError: isStageFailed
              ? data.stage.details || prev.buildError
              : prev.buildError,
          };
        });
      }
    },
    [isThisApp, canViewBuildProgress],
  );
  const onBuildCompleted = useCallback(
    (data: any) => {
      if (!isThisApp(data)) return;
      const isFailed = data.status === 'FAILED' || Boolean(data.error);
      const errorMsg =
        data.error ||
        data.errorMessage ||
        (isFailed ? 'SuperApp compilation failed.' : undefined);

      if (canViewBuildProgress) setBuildModalState((prev) => ({
        ...prev,
        status: isFailed ? 'error' : 'success',
        errorMessage: errorMsg,
        releaseVersion: data.releaseVersion || prev.releaseVersion,
      }));

      setFormData((prev: any) => ({
        ...prev,
        status: isFailed ? prev.status : 'TESTING',
        buildStatus: isFailed ? 'FAILED' : 'SUCCESS',
        buildError: isFailed ? errorMsg : null,
        activeTestVersion: data.releaseVersion || prev.activeTestVersion,
      }));

      fetchApp(false);
    },
    [isThisApp, fetchApp, canViewBuildProgress],
  );
  useLiveEvent('miniapp.build_stage_updated', onBuildStage, Boolean(id));
  useLiveEvent('miniapp.build_completed', onBuildCompleted, Boolean(id));

  // Anything else that changes this app (review decisions, issues, versions,
  // team, another admin's edit). Never over a form being edited: the page is
  // told instead, and the user chooses when to reload.
  const [hasRemoteChanges, setHasRemoteChanges] = useState(false);
  const refreshQuietly = useCallback(() => fetchApp(false, true), [fetchApp]);
  useLiveRefresh(forMiniApp([id, formData.id]), refreshQuietly, {
    enabled: Boolean(id) && !isEditingUnlocked && !isSubmitting,
  });
  const flagRemoteChange = useCallback(() => setHasRemoteChanges(true), []);
  useLiveRefresh(forMiniApp([id, formData.id], ['miniapp', 'version']), flagRemoteChange, {
    enabled: Boolean(id) && isEditingUnlocked && !isSubmitting,
  });

  // After a save that starts a scan: re-read the app whenever the backend
  // reports progress on it, until the scan settles (5 minute limit)
  const [awaitingValidation, setAwaitingValidation] = useState(false);
  const checkValidation = useCallback(async () => {
    try {
      const appData = await miniappsApi.getById(id);
      if (appData) {
        setFormData((prev: any) => ({
          ...appData,
          permissions: Array.isArray(appData.permissions) ? appData.permissions : prev.permissions,
          integrationConfigWebView: appData.integrationMethod === IntegrationMethod.WEBVIEW ? appData.integrationConfig : prev.integrationConfigWebView,
          integrationConfigFlutter: appData.integrationMethod === IntegrationMethod.FLUTTER_PACKAGE ? appData.integrationConfig : prev.integrationConfigFlutter,
          integrationConfigDeepLink: appData.integrationMethod === IntegrationMethod.DEEP_LINK ? appData.integrationConfig : prev.integrationConfigDeepLink,
          integrationConfigNativeSdk: appData.integrationMethod === IntegrationMethod.NATIVE_SDK ? appData.integrationConfig : prev.integrationConfigNativeSdk,
        }));

        if (appData.validationStages || appData.securityChecks) {
          setModalState((prev) => ({
            ...prev,
            stages: appData.validationStages ?? prev.stages,
            securityChecks: appData.securityChecks ?? prev.securityChecks,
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

        const hasValidationErrors =
          valStatusUpper === 'FAILED' ||
          (appData.validationErrors && Object.keys(appData.validationErrors).length > 0) ||
          (Array.isArray(appData.issues) && appData.issues.length > 0);

        setAwaitingValidation(false);
        setModalState((prev) => ({
          ...prev,
          isOpen: prev.isOpen,
          status: statusUpper === 'REJECTED' || hasValidationErrors ? 'error' : 'success',
          message:
            statusUpper === 'REJECTED' || hasValidationErrors
              ? 'Security audit identified blocking issues. Please review and resolve the flagged violations.'
              : undefined,
          errors: appData.validationErrors,
          stages: appData.validationStages ?? prev.stages,
          securityChecks: appData.securityChecks ?? prev.securityChecks,
        }));
        setIsSubmitting(false);
        setIsEditingUnlocked(false);
        fetchApp();
      }
    } catch (_) { }
  }, [id, fetchApp]);
  /** Opens the shared scan-progress modal and follows the scan until it settles. */
  const startValidationWatch = useCallback(() => {
    setModalState({
      isOpen: true,
      status: 'loading',
      createdId: formDataIdRef.current || id,
      integrationMethod: formData.integrationMethod,
      securityChecks: formData.securityChecks,
      stages: formData.validationStages,
    });
    setAwaitingValidation(true);
  }, [id, formData.integrationMethod, formData.securityChecks, formData.validationStages]);
  useLiveRefresh(forMiniApp([id, formData.id], ['miniapp', 'scan', 'issue']), checkValidation, {
    enabled: awaitingValidation,
    debounceMs: 250,
  });
  const onScanStage = useCallback(
    (data: any) => {
      if (isThisApp(data)) void checkValidation();
    },
    [isThisApp, checkValidation],
  );
  useLiveEvent('miniapp.stage_updated', onScanStage, awaitingValidation);
  useEffect(() => {
    if (!awaitingValidation) return;
    void checkValidation();
    const limit = setTimeout(() => {
      setAwaitingValidation(false);
      setModalState((prev) => ({
        ...prev,
        isOpen: prev.isOpen,
        status: 'error',
        message: 'Validation timed out.',
      }));
      setIsSubmitting(false);
      setIsEditingUnlocked(false);
      fetchApp();
    }, 300000);
    return () => clearTimeout(limit);
  }, [awaitingValidation, checkValidation, fetchApp]);

  // Form field change handlers
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const fieldName = e.target.name;
    const fieldValue = e.target.value;

    if (fieldName === 'organization') {
      setFormData((prev) => ({
        ...prev,
        organization: fieldValue,
      }));
      return;
    }
    if (fieldName === 'organizationCode') {
      setFormData((prev) => ({
        ...prev,
        organizationCode: fieldValue,
      }));
      return;
    }
    if (fieldName === 'integrationMethod') {
      const newMethod = e.target.value;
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
    }
    setFormData((prev) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        delete nextValidationErrors[fieldName];
        if (fieldName === 'integrationMethod' && e.target.value !== IntegrationMethod.WEBVIEW) {
          delete nextValidationErrors['integrationConfigWebView.domainVerification'];
          delete nextValidationErrors['integrationConfigWebView.productionUrl'];
        }
      }
      return {
        ...prev,
        [fieldName]: e.target.value,
        validationErrors: nextValidationErrors,
      };
    });
  };

  const handleWebViewChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fieldName = e.target.name;
    const isProdUrlChange = fieldName === 'productionUrl';
    setFormData((prev) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        delete nextValidationErrors[`integrationConfigWebView.${fieldName}`];
      }
      return {
        ...prev,
        isDomainVerified: isProdUrlChange ? false : prev.isDomainVerified,
        integrationConfigWebView: { ...prev.integrationConfigWebView!, [fieldName]: e.target.value },
        validationErrors: nextValidationErrors,
      };
    });
    if (isProdUrlChange && formData.integrationMethod === IntegrationMethod.WEBVIEW) {
      setLocalErrors((prev) => ({
        ...prev,
        'integrationConfigWebView.domainVerification':
          'Domain ownership has not been verified. Please verify domain ownership before submitting.',
      }));
    }
  };

  const handleFlutterChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const fieldName = e.target.name;
    setFormData((prev) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        delete nextValidationErrors[`integrationConfigFlutter.${fieldName}`];
      }
      return {
        ...prev,
        integrationConfigFlutter: { ...prev.integrationConfigFlutter!, [fieldName]: e.target.value },
        validationErrors: nextValidationErrors,
      };
    });
  };

  const handleUpdateFlutterConfig = (
    updates: Record<string, any>,
    extraData?: { archiveFile?: File; detectedPermissions?: any[] },
  ) => {
    if (extraData?.archiveFile) {
      setPendingArchiveFile(extraData.archiveFile);
    } else if (updates.sourceType === SourceType.GIT) {
      // Switched to Git: an archive picked earlier must not be uploaded and scanned
      setPendingArchiveFile(null);
    }
    setFormData((prev: any) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        Object.keys(updates).forEach((k) => {
          delete nextValidationErrors[`integrationConfigFlutter.${k}`];
        });
        if (updates.sourceType === SourceType.ARTIFACT) {
          GIT_ONLY_FLUTTER_KEYS.forEach((k) => {
            delete nextValidationErrors[`integrationConfigFlutter.${k}`];
          });
        }
      }
      const mergedFlutter = { ...(prev.integrationConfigFlutter || {}), ...updates };
      const nextFlutter =
        updates.sourceType === SourceType.ARTIFACT || mergedFlutter.sourceType !== SourceType.GIT
          ? clearGitFieldsForArtifact(mergedFlutter)
          : mergedFlutter;
      return {
        ...prev,
        integrationConfigFlutter: nextFlutter,
        permissions:
          extraData?.detectedPermissions && extraData.detectedPermissions.length > 0
            ? extraData.detectedPermissions
            : prev.permissions,
        validationErrors: nextValidationErrors,
      };
    });
  };

  const handleDeepLinkChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const fieldName = e.target.name;
    setFormData((prev) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        delete nextValidationErrors[`integrationConfigDeepLink.${fieldName}`];
      }
      return {
        ...prev,
        integrationConfigDeepLink: { ...prev.integrationConfigDeepLink!, [fieldName]: e.target.value } as any,
        validationErrors: nextValidationErrors,
      };
    });
  };

  const handleNativeSdkChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        delete nextValidationErrors[`integrationConfigNativeSdk.${name}`];
      }
      return {
        ...prev,
        integrationConfigNativeSdk: { ...(prev.integrationConfigNativeSdk as any), [name]: value },
        validationErrors: nextValidationErrors,
      };
    });
    setLocalErrors((prev) => {
      const next = { ...prev };
      delete next[`integrationConfigNativeSdk.${name}`];
      return next;
    });
  };

  const handleUpdateNativeSdkConfig = (
    updates: Partial<NativeSdkConfigDto>,
    extraData?: { iosFile?: File; androidFile?: File; detectedPermissions?: any[] },
  ) => {
    setFormData((prev: any) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        Object.keys(updates).forEach((k) => {
          delete nextValidationErrors[`integrationConfigNativeSdk.${k}`];
        });
      }
      const nextSdk = {
        ...(prev.integrationConfigNativeSdk || {}),
        ...updates,
      };
      const nextPermissions =
        extraData?.detectedPermissions && extraData.detectedPermissions.length > 0
          ? [
            ...(prev.permissions || []).filter(
              (p: any) => !extraData.detectedPermissions!.some((dp) => dp.type === p.type),
            ),
            ...extraData.detectedPermissions,
          ]
          : prev.permissions;

      return {
        ...prev,
        integrationConfigNativeSdk: nextSdk,
        permissions: nextPermissions,
        validationErrors: nextValidationErrors,
      };
    });

    setLocalErrors((prev) => {
      const next = { ...prev };
      Object.keys(updates).forEach((key) => {
        delete next[`integrationConfigNativeSdk.${key}`];
      });
      return next;
    });
  };

  const togglePermission = (type: string) => {
    const canon = normalizeCapabilityKey(type);
    const exists = formData.permissions?.find(
      (p) => normalizeCapabilityKey(p.type) === canon || p.type?.toLowerCase() === type.toLowerCase()
    );
    setFormData((prev) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        Object.keys(nextValidationErrors).forEach((key) => {
          if (
            key.toLowerCase().includes(type.toLowerCase()) ||
            key.toLowerCase().includes(canon.toLowerCase()) ||
            key.startsWith('permissions.')
          ) {
            delete nextValidationErrors[key];
          }
        });
      }

      let updatedPermissions;
      if (exists) {
        updatedPermissions = prev.permissions?.filter(
          (p) => normalizeCapabilityKey(p.type) !== canon && p.type?.toLowerCase() !== type.toLowerCase()
        );
      } else {
        const defaultPurpose = formatCompliantPurpose(type, '', prev.name);
        updatedPermissions = [...(prev.permissions || []), { type, purpose: defaultPurpose, termsUrl: '' }];
      }

      return {
        ...prev,
        permissions: updatedPermissions,
        validationErrors: nextValidationErrors,
      };
    });
  };

  const handleDomainVerified = (data: any) => {
    const isVerified = Boolean(data.verified === true || data.isDomainVerified === true);
    setFormData((prev) => {
      const nextErrors = prev.validationErrors ? { ...prev.validationErrors } : {};
      if (isVerified) {
        delete nextErrors['integrationConfigWebView.domainVerification'];
      }
      return {
        ...prev,
        isDomainVerified: isVerified,
        domainVerifiedAt: isVerified ? (data.domainVerifiedAt || new Date().toISOString()) : undefined,
        integrationConfigWebView: {
          productionUrl: prev.integrationConfigWebView?.productionUrl || '',
          ...prev.integrationConfigWebView,
          allowedDomains: data.allowedDomains && Array.isArray(data.allowedDomains)
            ? data.allowedDomains.join(', ')
            : (prev.integrationConfigWebView?.allowedDomains || ''),
        },
        validationErrors: nextErrors,
      };
    });
    if (formData.integrationMethod === IntegrationMethod.WEBVIEW) {
      setLocalErrors((prev) => {
        const next = { ...prev };
        if (isVerified) {
          delete next['integrationConfigWebView.domainVerification'];
        } else {
          next['integrationConfigWebView.domainVerification'] =
            'Domain ownership has not been verified. Please verify domain ownership before submitting.';
        }
        return next;
      });
    }
  };

  const handlePermissionFieldChange = (type: string, field: string, value: any) => {
    const canon = normalizeCapabilityKey(type);
    setFormData((prev) => {
      const nextValidationErrors = prev.validationErrors ? { ...prev.validationErrors } : undefined;
      if (nextValidationErrors) {
        Object.keys(nextValidationErrors).forEach((key) => {
          const errVal = nextValidationErrors[key];
          if (
            key.toLowerCase().includes(type.toLowerCase()) ||
            key.toLowerCase().includes(canon.toLowerCase()) ||
            (key.includes(field) && (key.startsWith('permissions.') || key.startsWith('permission_') || key.startsWith('permissionRequests.'))) ||
            (typeof errVal === 'string' && (errVal.toLowerCase().includes(type.toLowerCase()) || errVal.toLowerCase().includes(canon.toLowerCase())))
          ) {
            delete nextValidationErrors[key];
          }
        });
      }

      return {
        ...prev,
        permissions: prev.permissions?.map((p) =>
          normalizeCapabilityKey(p.type) === canon || p.type?.toLowerCase() === type.toLowerCase()
            ? { ...p, [field]: value }
            : p
        ),
        validationErrors: nextValidationErrors,
      };
    });
  };

  const executeSave = async (isDraftOnly = false, changelog?: string, justification?: string) => {
    setIsSubmitting(true);
    if (!isDraftOnly) {
      setModalState({
        isOpen: true,
        status: 'loading',
        integrationMethod: formData.integrationMethod,
        securityChecks: formData.securityChecks,
      });
    }

    const cleanPermissions = Array.from(
      new Map((formData.permissions || []).map((p: any) => [p.type, p])).values()
    );

    const payload: any = {
      name: formData.name,
      appId: formData.appId,
      shortDescription: formData.shortDescription,
      fullDescription: formData.fullDescription,
      logo: formData.logo,
      termsUrl: formData.termsUrl,
      termsDescription: formData.termsDescription,
      privacyPolicyUrl: formData.privacyPolicyUrl,
      privacyPolicyDescription: formData.privacyPolicyDescription,
      teamName: formData.teamName,
      ownerName: formData.ownerName,
      ownerEmail: formData.ownerEmail,
      supportEmail: formData.supportEmail,
      teamTelegramChatId: formData.teamTelegramChatId,
      integrationMethod: formData.integrationMethod,
      targetAudience: formData.targetAudience || 'PUBLIC',
      homeWidget: formData.homeWidget ?? null,
      permissions: cleanPermissions,
    };

    if (changelog) payload.changelog = changelog;
    // Keep it a draft: saved without starting the security scan
    if (isDraftOnly) payload.saveAsDraft = true;
    if (justification) payload.justification = justification;

    if (formData.integrationMethod === IntegrationMethod.WEBVIEW) {
      const webConfig = { ...formData.integrationConfigWebView };
      if (typeof webConfig.allowedDomains === 'string') {
        webConfig.allowedDomains = (webConfig.allowedDomains as any)
          .split(',')
          .map((d: string) => d.trim())
          .filter(Boolean);
      }
      payload.integrationConfigWebView = webConfig;
    } else if (formData.integrationMethod === IntegrationMethod.FLUTTER_PACKAGE) {
      if (pendingArchiveFile && formData.integrationConfigFlutter?.sourceType !== SourceType.GIT) {
        try {
          const uploadFormData = new FormData();
          uploadFormData.append('file', pendingArchiveFile);
          if (id) uploadFormData.append('miniAppId', id);
          const ver = formData.integrationConfigFlutter?.versionConstraint?.replace(/^[\^~>=<]+/, '') || '1.0.0';
          uploadFormData.append('version', ver);

          const uploadRes = await miniappsApi.uploadArtifact(uploadFormData);
          if (uploadRes && (uploadRes.packageStoragePath || uploadRes.minioKey || uploadRes.packageUrl)) {
            formData.integrationConfigFlutter = {
              sourceType: formData.integrationConfigFlutter?.sourceType || SourceType.ARTIFACT,
              ...formData.integrationConfigFlutter,
              packageStoragePath: uploadRes.packageStoragePath || uploadRes.minioKey || uploadRes.packageUrl,
              packageUrl: uploadRes.packageUrl,
              archiveChecksum: uploadRes.sha256 || formData.integrationConfigFlutter?.archiveChecksum,
            };
          }
          else throw new Error('the server did not return where the archive was stored');
        } catch (err) {
          console.error('Failed to upload archive to MinIO on edit save:', err);
          const reason = err instanceof Error && err.message ? `: ${err.message}` : '';
          if (!isDraftOnly) {
            // Never submit without the archive: the review would then report the package
            // as "not found in Nexus", although the developer attached it
            toast.error(`The package archive could not be uploaded${reason}. Please try again.`, 'Upload Failed');
            setIsSubmitting(false);
            return;
          }
          toast.warning(`Draft saved without the new package archive${reason}. Upload it again before submitting.`, 'Archive Not Uploaded');
        }
      }
      payload.integrationConfigFlutter = sanitizeFlutterConfigForSubmit(
        formData.integrationConfigFlutter,
      );
    } else if (formData.integrationMethod === IntegrationMethod.DEEP_LINK) {
      payload.integrationConfigDeepLink = formData.integrationConfigDeepLink;
    } else if (formData.integrationMethod === IntegrationMethod.NATIVE_SDK) {
      payload.integrationConfigNativeSdk = formData.integrationConfigNativeSdk;
    }

    try {
      const resData = await miniappsApi.update(id, payload);

      if (resData) {
        if (isDraftOnly) {
          toast.success('Draft saved successfully.', 'Draft Saved');
          setIsSubmitting(false);
          setIsEditingUnlocked(false);
          fetchApp();
          return;
        }

        if (resData.isFastTrack) {
          toast.success('General information updated live instantly (Fast-Track applied).', 'Updated Live');
          setModalState({ isOpen: false, status: 'success' });
          setIsSubmitting(false);
          setIsEditingUnlocked(false);
          fetchApp();
          return;
        }

        // Followed live until the scan settles (see checkValidation)
        setAwaitingValidation(true);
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
        message: Array.isArray(error?.message) ? undefined : error?.message || 'Failed to save changes.',
        errors: errorsObj,
      });
      setIsSubmitting(false);
    }
  };

  const handleCancelEdit = useCallback(() => {
    setIsEditingUnlocked(false);
    fetchApp(false, true);
    toast.info('Editing cancelled. Unsaved changes reverted.', 'Configuration Locked');
  }, [fetchApp]);

  const handleSave = async (e: React.FormEvent, isDraftOnly = false) => {
    if (e && e.preventDefault) e.preventDefault();

    if (!isEditingUnlocked) {
      toast.warning('Please click ... > Edit Configuration to unlock editing before saving.', 'Configuration Locked');
      return;
    }

    if (formData.termsUrl && formData.termsUrl.trim()) {
      const v = validateUrlFormat(formData.termsUrl, 'Terms of Service URL', true);
      if (!v.valid && v.error) {
        setLocalErrors((prev) => ({ ...prev, termsUrl: v.error }));
        return;
      }
    }
    if (formData.privacyPolicyUrl && formData.privacyPolicyUrl.trim()) {
      const v = validateUrlFormat(formData.privacyPolicyUrl, 'Privacy Policy URL', true);
      if (!v.valid && v.error) {
        setLocalErrors((prev) => ({ ...prev, privacyPolicyUrl: v.error }));
        return;
      }
    }

    if (!isDraftOnly && formData.integrationMethod === IntegrationMethod.WEBVIEW && !formData.isDomainVerified) {
      setLocalErrors((prev) => ({
        ...prev,
        'integrationConfigWebView.domainVerification':
          'Domain ownership has not been verified. Please host the verification association file and verify domain ownership before submitting.',
      }));
      return;
    }

    // A Flutter package artifact / Native SDK cannot be submitted without its uploaded file
    if (!isDraftOnly) {
      const missingFiles = missingArtifactFiles(formData, { archive: pendingArchiveFile });
      if (Object.keys(missingFiles).length > 0) {
        setLocalErrors((prev) => ({ ...prev, ...missingFiles }));
        toast.error(Object.values(missingFiles)[0], 'File Required');
        return;
      }
    }

    if (!isDraftOnly && formData.status === 'ACTIVE') {
      setRevisionModalOpen(true);
      return;
    }

    await executeSave(isDraftOnly);
  };

  const openSandboxPreview = () => {
    if (formData.integrationMethod === IntegrationMethod.WEBVIEW) {
      setPreviewUrl(formData.integrationConfigWebView?.productionUrl || '');
    } else if (formData.integrationMethod === IntegrationMethod.DEEP_LINK) {
      setPreviewUrl(formData.integrationConfigDeepLink?.urlScheme || (formData as any).integrationConfig?.urlScheme || 'app://open');
    } else {
      const conf = formData.integrationConfigFlutter;
      const nexusBase = (process.env.NEXT_PUBLIC_NEXUS_URL || 'http://localhost:8081').replace(/\/+$/, '');
      const target = conf?.sourceType === SourceType.GIT
        ? conf.gitUrl || ''
        : `${nexusBase}/repository/pub-group/api/packages/${conf?.packageName || 'ma_flutter_trust_regulator'}`;
      setPreviewUrl(target);
    }
    setShowPreview(true);
  };

  return {
    formData,
    setFormData,
    isLoading,
    isSubmitting,
    setIsSubmitting,
    fetchError,
    fetchApp,
    allErrors,
    hasErrors,
    isEditable,
    isEditingUnlocked,
    setIsEditingUnlocked,
    hasRemoteChanges,
    latestTestVersion,
    showPreview,
    setShowPreview,
    previewUrl,
    customPermission,
    setCustomPermission,
    modalState,
    setModalState,
    startValidationWatch,
    buildModalState,
    setBuildModalState,
    revisionModalOpen,
    setRevisionModalOpen,
    handleChange,
    handleWebViewChange,
    handleFlutterChange,
    handleUpdateFlutterConfig,
    handleDeepLinkChange,
    handleNativeSdkChange,
    handleUpdateNativeSdkConfig,
    togglePermission,
    handleDomainVerified,
    handlePermissionFieldChange,
    handleSave,
    handleCancelEdit,
    executeSave,
    openSandboxPreview,
  };
}
