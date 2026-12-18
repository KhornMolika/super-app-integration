'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { miniappsApi } from '@/api';
import { toast } from '@/components/ui/Toast';
import { BuildProgressModalState } from '@/components/ui/BuildProgressModal';
import { ARCHIVE_QUICK_REASONS } from '@/components/ui/ReasonPromptModal';
import { LifecycleActionType, LifecycleReasonModalState, MiniAppDetailFormData } from '../types';

interface UseMiniAppLifecycleProps {
  id: string;
  formData: MiniAppDetailFormData;
  setFormData: React.Dispatch<React.SetStateAction<MiniAppDetailFormData>>;
  fetchApp: (isRetry?: boolean, isSilent?: boolean) => Promise<void>;
  setIsSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
  setBuildModalState: React.Dispatch<React.SetStateAction<BuildProgressModalState>>;
  role?: string;
  /** Opens the scan-progress modal after Submit for review starts the scan. */
  onSubmitStarted?: () => void;
}

export function useMiniAppLifecycle({
  id,
  formData,
  setFormData,
  fetchApp,
  setIsSubmitting,
  setBuildModalState,
  role,
  onSubmitStarted,
}: UseMiniAppLifecycleProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const [lifecycleReasonModal, setLifecycleReasonModal] = useState<LifecycleReasonModalState | null>(null);
  const [structuredReviewModalState, setStructuredReviewModalState] = useState<{
    isOpen: boolean;
    mode: 'request-changes' | 'reject' | 'fail-testing';
  } | null>(null);
  const isPlatformAdminRole = role === 'SUPER_ADMIN' || role === 'PLATFORM_ADMIN';

  const handleLifecycleAction = async (
    action: LifecycleActionType,
    explicitReason?: string | Record<string, unknown>,
    extra?: Record<string, unknown>
  ) => {
    const isLiveWithRevision = formData.status === 'ACTIVE' && Boolean(formData.pendingRevision);
    const appLabel = formData.name || formData.appId || 'this mini app';

    if (action === 'suspend' && explicitReason === undefined) {
      const isPlatformAdmin = isPlatformAdminRole;
      setLifecycleReasonModal({
        isOpen: true,
        action: 'suspend',
        title: 'Suspend MiniApp',
        description: `"${appLabel}" will be hidden from users at once and can no longer be opened. You can resume it later.`,
        confirmText: 'Suspend Now',
        confirmVariant: 'warning',
        placeholder: 'Why must this mini app be stopped now?',
        quickSuggestions: [
          'Security issue reported; stopped while it is investigated',
          'Partner breached the terms of service',
          'Mini app is broken for users',
          'Requested by the partner',
        ],
        checkboxLabel: isPlatformAdmin ? undefined : 'Also ask a Super Admin to archive it',
        checkboxHint: 'A Super Admin decides. Archived mini apps stop for good but stay on record.',
        audienceNote: 'The reason is shown to the developer and in the activity log',
      });
      return;
    }

    if (action === 'request-archive' && explicitReason === undefined) {
      setLifecycleReasonModal({
        isOpen: true,
        action: 'request-archive',
        title: 'Ask to Archive',
        description: `A Super Admin will be asked to archive "${appLabel}". It stays suspended until they decide.`,
        confirmText: 'Send Request',
        confirmVariant: 'warning',
        placeholder: 'Why should this mini app be stopped for good?',
        quickSuggestions: ARCHIVE_QUICK_REASONS,
        audienceNote: 'Sent to Super Admins and kept in the activity log',
      });
      return;
    }

    if (action === 'archive' && explicitReason === undefined) {
      if (formData.archiveRequest) {
        const ok = await confirm({
          title: 'Archive MiniApp',
          message: `Archive "${appLabel}" as requested by ${formData.archiveRequest.requestedByName || 'an admin'}? It stops for good, its App ID stays taken, and a Super Admin can restore it as a draft later.`,
          confirmText: 'Archive',
          confirmVariant: 'danger',
          cancelText: 'Cancel',
        });
        if (!ok) return;
        return handleLifecycleAction('archive', '');
      }
      setLifecycleReasonModal({
        isOpen: true,
        action: 'archive',
        title: 'Archive MiniApp',
        description: `"${appLabel}" stops for good and is hidden from users. It stays on record with its App ID, and can be restored as a draft later.`,
        confirmText: 'Archive',
        confirmVariant: 'danger',
        placeholder: 'Why is this mini app being archived?',
        quickSuggestions: ARCHIVE_QUICK_REASONS,
        audienceNote: 'The reason is shown to the developer and in the activity log',
      });
      return;
    }

    if (action === 'decline-archive' && explicitReason === undefined) {
      setLifecycleReasonModal({
        isOpen: true,
        action: 'decline-archive',
        title: 'Decline Archive Request',
        description: 'The mini app stays as it is (still suspended if it was). The admin who asked will be told.',
        confirmText: 'Decline',
        confirmVariant: 'warning',
        placeholder: 'Optional note for the admin who asked',
        quickSuggestions: [],
        required: false,
        audienceNote: 'Sent to the admin who asked',
      });
      return;
    }

    if (action === 'discard-revision' || action === 'delete-revision') {
      setLifecycleReasonModal({
        isOpen: true,
        action: 'delete-revision',
        title: 'Delete Revision',
        description: 'Delete the pending DRAFT revision? Its changes are removed; the live version and the app stay as they are.',
        confirmText: 'Delete Revision',
        confirmVariant: 'danger',
        placeholder: 'Optional note for the activity log...',
        required: false,
        quickSuggestions: [],
      });
      return;
    }

    if (action === 'reject' && explicitReason === undefined) {
      setStructuredReviewModalState({
        isOpen: true,
        mode: 'reject',
      });
      return;
    }

    if (action === 'request-changes' && explicitReason === undefined) {
      setStructuredReviewModalState({
        isOpen: true,
        mode: 'request-changes',
      });
      return;
    }

    if (action === 'fail-testing' && explicitReason === undefined) {
      if (isPlatformAdminRole) {
        setStructuredReviewModalState({
          isOpen: true,
          mode: 'fail-testing',
        });
      } else {
        setLifecycleReasonModal({
          isOpen: true,
          action: 'fail-testing',
          title: 'Fail Testing',
          description: `Mark "${appLabel}" as failed testing? It returns to DRAFT so you can fix it and submit it again.`,
          confirmText: 'Return to Draft',
          confirmVariant: 'warning',
          placeholder: 'Optional note for the activity log...',
          required: false,
          quickSuggestions: [],
          audienceNote: 'The note is kept in the activity log',
        });
      }
      return;
    }

    const reason = explicitReason || '';
    if (!explicitReason && action !== 'fail-testing') {
      const isTestBuild = action === 'start-testing';
      const isPublishRev = action === 'publish-revision';
      const isDiscardRev =
        (action as string) === 'discard-revision' ||
        (action as string) === 'delete-revision';
      const actionLabel = isTestBuild
        ? 'build test package and advance to testing'
        : isPublishRev
        ? 'publish the staged revision live to production'
        : isDiscardRev
        ? 'delete the pending revision'
        : action === 'revert-to-draft'
        ? 'revert this version to DRAFT'
        : action === 'pass-testing'
        ? 'mark the test build as passed for'
        : action === 'activate'
        ? 'activate (this starts the production release build)'
        : action === 'submit'
        ? 'submit for review'
        : action === 'restore'
        ? 'restore (it comes back as a DRAFT and must be submitted again)'
        : action;

      // Readable titles for actions whose label is a sentence fragment
      const namedTitles: Record<string, string> = {
        'pass-testing': 'Mark Testing as Passed',
        activate: 'Activate MiniApp',
        submit: 'Submit for Review',
        restore: 'Restore MiniApp',
        'revert-to-draft': 'Revert to Draft',
      };
      const namedMessages: Record<string, string> = {
        'pass-testing': 'Are you sure the test build works? The MiniApp can then be activated for production.',
        activate: 'Are you sure you want to activate this MiniApp? This starts the production release build.',
        restore: 'Are you sure you want to restore this MiniApp? It comes back as a DRAFT and must be submitted again.',
        'revert-to-draft': 'Revert this version to DRAFT? Its content and review feedback are kept; a new scan runs after you submit it again.',
      };
      const isConfirmed = await confirm({
        title: isPublishRev
          ? 'Publish Staged Revision to Live'
          : isDiscardRev
          ? 'Delete Revision'
          : isTestBuild
          ? 'Trigger SuperApp Test Build'
          : namedTitles[action] || `Confirm ${actionLabel}`,
        message: isPublishRev
          ? 'Are you sure you want to publish the staged revision to production? This will update the live MiniApp in the SuperApp catalog immediately.'
          : isDiscardRev
          ? 'Are you sure you want to delete this pending DRAFT revision? Its changes will be lost; the live version stays active.'
          : isTestBuild
          ? 'Are you sure you want to trigger the Jenkins test build? It checks the scanned package in MinIO, publishes it to Nexus if needed, compiles a release-mode test APK, uploads it to Nexus and sends it to Telegram for manual testing.'
          : namedMessages[action] || `Are you sure you want to ${actionLabel} this MiniApp?`,
        confirmText: isPublishRev
          ? 'Publish Live'
          : isDiscardRev
          ? 'Delete Revision'
          : isTestBuild
          ? 'Trigger Test Build'
          : `Yes, proceed`,
        confirmVariant: isDiscardRev ? 'danger' : 'primary',
        cancelText: 'Cancel',
      });
      if (!isConfirmed) return;
    }

    const effectiveMethod = String(
      formData.pendingRevision?.integrationMethod || formData.integrationMethod || '',
    ).toUpperCase();
    const isCompiledMethod =
      effectiveMethod === 'FLUTTER_PACKAGE' || effectiveMethod === 'NATIVE_SDK';
    const opensBuildModal =
      action === 'start-testing' || (action === 'approve' && isCompiledMethod);

    setIsSubmitting(true);
    try {
      if (opensBuildModal) {
        const cleanStages = {
          preflight: {
            id: 'preflight',
            name: '1. Pre-Flight & Source Checkout',
            status: 'RUNNING',
            details: 'Verifying package checksums, dependencies, and manifest integrity...',
            updatedAt: new Date().toISOString(),
          },
          compile: {
            id: 'compile',
            name: '2. Compile APK',
            status: 'PENDING',
            details: 'Awaiting container assembly and APK compilation...',
            updatedAt: new Date().toISOString(),
          },
          publish: {
            id: 'publish',
            name: '3. Publish to Nexus & Finalize',
            status: 'PENDING',
            details: 'Awaiting artifact upload to Sonatype Nexus...',
            updatedAt: new Date().toISOString(),
          },
        };

        setBuildModalState({
          isOpen: true,
          status: 'building',
          releaseVersion:
            formData.activeTestVersion ||
            (formData.integrationConfig as any)?.superAppTestVersion ||
            'v1.0.0',
          stages: cleanStages,
          appId: formData.appId,
          appName: formData.name,
          errorMessage: undefined,
        });

        setFormData((prev: any) => ({
          ...prev,
          // Approval starts a test build but keeps the version in review until
          // the build succeeds; only Rebuild test build shows the legacy status.
          ...(action === 'start-testing' ? { status: 'BUILDING' } : {}),
          buildStatus: 'BUILDING',
          buildError: undefined,
          buildStages: cleanStages,
        }));
      }

      const res = await miniappsApi.triggerAction(id, action, reason || undefined, extra);
      const msg =
        action === 'start-testing'
          ? 'SuperApp test build pipeline triggered in Jenkins! Packaging test APK for Nexus store...'
          : action === 'publish-revision'
          ? 'Staged revision published to the SuperApp catalog.'
          : (action as string) === 'discard-revision' ||
            (action as string) === 'delete-revision'
          ? 'Pending DRAFT revision deleted. The live version is unchanged.'
          : action === 'revert-to-draft'
          ? 'Version reverted to DRAFT. Edit it, then submit it for review again.'
          : action === 'approve'
          ? isCompiledMethod
            ? 'MiniApp approved! Test APK build started.'
            : 'MiniApp approved successfully!'
          : action === 'suspend'
          ? extra?.requestArchive
            ? 'MiniApp suspended. A Super Admin was asked to archive it.'
            : 'MiniApp suspended and hidden from users.'
          : action === 'pass-testing'
          ? 'Testing marked as passed. The MiniApp can now be activated.'
          : action === 'fail-testing'
          ? isPlatformAdminRole
            ? 'Testing marked as failed. Changes were requested and the developer was notified.'
            : 'Testing marked as failed. The version returned to DRAFT for changes.'
          : action === 'resume'
          ? 'MiniApp resumed and available again.'
          : action === 'request-archive'
          ? 'A Super Admin was asked to archive this mini app.'
          : action === 'archive'
          ? 'MiniApp archived.'
          : action === 'decline-archive'
          ? 'Archive request declined.'
          : action === 'restore'
          ? 'MiniApp restored as a draft.'
          : res?.message || 'MiniApp status successfully updated!';
      if (action === 'submit') {
        onSubmitStarted?.();
      } else {
        toast.success(msg, 'Lifecycle Updated');
      }
      await fetchApp();
    } catch (err: any) {
      const unsupported = Array.isArray(err?.unsupportedCapabilities) && err.unsupportedCapabilities.length > 0
        ? ` (${err.unsupportedCapabilities.join(', ')})`
        : '';
      toast.error(`${err?.message || `Failed to execute ${action}.`}${unsupported}`, 'Action Failed');
      if (opensBuildModal) {
        setBuildModalState((prev) => ({
          ...prev,
          isOpen: true,
          status: 'error',
          errorMessage: err?.message || 'Failed to trigger Jenkins test build.',
        }));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    const isConfirmed = await confirm({
      title: 'Delete MiniApp',
      message: 'Are you sure you want to delete this mini app? This action cannot be undone.',
      confirmText: 'Delete App',
      confirmVariant: 'danger',
    });

    if (!isConfirmed) return;

    setIsSubmitting(true);
    try {
      await miniappsApi.delete(id);
      toast.success('MiniApp deleted successfully.', 'Deleted');
      router.push('/miniapps');
    } catch (error: any) {
      toast.error(error?.message || 'Error deleting mini app.', 'Connection Error');
      setIsSubmitting(false);
    }
  };

  /** Step 1: ask for the App ID. Step 2 (typed): delete and report Nexus cleanup. */
  const handleDeletePermanently = async (typedAppId?: string) => {
    const appId = formData.appId || '';
    if (typedAppId === undefined) {
      setLifecycleReasonModal({
        isOpen: true,
        action: 'delete-permanently',
        title: 'Delete Permanently',
        description: `Permanently delete "${formData.name || appId}". This cannot be undone.`,
        confirmText: 'Delete Permanently',
        confirmVariant: 'danger',
        placeholder: appId,
        quickSuggestions: [],
        matchValue: appId,
        inputLabel: 'Type App ID to confirm',
      });
      return;
    }
    if (typedAppId.trim() !== appId) {
      toast.error('The App ID does not match. Nothing was deleted.', 'Not Deleted');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await miniappsApi.delete(id, appId);
      const nexus = res?.nexus;
      const removed = nexus?.removed?.length || 0;
      toast.success(
        removed ? `Deleted. Removed ${removed} file${removed === 1 ? '' : 's'} from Nexus.` : 'Deleted.',
        'MiniApp Deleted',
      );
      if (nexus?.failed?.length) {
        toast.warning(`Remove by hand in Nexus: ${nexus.failed.join('; ')}`, 'Nexus Cleanup Incomplete');
      }
      if (nexus?.kept?.length) {
        toast.info(`Kept in Nexus: ${nexus.kept.join('; ')}`, 'Shared Packages Kept');
      }
      router.push('/miniapps');
    } catch (error: any) {
      toast.error(error?.message || 'Could not delete the mini app.', 'Delete Failed');
      setIsSubmitting(false);
    }
  };

  return {
    lifecycleReasonModal,
    setLifecycleReasonModal,
    structuredReviewModalState,
    setStructuredReviewModalState,
    handleLifecycleAction,
    handleDelete,
    handleDeletePermanently,
  };
}
