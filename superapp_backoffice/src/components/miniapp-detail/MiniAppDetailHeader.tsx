'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  Building2,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Edit3,
  Hammer,
  Layers,
  MessageSquare,
  MessageSquareWarning,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Send,
  Smartphone,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/inputs';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import { getOrganizationCode } from '@/api';
import { copyText } from '@/lib/clipboard';
import type { MiniAppAllowedActions } from './miniappActions';
import type { LifecycleActionType } from './types';
import {
  AppStatusBadge,
  RunActivityBadge,
  VersionStageBadge,
  appStatusOf,
  releaseVersionOf,
  versionStageOf,
} from './MiniAppStatusBadges';

export interface MiniAppDetailHeaderProps {
  formData: any;
  /** What this user can do now (see getAllowedActions). */
  actions: MiniAppAllowedActions;
  onLifecycleAction: (action: LifecycleActionType) => void;
  onDelete: () => void;
  onDeletePermanently?: () => void;
  onOpenSandbox?: () => void;
  onOpenBuildModal?: () => void;
  onOpenScanModal?: () => void;
  /** Build progress/status is platform-admin only. */
  showBuildActivity?: boolean;
  isSubmitting: boolean;
}

interface HeaderAction {
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  href?: string;
  tone?: 'default' | 'info' | 'warning' | 'danger';
  disabled?: boolean;
  title?: string;
}

const METHOD_LABELS: Record<string, string> = {
  WEBVIEW: 'WebView',
  FLUTTER_PACKAGE: 'Flutter package',
  NATIVE_SDK: 'Native SDK',
  DEEP_LINK: 'Deep link',
};

function pick(...values: unknown[]): string {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

function versionText(value?: string | null): string {
  const text = pick(value);
  if (!text) return '';
  return /^v/i.test(text) ? text : `v${text}`;
}

export default function MiniAppDetailHeader({
  formData,
  actions,
  onLifecycleAction,
  onDelete,
  onDeletePermanently,
  onOpenSandbox,
  onOpenBuildModal,
  onOpenScanModal,
  showBuildActivity = true,
  isSubmitting,
}: MiniAppDetailHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedAppId, setCopiedAppId] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const id = pick(formData.slug, formData.id);
  const stage = pick(formData.versionStage, formData.status).toUpperCase();
  const pendingRevision = formData.pendingRevision;
  const served = actions.isLive || actions.phase === 'suspended';
  const isPendingUpdate = served;
  const isChangesRequested = actions.phase === 'changes-requested';

  const isBuilding =
    formData.status === 'BUILDING' ||
    formData.buildStatus === 'BUILDING' ||
    formData.buildStatus === 'QUEUED' ||
    formData.buildStatus === 'RUNNING' ||
    Boolean(
      formData.buildStages &&
        Object.values(formData.buildStages).some((item: any) => item?.status === 'RUNNING'),
    );
  const buildFailed =
    formData.status === 'BUILD_FAILED' ||
    formData.buildStatus === 'FAILED' ||
    Boolean(formData.buildError && stage !== 'TESTING');

  const lifecycle = (action: LifecycleActionType) => () => onLifecycleAction(action);

  // Editing happens on the draft version only. A live/suspended app with no
  // draft revision offers "Request new version" (which stages a DRAFT revision),
  // never a second pair of Edit info / Edit configuration buttons.
  const requestNewVersion = actions.editScopes?.config === 'new-version';
  const registerDraftId = pick(formData.id, formData.slug, formData.appId, id);
  const editAction: HeaderAction | null =
    actions.edit && registerDraftId
      ? {
          key: requestNewVersion ? 'request-new-version' : 'edit',
          label: requestNewVersion ? 'Request new version' : 'Edit',
          icon: requestNewVersion ? (
            <Plus className="h-4 w-4" />
          ) : (
            <Edit3 className="h-4 w-4" />
          ),
          href: `/miniapps/register?draftId=${encodeURIComponent(registerDraftId)}`,
          title: requestNewVersion
            ? 'Open the registration form with the current settings to stage a new draft version.'
            : 'Continue editing this draft in the registration form.',
          tone: 'info',
        }
      : null;

  const submitAction: HeaderAction | null = actions.submit
    ? {
        key: 'submit',
        label: 'Submit for review',
        icon: <Send className="h-4 w-4" />,
        onClick: lifecycle('submit'),
      }
    : null;

  const approveAction: HeaderAction | null = actions.approve
    ? {
        key: 'approve',
        label: isPendingUpdate ? 'Approve revision' : 'Approve',
        icon: <CheckCircle2 className="h-4 w-4" />,
        onClick: lifecycle('approve'),
      }
    : null;

  const requestChangesAction: HeaderAction | null = actions.requestChanges
    ? {
        key: 'request-changes',
        label: 'Request changes',
        icon: <MessageSquareWarning className="h-4 w-4" />,
        onClick: lifecycle('request-changes'),
        tone: 'warning',
      }
    : null;

  const viewFeedbackAction: HeaderAction | null =
    isChangesRequested && id
      ? {
          key: 'view-feedback',
          label: 'View feedback',
          icon: <MessageSquare className="h-4 w-4" />,
          href: `/miniapps/${id}/remediation`,
          title: 'Open the reviewer feedback and checklist.',
          tone: 'warning',
        }
      : null;

  const publishAction: HeaderAction | null = actions.publishRevision
    ? {
        key: 'publish',
        label: 'Publish revision',
        icon: <Rocket className="h-4 w-4" />,
        onClick: lifecycle('publish-revision'),
      }
    : null;

  const activateAction: HeaderAction | null = actions.activate
    ? {
        key: 'activate',
        label: 'Activate',
        icon: <Rocket className="h-4 w-4" />,
        onClick: lifecycle('activate'),
      }
    : null;

  const passTestingAction: HeaderAction | null = actions.passTesting
    ? {
        key: 'pass-testing',
        label: 'Pass testing',
        icon: <CheckCircle2 className="h-4 w-4" />,
        onClick: lifecycle('pass-testing'),
      }
    : null;

  const failTestingAction: HeaderAction | null = actions.failTesting
    ? {
        key: 'fail-testing',
        label: 'Fail testing',
        icon: <XCircle className="h-4 w-4" />,
        onClick: lifecycle('fail-testing'),
        tone: 'danger',
      }
    : null;

  const resumeAction: HeaderAction | null = actions.resume
    ? {
        key: 'resume',
        label: 'Resume',
        icon: <Play className="h-4 w-4" />,
        onClick: lifecycle('resume'),
      }
    : null;

  const restoreAction: HeaderAction | null = actions.restore
    ? {
        key: 'restore',
        label: 'Restore',
        icon: <RotateCcw className="h-4 w-4" />,
        onClick: lifecycle('restore'),
        title: 'Restore the app as a draft.',
      }
    : null;

  const revertAction: HeaderAction | null = actions.revertToDraft
    ? {
        key: 'revert',
        label: 'Revert to draft',
        icon: <RotateCcw className="h-4 w-4" />,
        onClick: lifecycle('revert-to-draft'),
      }
    : null;

  const rebuildAction: HeaderAction | null = actions.rebuildTestBuild
    ? {
        key: 'rebuild',
        label: 'Rebuild test build',
        icon: <Hammer className="h-4 w-4" />,
        onClick: lifecycle('start-testing'),
      }
    : null;

  const sandboxAction: HeaderAction | null =
    actions.sandbox && onOpenSandbox
      ? {
          key: 'sandbox',
          label: 'Sandbox preview',
          icon: <Smartphone className="h-4 w-4" />,
          onClick: onOpenSandbox,
          tone: 'info',
        }
      : null;

  const downloadTestApkAction: HeaderAction | null =
    actions.downloadTestApk && onOpenSandbox
      ? {
          key: 'download-test-apk',
          label: 'Download test APK',
          icon: <Download className="h-4 w-4" />,
          onClick: onOpenSandbox,
          tone: 'info',
        }
      : null;

  const buildStatusAction: HeaderAction | null =
    onOpenBuildModal && showBuildActivity && (isBuilding || buildFailed || actions.rebuildTestBuild)
      ? {
          key: 'build-status',
          label: buildFailed
            ? 'View build error'
            : isBuilding
              ? 'View build progress'
              : 'View build status',
          icon: <Wrench className="h-4 w-4" />,
          onClick: onOpenBuildModal,
        }
      : null;

  const deleteRevisionAction: HeaderAction | null = actions.discardRevision
    ? {
        key: 'delete-revision',
        label: 'Delete revision',
        icon: <Trash2 className="h-4 w-4" />,
        tone: 'danger',
        onClick: lifecycle('delete-revision'),
      }
    : null;

  const suspendAction: HeaderAction | null = actions.suspend
    ? {
        key: 'suspend',
        label: 'Suspend',
        icon: <Pause className="h-4 w-4" />,
        tone: 'warning',
        onClick: lifecycle('suspend'),
      }
    : null;

  const requestArchiveAction: HeaderAction | null = actions.requestArchive
    ? {
        key: 'request-archive',
        label: 'Request archive',
        icon: <Archive className="h-4 w-4" />,
        tone: 'warning',
        onClick: lifecycle('request-archive'),
      }
    : null;

  const archiveAction: HeaderAction | null = actions.archive
    ? {
        key: 'archive',
        label: 'Archive',
        icon: <Archive className="h-4 w-4" />,
        tone: 'danger',
        onClick: lifecycle('archive'),
      }
    : null;

  const declineArchiveAction: HeaderAction | null = actions.decideArchive
    ? {
        key: 'decline-archive',
        label: 'Decline archive request',
        icon: <X className="h-4 w-4" />,
        onClick: lifecycle('decline-archive'),
      }
    : null;

  const deleteAppAction: HeaderAction | null = actions.delete
    ? {
        key: 'delete-app',
        label: 'Delete app',
        icon: <Trash2 className="h-4 w-4" />,
        tone: 'danger',
        onClick: onDelete,
      }
    : null;

  const deletePermanentlyAction: HeaderAction | null =
    actions.deletePermanently && onDeletePermanently
      ? {
          key: 'delete-permanently',
          label: 'Delete permanently',
          icon: <Trash2 className="h-4 w-4" />,
          tone: 'danger',
          onClick: onDeletePermanently,
        }
      : null;

  const isTestingPhase =
    actions.phase === 'testing' ||
    Boolean(actions.passTesting) ||
    Boolean(actions.failTesting);
  const primary: HeaderAction | null =
    publishAction ||
    activateAction ||
    passTestingAction ||
    approveAction ||
    submitAction ||
    resumeAction ||
    restoreAction ||
    requestChangesAction ||
    editAction ||
    revertAction ||
    viewFeedbackAction;

  const secondaryCandidates: Array<HeaderAction | null> = [
    requestChangesAction && primary?.key !== requestChangesAction.key ? requestChangesAction : null,
    viewFeedbackAction && primary?.key !== viewFeedbackAction.key ? viewFeedbackAction : null,
    editAction && primary?.key !== editAction.key ? editAction : null,
    failTestingAction,
    sandboxAction,
    revertAction && primary?.key !== revertAction.key ? revertAction : null,
  ];
  // During Testing only the primary pass/fail decisions stay outside; every
  // supporting action (sandbox, APK download, rebuild, revert, build status)
  // lives in More actions.
  const secondary = isTestingPhase
    ? []
    : secondaryCandidates
        .filter((action): action is HeaderAction => Boolean(action))
        .slice(0, 2);

  // Delete is the one destructive action owners/org admins need immediately
  // for a DRAFT app or a DRAFT revision, so keep it visible instead of hidden
  // inside the overflow menu.
  const dangerAction = deleteRevisionAction || deleteAppAction;
  const visibleDangerAction = isTestingPhase ? null : dangerAction;
  const testingVisibleActions = isTestingPhase
    ? [passTestingAction, failTestingAction].filter((a): a is HeaderAction => Boolean(a))
    : [];

  const shownKeys = new Set<string>(
    [
      ...(isTestingPhase ? [] : [primary?.key]),
      ...testingVisibleActions.map((action) => action.key),
      ...secondary.map((action) => action.key),
      visibleDangerAction?.key,
    ].filter(Boolean) as string[],
  );

  const overflowCandidates: Array<HeaderAction | null> = [
    buildStatusAction,
    viewFeedbackAction,
    editAction,
    sandboxAction,
    downloadTestApkAction,
    rebuildAction,
    revertAction,
    requestChangesAction,
    submitAction,
    approveAction,
    passTestingAction,
    failTestingAction,
    publishAction,
    activateAction,
    resumeAction,
    restoreAction,
    deleteRevisionAction,
    suspendAction,
    requestArchiveAction,
    archiveAction,
    declineArchiveAction,
    deleteAppAction,
    deletePermanentlyAction,
  ];
  const overflow = overflowCandidates.filter(
    (action): action is HeaderAction => Boolean(action) && !shownKeys.has(action!.key),
  );

  const copyAppId = () => {
    if (!formData.appId) return;
    copyText(String(formData.appId));
    setCopiedAppId(true);
    window.setTimeout(() => setCopiedAppId(false), 1600);
  };

  const appStatus = appStatusOf(formData);
  const workingStage = versionStageOf(formData);
  const showStageChip = Boolean(
    workingStage &&
      workingStage !== appStatus &&
      !(appStatus === 'DRAFT' && workingStage === 'DRAFT'),
  );

  const releaseLabel = versionText(releaseVersionOf(formData) || undefined);

  const organizationLabel = useMemo(() => {
    const raw = formData.organization;
    const name = typeof raw === 'string' ? raw.trim() : pick(raw?.name);
    const code =
      typeof raw === 'object' && raw?.code
        ? String(raw.code)
        : name
          ? getOrganizationCode(name)
          : pick(formData.organizationCode);
    if (name && code && code !== name) return `${name} (${code})`;
    return name || code;
  }, [formData.organization, formData.organizationCode]);

  const methodLabel =
    METHOD_LABELS[pick(formData.integrationMethod, 'WEBVIEW').toUpperCase()] || 'WebView';
  const tagline = pick(formData.tagline, formData.shortDescription);

  const renderActionButton = (action: HeaderAction, isPrimary: boolean) => {
    const variant = isPrimary ? 'primary' : 'outline';
    const toneClass = isPrimary
      ? '!text-white hover:!text-white'
      : action.tone === 'info'
        ? '!text-sky-700 dark:!text-sky-300 !border-sky-200 dark:!border-sky-800 hover:!bg-sky-50 hover:!text-sky-800 hover:!border-sky-300 dark:hover:!bg-sky-950/40 dark:hover:!text-sky-200 dark:hover:!border-sky-700'
        : action.tone === 'warning'
          ? '!text-amber-700 dark:!text-amber-300 !border-amber-200 dark:!border-amber-800 hover:!bg-amber-50 hover:!text-amber-800 hover:!border-amber-300 dark:hover:!bg-amber-950/40 dark:hover:!text-amber-200 dark:hover:!border-amber-700'
          : action.tone === 'danger'
            ? '!text-rose-700 dark:!text-rose-300 !border-rose-200 dark:!border-rose-800 hover:!bg-rose-50 hover:!text-rose-800 hover:!border-rose-300 dark:hover:!bg-rose-950/40 dark:hover:!text-rose-200 dark:hover:!border-rose-700'
            : '!text-slate-700 dark:!text-slate-300 !border-slate-300 dark:!border-slate-600 hover:!bg-slate-50 hover:!text-slate-900 hover:!border-slate-400 dark:hover:!bg-slate-800/70 dark:hover:!text-slate-100 dark:hover:!border-slate-500';
    const disabled = isSubmitting || Boolean(action.disabled);
    const icon =
      isPrimary && isSubmitting && !action.href ? (
        <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        action.icon
      );
    const content = (
      <>
        <span aria-hidden="true" className="inline-flex shrink-0">
          {icon}
        </span>
        <span>{action.label}</span>
      </>
    );

    if (action.href) {
      return (
        <Button
          key={action.key}
          as={Link}
          href={action.href}
          variant={variant}
          size="sm"
          title={action.title}
          className={`gap-1.5 whitespace-nowrap ${toneClass}`}
        >
          {content}
        </Button>
      );
    }

    return (
      <Button
        key={action.key}
        type="button"
        variant={variant}
        size="sm"
        onClick={action.onClick}
        disabled={disabled}
        title={action.title}
        className={`gap-1.5 whitespace-nowrap ${toneClass}`}
      >
        {content}
      </Button>
    );
  };

  const menuItemClass = (tone: HeaderAction['tone']) => {
    const shared =
      'flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';
    if (tone === 'danger') {
      return `${shared} text-rose-700 hover:bg-rose-50 hover:text-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-200`;
    }
    if (tone === 'info') {
      return `${shared} text-sky-700 hover:bg-sky-50 hover:text-sky-800 dark:text-sky-300 dark:hover:bg-sky-950/40 dark:hover:text-sky-200`;
    }
    if (tone === 'warning') {
      return `${shared} text-amber-700 hover:bg-amber-50 hover:text-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-200`;
    }
    return `${shared} text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100`;
  };

  return (
    <header className="mb-5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="h-1 w-full bg-brand-600 dark:bg-brand-500" />
      <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800/70">
            <AppLogoAvatar logo={formData.logo} name={formData.name} size="xl" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="break-words text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                {formData.name || 'MiniApp'}
              </h1>
              <AppStatusBadge app={formData} size="md" />
              {showStageChip ? <VersionStageBadge app={formData} size="md" /> : null}
              <RunActivityBadge
                app={formData}
                size="md"
                includeBuild={showBuildActivity}
                onClick={(activity) => {
                  if (activity.kind === 'build') {
                    if (showBuildActivity) onOpenBuildModal?.();
                  } else if (activity.kind === 'scan') {
                    onOpenScanModal?.();
                  }
                }}
              />
            </div>
            {tagline ? (
              <p className="mt-1.5 max-w-2xl break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {tagline}
              </p>
            ) : null}

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              {formData.appId ? (
                <button
                  type="button"
                  onClick={copyAppId}
                  title="Copy App ID"
                  aria-label={
                    copiedAppId ? 'App ID copied' : `Copy App ID ${formData.appId}`
                  }
                  className="inline-flex items-center gap-1.5 rounded-md py-0.5 text-slate-600 transition-colors hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-slate-300 dark:hover:text-white"
                >
                  <span className="font-mono">{formData.appId}</span>
                  {copiedAppId ? (
                    <Check
                      className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy
                      className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                  )}
                </button>
              ) : null}
              {organizationLabel ? (
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  {organizationLabel}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5">
                <Code2 className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                {methodLabel}
              </span>
              {releaseLabel ? (
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  <span className="font-mono">{releaseLabel}</span>
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-1.5 lg:items-end lg:border-l lg:border-slate-100 lg:pl-5 dark:lg:border-slate-800">
        {((!isTestingPhase && primary) ||
          secondary.length > 0 ||
          testingVisibleActions.length > 0 ||
          visibleDangerAction ||
          overflow.length > 0) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
            {isTestingPhase ? (
              <>
                {passTestingAction ? renderActionButton(passTestingAction, true) : null}
                {failTestingAction ? renderActionButton(failTestingAction, false) : null}
              </>
            ) : (
              <>
                {primary ? renderActionButton(primary, true) : null}
                {secondary.map((action) => renderActionButton(action, false))}
                {visibleDangerAction ? renderActionButton(visibleDangerAction, false) : null}
              </>
            )}

            {overflow.length > 0 && (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  aria-label="More actions"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title="More actions"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-transparent text-slate-600 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:border-slate-600 dark:text-slate-300 dark:hover:border-brand-700 dark:hover:bg-brand-950/40 dark:hover:text-brand-300"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                  >
                    {overflow.map((action) =>
                      action.href ? (
                        <Link
                          key={action.key}
                          href={action.href}
                          role="menuitem"
                          onClick={() => setMenuOpen(false)}
                          title={action.title}
                          className={menuItemClass(action.tone)}
                        >
                          <span aria-hidden="true" className="inline-flex shrink-0">
                            {action.icon}
                          </span>
                          <span>{action.label}</span>
                        </Link>
                      ) : (
                        <button
                          key={action.key}
                          type="button"
                          role="menuitem"
                          disabled={isSubmitting || Boolean(action.disabled)}
                          title={action.title}
                          onClick={() => {
                            setMenuOpen(false);
                            action.onClick?.();
                          }}
                          className={menuItemClass(action.tone)}
                        >
                          <span aria-hidden="true" className="inline-flex shrink-0">
                            {action.icon}
                          </span>
                          <span>{action.label}</span>
                        </button>
                      ),
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {actions.phase === 'review' && !actions.approve && actions.reasons.approve ? (
          <p className="max-w-xs text-right text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Approve unavailable:</span> {actions.reasons.approve}
          </p>
        ) : null}
        </div>
      </div>
    </header>
  );
}
