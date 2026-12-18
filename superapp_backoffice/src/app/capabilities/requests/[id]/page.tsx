'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { Button, Select } from '@/components/ui/inputs';
import { toast } from '@/components/ui/Toast';
import {
  ArrowLeft,
  User,
  Tag,
  Check,
  Copy,
  ExternalLink,
  Smartphone,
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  XCircle,
  FileCode,
  Info,
  RotateCcw,
  ChevronDown,
  Loader2,
  Lightbulb,
  ClipboardList,
} from 'lucide-react';
import {
  CodeChange,
  CodePreview,
  KeySuggestion,
  MIN_REJECT_REASON_LENGTH,
  PermissionProposal,
  permissionsApi,
} from '@/api/permissions.api';
import { unwrapData } from '@/api';
import { superAppApi } from '@/api/super-app.api';
import { ProposalProgress } from '@/components/capabilities/ProposalProgress';
import { isMine } from '@/components/capabilities/ProposalsTab';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { useCapabilityView } from '@/components/capabilities/capability-view';
import { useAuth } from '@/lib/auth';
import { getCapabilityVisual } from '@/lib/capability-visuals';
import { copyText } from '@/lib/clipboard';

type DecisionTab = 'APPROVE' | 'REJECT';
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
const CAPABILITY_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;

const REJECTION_PRESETS = [
  'Duplicate of existing capability',
  'Security & privacy policy concern',
  'Incomplete technical justification',
  'Not supported on current shell architecture',
  'Third-party SDK integration not verified',
];

const FILE_LABELS: Record<string, string> = {
  'android/app/src/main/AndroidManifest.xml': 'Android permission',
  'ios/Runner/Info.plist': 'iOS permission message',
  'pubspec.yaml': 'Flutter package',
  'lib/core/miniapp/bridge/capability_handlers.generated.dart': 'Bridge registration',
};

const fileLabel = (f: string) =>
  FILE_LABELS[f] ?? (f.includes('/bridge/handlers/') ? 'Bridge handler to implement' : 'File');

function StatusBadge({ proposal }: { proposal: PermissionProposal }) {
  const codeChange = proposal.metadata?.codeChange;
  let label = 'Waiting for review';
  let tone = 'amber';
  if (proposal.status === 'WITHDRAWN') {
    label = 'Withdrawn';
    tone = 'slate';
  } else if (proposal.status === 'REJECTED') {
    label = 'Rejected';
    tone = 'slate';
  } else if (proposal.status === 'APPROVED') {
    if (codeChange?.status === 'failed') {
      label = 'Code change failed';
      tone = 'rose';
    } else if (codeChange?.status === 'needs_work') {
      label = 'Waiting for the Super App team';
      tone = 'amber';
    } else if (codeChange?.status === 'created' || proposal.metadata?.mrUrl) {
      label = 'Code change ready';
      tone = 'violet';
    } else {
      label = 'Approved';
      tone = 'emerald';
    }
  } else if (proposal.status === 'IN_DEVELOPMENT') {
    label = 'In development';
    tone = 'violet';
  }
  const tones: Record<string, string> = {
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    violet: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300 border-violet-200 dark:border-violet-800',
    emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800',
    slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  };
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border ${tones[tone]}`}>
      {label}
    </span>
  );
}

function TaskLink({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-white/70 dark:bg-slate-900/60 border border-current/20 hover:bg-white dark:hover:bg-slate-900 transition-colors shrink-0"
    >
      <ExternalLink className="w-3.5 h-3.5" />
      <span>View task</span>
    </a>
  );
}

function StepList({ steps }: { steps?: string[] }) {
  if (!steps?.length) return null;
  return (
    <ul className="space-y-1 pl-1">
      {steps.map((s) => (
        <li key={s} className="flex items-start gap-2 text-xs leading-relaxed">
          <span className="mt-1 w-3 h-3 rounded border border-current/40 shrink-0" aria-hidden="true" />
          <span>{s}</span>
        </li>
      ))}
    </ul>
  );
}

function CodeChangeResult({
  codeChange,
  targetVersion,
  retrying,
  onRetry,
}: {
  codeChange: CodeChange | null | undefined;
  targetVersion?: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  if (!codeChange) {
    return (
      <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
        <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
        <span className="font-bold">Approved{targetVersion ? ` for release v${targetVersion}` : ''}</span>
      </div>
    );
  }

  if (codeChange.status === 'needs_work') {
    return (
      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ClipboardList className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Approved. The Super App team has a task to finish it.</p>
              <p className="text-xs mt-0.5 opacity-90">No file had to change automatically; the work below is done by hand.</p>
            </div>
          </div>
          {codeChange.issueUrl && <TaskLink url={codeChange.issueUrl} />}
        </div>
        <StepList steps={codeChange.remainingSteps} />
      </div>
    );
  }

  if (codeChange.status === 'created') {
    return (
      <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Code change ready for review</p>
              <p className="text-xs text-emerald-700/90 dark:text-emerald-400/90 mt-0.5">
                The Super App team reviews and merges it{targetVersion ? ` for release v${targetVersion}` : ''}.
              </p>
            </div>
          </div>
          {codeChange.mrUrl && (
            <a
              href={codeChange.mrUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View code change</span>
            </a>
          )}
        </div>
        {!!codeChange.filesModified?.length && (
          <ul className="pl-6 space-y-0.5 text-xs text-emerald-800/90 dark:text-emerald-300/90">
            {codeChange.filesModified.map((f) => (
              <li key={f}>
                {fileLabel(f)} <span className="font-mono text-xs opacity-70">{f}</span>
              </li>
            ))}
          </ul>
        )}
        {!!codeChange.remainingSteps?.length && (
          <div className="pt-2 border-t border-emerald-500/20 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-xs">Still to do by the Super App team</span>
              {codeChange.issueUrl && <TaskLink url={codeChange.issueUrl} />}
            </div>
            <StepList steps={codeChange.remainingSteps} />
          </div>
        )}
      </div>
    );
  }

  if (codeChange.status === 'not_needed') {
    return (
      <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/20 text-xs text-sky-800 dark:text-sky-300 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Approved. No code change was needed.</p>
          {codeChange.message && <p className="text-xs mt-0.5 opacity-90">{codeChange.message}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-800 dark:text-rose-300 space-y-2.5">
      <div className="flex items-start gap-2.5">
        <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="font-bold">Approved, but the code change could not be prepared</p>
          <p className="text-xs mt-1 break-words font-mono bg-rose-500/10 rounded-lg px-2 py-1.5">
            {codeChange.error || codeChange.message || 'Unknown error'}
          </p>
        </div>
      </div>
      {codeChange.mrUrl && (
        <a
          href={codeChange.mrUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-2"
        >
          <ExternalLink className="w-3 h-3" />
          View code change
        </a>
      )}
      <div className="flex justify-end">
        <Button
          type="button"
          variant="danger"
          size="sm"
          onClick={onRetry}
          disabled={retrying}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-xl"
        >
          {retrying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
          <span>{retrying ? 'Trying again...' : 'Retry'}</span>
        </Button>
      </div>
    </div>
  );
}

export default function CapabilityRequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const view = useCapabilityView();
  const { user } = useAuth();

  const [proposal, setProposal] = useState<PermissionProposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [targetVersion, setTargetVersion] = useState('');
  const [finalCapabilityKey, setFinalCapabilityKey] = useState('');
  const [targetBranch, setTargetBranch] = useState('development');
  const [branches, setBranches] = useState<string[]>([]);
  const [branchesFromFallback, setBranchesFromFallback] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showDiffs, setShowDiffs] = useState(false);
  const [decisionTab, setDecisionTab] = useState<DecisionTab>('APPROVE');
  const [rejectReason, setRejectReason] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);
  const [preview, setPreview] = useState<CodePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [keySuggestion, setKeySuggestion] = useState<KeySuggestion | null>(null);
  const [result, setResult] = useState<{ codeChange: CodeChange | null } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const loadProposal = useCallback(async () => {
    try {
      setLoading(true);
      const raw = await permissionsApi.getProposals();
      const list = unwrapData<PermissionProposal>(raw);
      const found = list.find((p) => p.id === id) || null;
      setProposal(found);
    } catch {
      setProposal(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadProposal();
  }, [loadProposal]);

  useEffect(() => {
    if (!proposal) return;
    let cancelled = false;
    setDecisionTab(view.canApprove ? 'APPROVE' : 'REJECT');
    setTargetVersion(proposal.targetSuperAppVersion || '');
    setFinalCapabilityKey(proposal.permissionKey || '');
    setTargetBranch(proposal.metadata?.targetBranch || 'development');

    setPreviewLoading(true);
    setPreviewError(null);
    permissionsApi
      .previewProposal(proposal.id)
      .then((p) => !cancelled && setPreview(p))
      .catch((err) => !cancelled && setPreviewError(err?.message || 'Could not load the changes.'))
      .finally(() => !cancelled && setPreviewLoading(false));

    permissionsApi
      .suggestKey(proposal.permissionKey)
      .then((list) => {
        if (cancelled) return;
        const top = list[0];
        if (top && (top.key !== proposal.permissionKey || top.reason === 'exists')) setKeySuggestion(top);
      })
      .catch(() => undefined);

    if (proposal.status === 'PENDING_REVIEW') {
      if (!proposal.targetSuperAppVersion) {
        superAppApi
          .getNextVersion()
          .then((res: { nextVersion?: string }) => {
            const v = String(res?.nextVersion || '').replace(/^v/i, '');
            if (!cancelled && v) setTargetVersion((cur) => cur || v);
          })
          .catch(() => undefined);
      }
      permissionsApi
        .getTargetBranches()
        .then((res) => {
          if (cancelled || !res?.branches?.length) return;
          setBranches(res.branches);
          setBranchesFromFallback(res.source === 'fallback');
          setTargetBranch((cur) =>
            res.branches.includes(cur)
              ? cur
              : res.branches.includes('development')
                ? 'development'
                : res.defaultBranch || res.branches[0],
          );
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [proposal, view.canApprove]);

  const handleApprove = async () => {
    if (!proposal || !view.canApprove) return;
    try {
      setIsSubmitting(true);
      toast.info('Preparing the Super App update...');
      const res = await permissionsApi.reviewProposal(proposal.id, {
        decision: 'APPROVED',
        capabilityKey: finalCapabilityKey.trim(),
        targetVersion: targetVersion.trim(),
        targetBranch,
        createMr: true,
      });
      const codeChange = res.codeChange ?? null;
      if (codeChange?.status === 'failed') {
        toast.error('Approved, but the code change could not be prepared. See the details and retry.');
      } else if (codeChange?.status === 'needs_work') {
        toast.success('Approved. A task was created for the Super App team.');
      } else if (codeChange?.status === 'not_needed') {
        toast.success('Approved. Nothing in the Super App had to change.');
      } else {
        toast.success('Approved. The code change is ready for review.');
      }
      setResult({ codeChange });
      void loadProposal();
    } catch (err: any) {
      toast.error(`Approval failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!proposal || !rejectReason.trim()) return;
    try {
      setIsSubmitting(true);
      await permissionsApi.reviewProposal(proposal.id, {
        decision: 'REJECTED',
        reason: rejectReason.trim(),
        createMr: false,
      });
      toast.success(`Request '${proposal.permissionKey}' rejected.`);
      router.push('/capabilities?tab=proposals');
    } catch (err: any) {
      toast.error(`Rejection failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkInDevelopment = async () => {
    if (!proposal || !view.canReview) return;
    try {
      setIsSubmitting(true);
      await permissionsApi.reviewProposal(proposal.id, {
        decision: 'IN_DEVELOPMENT',
        targetVersion: targetVersion.trim() || undefined,
        createMr: false,
      });
      toast.success('Request marked as in development.');
      void loadProposal();
    } catch (err: any) {
      toast.error(`Update failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!proposal) return;
    try {
      setWithdrawing(true);
      await permissionsApi.withdrawProposal(proposal.id);
      toast.success('Request withdrawn.');
      void loadProposal();
    } catch (err: any) {
      toast.error(`Withdraw failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setWithdrawing(false);
    }
  };

  const handleRetry = async () => {
    if (!proposal) return;
    setRetrying(true);
    try {
      const res = await permissionsApi.retryCodeChange(proposal.id);
      setResult({ codeChange: res.codeChange });
      void loadProposal();
    } catch (err: any) {
      setResult({
        codeChange: { status: 'failed', error: err?.message || 'Retry failed' },
      });
    } finally {
      setRetrying(false);
    }
  };

  if (loading) {
    return (
      <ProtectedRoute permission="permission:read">
        <div className="w-full space-y-6 pb-14 animate-pulse" aria-label="Loading capability request">
          <div className="space-y-3 border-b border-slate-200/80 pb-5 dark:border-slate-800">
            <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="space-y-2">
                <div className="h-6 w-64 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-36 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="h-96 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7" />
            <div className="h-96 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-5" />
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  if (!proposal) {
    return (
      <ProtectedRoute permission="permission:read">
        <div className="max-w-3xl mx-auto py-12 space-y-3 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Capability request not found
          </p>
          <Link
            href="/capabilities?tab=proposals"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Requests
          </Link>
        </div>
      </ProtectedRoute>
    );
  }

  const visual = getCapabilityVisual(proposal.permissionKey, proposal.permissionName, proposal.description);
  const Icon = visual.Icon;
  const rawMiniAppName = proposal.miniApp?.name || (proposal.metadata as any)?.miniAppName || '';
  const miniAppName =
    rawMiniAppName &&
    !/^Platform\s*\/\s*(SuperApp\s+|Host\s+)?Core Shell$/i.test(rawMiniAppName)
      ? rawMiniAppName
      : null;
  const requesterName = proposal.requestedBy?.name || 'Developer';
  const isPending = proposal.status === 'PENDING_REVIEW' && !result && view.canReview;
  const versionValid = VERSION_PATTERN.test(targetVersion.trim());
  const capabilityKeyValid = CAPABILITY_KEY_PATTERN.test(finalCapabilityKey.trim());
  const canApproveSubmit =
    view.canApprove &&
    versionValid &&
    capabilityKeyValid &&
    !!targetBranch &&
    !previewLoading &&
    !isSubmitting;
  const rejectReasonOk = rejectReason.trim().length >= MIN_REJECT_REASON_LENGTH;
  const shownCodeChange: CodeChange | null | undefined = result
    ? result.codeChange
    : proposal.metadata?.codeChange;

  return (
    <ProtectedRoute permission="permission:read">
      <div className="w-full pb-14 space-y-6 animate-in fade-in duration-300">
        {/* Breadcrumb + Inline Back Header */}
        <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 min-w-0">
            <Link href="/capabilities" className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors shrink-0">
              Capabilities
            </Link>
            <span>/</span>
            <Link href="/capabilities?tab=proposals" className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors shrink-0">
              Requests
            </Link>
            <span>/</span>
            <span className="text-slate-600 dark:text-slate-300 font-medium truncate">
              Request Details
            </span>
          </nav>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href="/capabilities?tab=proposals"
                aria-label="Back to Requests"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div className={`w-10 h-10 rounded-xl ${visual.bgColor} ${visual.borderColor} border flex items-center justify-center shrink-0`}>
                <Icon className={`w-5 h-5 ${visual.iconColor}`} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                    {proposal.permissionName || proposal.permissionKey}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      copyText(proposal.permissionKey);
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 font-mono text-xs px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                    title="Copy capability key"
                  >
                    <span>#{proposal.permissionKey}</span>
                    {copiedKey ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3 opacity-60" />}
                  </button>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <ActionMenu
                ariaLabel="Request actions"
                trigger={<span className="text-xs font-semibold">Actions</span>}
                triggerClassName="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-3 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                align="right"
                items={[
                  ...(view.canEditCatalog
                    ? [
                        proposal.metadata?.catalogCapabilityId
                          ? {                              label: 'View capability',
                              icon: <FileCode className="h-3.5 w-3.5" />,
                              variant: 'primary' as const,
                              onClick: () =>
                                router.push(`/capabilities/${proposal.metadata?.catalogCapabilityId}`),
                            }
                          : {                              label: 'Create capability',
                              icon: <FileCode className="h-3.5 w-3.5" />,
                              onClick: () =>
                                router.push(`/capabilities/new?requestId=${encodeURIComponent(proposal.id)}`),
                            },
                      ]
                    : []),
                  {                    label: 'Copy capability key',
                    icon: <Copy className="h-3.5 w-3.5" />,
                    onClick: () => {
                      copyText(proposal.permissionKey);
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 1500);
                    },
                  },
                ]}
              />
              <StatusBadge proposal={proposal} />
            </div>
          </div>
        </div>

        {/* 2-Column Review Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Details & Code Preview */}
          <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-5">
          {/* Flat hairline 3-column metadata strip */}
          <dl className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800 pb-4 text-xs">
            <div className="pb-3 sm:pb-0 sm:pr-4">
              <dt className="text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider flex items-center gap-1">
                <User className="w-3 h-3 text-brand-500" />
                Requested by
              </dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-1 truncate">{requesterName}</dd>
            </div>
            <div className="py-3 sm:py-0 sm:px-4">
              <dt className="text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider flex items-center gap-1">
                <Smartphone className="w-3 h-3 text-brand-500" />
                Request context
              </dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-1 truncate">
                {miniAppName || 'General request'}
              </dd>
            </div>
            <div className="pt-3 sm:pt-0 sm:pl-4">
              <dt className="text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider flex items-center gap-1">
                <Tag className="w-3 h-3" />
                Target release
              </dt>
              <dd className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-1">
                {proposal.targetSuperAppVersion || targetVersion ? `v${proposal.targetSuperAppVersion || targetVersion}` : 'Not set'}
              </dd>
            </div>
          </dl>

          {proposal.description && (
            <div className="space-y-1 text-xs">
              <h2 className="font-bold uppercase tracking-wider text-slate-400">Why it is needed</h2>
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed max-w-prose">
                {proposal.description}
              </p>
            </div>
          )}

          {keySuggestion && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>
                {keySuggestion.key === proposal.permissionKey && keySuggestion.reason === 'exists' ? (
                  <>
                    <strong>{keySuggestion.name}</strong> already exists in the Super App. If this request is a duplicate,
                    reject it with &quot;Duplicate of existing capability&quot;.
                  </>
                ) : (
                  <>
                    Did the requester mean <strong>{keySuggestion.name}</strong>{' '}
                    (<span className="font-mono">{keySuggestion.key}</span>)?
                    {keySuggestion.reason === 'exists' && ' It already exists in the Super App.'}
                  </>
                )}
              </span>
            </div>
          )}

          {/* Collapsible Super App Code Changes */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowDiffs((v) => !v)}
              aria-expanded={showDiffs}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <FileCode className="w-4 h-4 text-emerald-500" />
                <span>
                  Super App code changes
                  {preview ? ` (${preview.files.length} file${preview.files.length === 1 ? '' : 's'})` : ''}
                </span>
              </span>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showDiffs ? 'rotate-180' : ''}`} />
            </button>

            {showDiffs && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-slate-100 dark:border-slate-800">
                {previewLoading && (
                  <div className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
                )}
                {!previewLoading && previewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Could not load the changes: {previewError}</span>
                  </div>
                )}
                {!previewLoading && preview && (
                  <>
                    {preview.files.map((f) => (
                      <div key={f.file} className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2">
                          <span>{f.label}</span>
                          <span className="font-mono text-xs text-slate-400 truncate">{f.file}</span>
                        </div>
                        <pre className="p-3 bg-slate-950 font-mono text-xs text-emerald-400 overflow-x-auto leading-relaxed">
                          {f.lines.map((l) => `+ ${l}`).join('\n')}
                        </pre>
                      </div>
                    ))}
                    {preview.note && (
                      <div
                        className={`p-3 rounded-xl text-xs flex items-start gap-2.5 border ${
                          preview.known
                            ? 'bg-sky-500/10 border-sky-500/20 text-sky-800 dark:text-sky-300'
                            : 'bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {preview.known ? (
                          <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-500" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                        )}
                        <span>{preview.note}</span>
                      </div>
                    )}
                    {!!preview.manualSteps?.length && (
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
                        <span className="font-semibold flex items-center gap-1.5">
                          <ClipboardList className="w-3.5 h-3.5 text-slate-400" />
                          Work for the Super App team (tracked in a task after approval)
                        </span>
                        <StepList steps={preview.manualSteps} />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          </div>

          {/* Right 5 cols: Decision or Progress */}
          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-4">
          {isPending ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700" role="tablist">
                {((view.canApprove ? ['APPROVE', 'REJECT'] : ['REJECT']) as DecisionTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={decisionTab === tab}
                    onClick={() => setDecisionTab(tab)}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      decisionTab === tab
                        ? tab === 'APPROVE'
                          ? 'bg-emerald-500 text-white shadow-xs font-bold'
                          : 'bg-rose-500 text-white shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab === 'APPROVE' ? <CheckCircle className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                    <span>{tab === 'APPROVE' ? 'Approve' : 'Reject'}</span>
                  </button>
                ))}
              </div>

              {decisionTab === 'APPROVE' && view.canApprove && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="final-capability-key" className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Tag className="w-3 h-3 text-brand-500" />
                      <span>Capability ID</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-slate-400 select-none">
                        #
                      </span>
                      <input
                        id="final-capability-key"
                        type="text"
                        value={finalCapabilityKey}
                        onChange={(e) =>
                          setFinalCapabilityKey(
                            e.target.value
                              .toLowerCase()
                              .replace(/\s+/g, '_')
                              .replace(/[^a-z0-9_]/g, ''),
                          )
                        }
                        onBlur={() =>
                          setFinalCapabilityKey((key) =>
                            key.replace(/_+/g, '_').replace(/^_+|_+$/g, ''),
                          )
                        }
                        placeholder="e.g. nfc_reader"
                        aria-invalid={!!finalCapabilityKey && !capabilityKeyValid}
                        className={`w-full h-10 pl-7 pr-3 font-mono text-sm rounded-xl border bg-slate-50/70 dark:bg-slate-800/90 text-slate-900 dark:text-white placeholder:text-slate-400 shadow-2xs outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 transition-all ${
                          finalCapabilityKey && !capabilityKeyValid
                            ? 'border-rose-400 focus:ring-rose-500/25'
                            : 'border-slate-300 dark:border-slate-600 hover:border-slate-400 dark:hover:border-slate-500 focus:ring-brand-500/25 focus:border-brand-500'
                        }`}
                      />
                    </div>
                    {!finalCapabilityKey.trim() ? (
                      <p className="text-xs text-rose-600 dark:text-rose-400">Capability ID is required.</p>
                    ) : !capabilityKeyValid ? (
                      <p className="text-xs text-rose-600 dark:text-rose-400">
                        Use lowercase letters, underscores, and start with a letter.
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Final key used for the catalog definition and SuperApp bridge.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="release-version" className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Tag className="w-3 h-3 text-brand-500" />
                      <span>Release it ships in</span>
                    </label>
                    <input
                      id="release-version"
                      type="text"
                      inputMode="decimal"
                      value={targetVersion}
                      onChange={(e) => setTargetVersion(e.target.value)}
                      placeholder="e.g. 1.4.0"
                      aria-invalid={!!targetVersion && !versionValid}
                      className={`w-full h-10 text-sm px-3.5 rounded-xl border bg-slate-50/70 dark:bg-slate-800/90 text-slate-900 dark:text-white placeholder:text-slate-400 shadow-2xs outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 font-mono transition-all ${
                        targetVersion && !versionValid
                          ? 'border-rose-400 focus:ring-rose-500/25'
                          : 'border-slate-300 dark:border-slate-600 hover:border-slate-400 dark:hover:border-slate-500 focus:ring-brand-500/25 focus:border-brand-500'
                      }`}
                    />
                    {targetVersion && !versionValid && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">Use the format 1.4.0 (three numbers).</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowAdvanced((v) => !v)}
                      aria-expanded={showAdvanced}
                      className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      <span>Advanced</span>
                      <span className="flex items-center gap-1.5 font-normal text-slate-400">
                        <span className="font-mono">{targetBranch}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                      </span>
                    </button>
                    {showAdvanced && (
                      <div className="px-3 pb-3 space-y-1">
                        <label htmlFor="target-branch" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          Code version to update (git branch)
                        </label>
                        <div className="w-full sm:w-64">
                          <Select
                            id="target-branch"
                            value={targetBranch}
                            onChange={(e) => setTargetBranch(e.target.value)}
                            className="h-9 text-xs py-1.5 font-mono"
                          >
                            {(branches.length ? branches : [targetBranch]).map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </Select>
                        </div>
                        {branchesFromFallback && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Couldn&apos;t load branches from the code repository; showing defaults.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleMarkInDevelopment}
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl"
                    >
                      <span>{isSubmitting ? 'Saving...' : 'Mark In Development'}</span>
                    </Button>
                    <Link
                      href="/capabilities?tab=proposals"
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      Cancel
                    </Link>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleApprove}
                      disabled={!canApproveSubmit}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                      <span>{isSubmitting ? 'Preparing the update...' : 'Approve and update the Super App'}</span>
                    </Button>
                  </div>
                </div>
              )}

              {decisionTab === 'REJECT' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="reject-reason" className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 text-rose-500" />
                        <span>Reason (required)</span>
                      </label>
                      <span className="text-xs text-slate-400">Sent to the requester</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {REJECTION_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setRejectReason(preset)}
                          className={`text-xs px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
                            rejectReason === preset
                              ? 'bg-rose-500 text-white border-rose-500 font-bold'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-400'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <textarea
                      id="reject-reason"
                      rows={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Explain why this capability is declined, so the developer knows what to do next..."
                      className="w-full text-sm p-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/30 dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-2xs outline-none focus:ring-2 focus:ring-rose-500/25 focus:border-rose-500 resize-none leading-relaxed placeholder:text-slate-400"
                    />
                    <p className={`text-xs tabular-nums ${rejectReasonOk ? 'text-slate-400' : 'text-rose-500 dark:text-rose-400'}`}>
                      {rejectReasonOk
                        ? 'The developer sees this reason on the request and in the notification.'
                        : `${rejectReason.trim().length}/${MIN_REJECT_REASON_LENGTH} characters minimum`}
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <Link
                      href="/capabilities?tab=proposals"
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      Cancel
                    </Link>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={handleReject}
                      disabled={isSubmitting || !rejectReasonOk}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{isSubmitting ? 'Rejecting...' : 'Reject request'}</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <ProposalProgress proposalId={proposal.id} refreshKey={result} />
              {proposal.status === 'PENDING_REVIEW' ? (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 space-y-3">
                  <p>
                    Waiting for a platform admin to review this request. You will be notified when a decision is made.
                  </p>
                  {view.canRequest && isMine(proposal, user?.id) && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleWithdraw}
                        disabled={withdrawing}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{withdrawing ? 'Withdrawing...' : 'Withdraw request'}</span>
                      </Button>
                    </div>
                  )}
                </div>
              ) : proposal.status === 'REJECTED' && !result ? (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-800 dark:text-rose-300 space-y-1">
                  <div className="flex items-center gap-2 font-bold">
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>Request declined</span>
                  </div>
                  {proposal.adminDecisionReason && (
                    <p className="text-xs text-rose-700 dark:text-rose-400 pl-6">Reason: {proposal.adminDecisionReason}</p>
                  )}
                </div>
              ) : proposal.status === 'WITHDRAWN' && !result ? (
                <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                  <div className="flex items-center gap-2 font-bold">
                    <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Request withdrawn</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 pl-6">
                    This request was withdrawn by the requester and is kept for history.
                  </p>
                </div>
              ) : (
                <CodeChangeResult
                  codeChange={
                    shownCodeChange ??
                    (proposal.metadata?.mrUrl
                      ? { status: 'created', mrUrl: proposal.metadata.mrUrl }
                      : null)
                  }
                  targetVersion={result ? targetVersion.trim() : proposal.targetSuperAppVersion}
                  retrying={retrying}
                  onRetry={handleRetry}
                />
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </ProtectedRoute>
  );
}
