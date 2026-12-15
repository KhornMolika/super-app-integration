import type { LucideIcon } from 'lucide-react';
import {
  Archive,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileDiff,
  Hammer,
  MessageSquare,
  MessageSquareWarning,
  Pause,
  Play,
  Rocket,
  RotateCcw,
  Send,
  Smartphone,
  Trash2,
  Undo2,
  XCircle,
} from 'lucide-react';
import type { ServerAllowedActions } from '@/components/miniapp-detail/miniappActions';

/** Keys of GET /mini-apps/:id/allowed-actions.actions. */
export type MiniAppActionKey =
  | 'view'
  | 'sandbox'
  | 'edit'
  | 'submit'
  | 'revertToDraft'
  | 'deleteRevision'
  | 'deleteApp'
  | 'requestRollback'
  | 'cancelRollbackRequest'
  | 'passTesting'
  | 'failTesting'
  | 'approve'
  | 'requestChanges'
  | 'rebuildTestBuild'
  | 'suspend'
  | 'resume'
  | 'requestArchive'
  | 'decideArchive'
  | 'rollback'
  | 'decideRollback'
  | 'publishRevision'
  | 'activate'
  | 'archive'
  | 'restore'
  | 'purge'
  | 'downloadTestApk';

export type MiniAppActionTone = 'default' | 'primary' | 'info' | 'warning' | 'danger';

export interface MiniAppActionMeta {
  label: string;
  icon: LucideIcon;
  tone: MiniAppActionTone;
  group: 'primary' | 'secondary' | 'manage' | 'danger';
}

/**
 * One UI vocabulary for every server action flag. Ordering here is only
 * presentation; whether an entry appears is always read from allowedActions.
 */
export const MINIAPP_ACTION_META: Record<MiniAppActionKey, MiniAppActionMeta> = {
  view: { label: 'View', icon: Eye, tone: 'default', group: 'secondary' },
  sandbox: { label: 'Sandbox preview', icon: Smartphone, tone: 'info', group: 'secondary' },
  downloadTestApk: { label: 'Download test APK', icon: Download, tone: 'default', group: 'secondary' },
  edit: { label: 'Edit', icon: Edit3, tone: 'default', group: 'secondary' },
  submit: { label: 'Submit for review', icon: Send, tone: 'primary', group: 'primary' },
  approve: { label: 'Approve', icon: CheckCircle2, tone: 'primary', group: 'primary' },
  requestChanges: { label: 'Request changes', icon: MessageSquareWarning, tone: 'warning', group: 'primary' },
  revertToDraft: { label: 'Revert to draft', icon: Undo2, tone: 'default', group: 'secondary' },
  passTesting: { label: 'Pass testing', icon: CheckCircle2, tone: 'primary', group: 'primary' },
  failTesting: { label: 'Fail testing', icon: XCircle, tone: 'danger', group: 'primary' },
  rebuildTestBuild: { label: 'Rebuild test build', icon: Hammer, tone: 'default', group: 'secondary' },
  publishRevision: { label: 'Publish revision', icon: Rocket, tone: 'primary', group: 'primary' },
  activate: { label: 'Activate', icon: Rocket, tone: 'primary', group: 'primary' },
  requestRollback: { label: 'Request rollback', icon: RotateCcw, tone: 'default', group: 'manage' },
  cancelRollbackRequest: { label: 'Cancel rollback request', icon: RotateCcw, tone: 'default', group: 'manage' },
  decideRollback: { label: 'Decide rollback request', icon: RotateCcw, tone: 'default', group: 'manage' },
  rollback: { label: 'Rollback', icon: RotateCcw, tone: 'warning', group: 'manage' },
  deleteRevision: { label: 'Delete revision', icon: Trash2, tone: 'danger', group: 'danger' },
  deleteApp: { label: 'Delete app', icon: Trash2, tone: 'danger', group: 'danger' },
  purge: { label: 'Delete permanently', icon: Trash2, tone: 'danger', group: 'danger' },
  suspend: { label: 'Suspend', icon: Pause, tone: 'warning', group: 'manage' },
  resume: { label: 'Resume', icon: Play, tone: 'primary', group: 'primary' },
  requestArchive: { label: 'Request archive', icon: Archive, tone: 'warning', group: 'manage' },
  decideArchive: { label: 'Decide archive request', icon: Archive, tone: 'warning', group: 'manage' },
  restore: { label: 'Restore', icon: RotateCcw, tone: 'primary', group: 'primary' },
  archive: { label: 'Archive', icon: Archive, tone: 'danger', group: 'danger' },
};

/** Menu order: immediate workflow, supporting, management, then destructive. */
export const MINIAPP_ACTION_ORDER: MiniAppActionKey[] = [
  'view',
  'submit',
  'approve',
  'passTesting',
  'failTesting',
  'publishRevision',
  'activate',
  'resume',
  'restore',
  'requestChanges',
  'sandbox',
  'downloadTestApk',
  'edit',
  'rebuildTestBuild',
  'revertToDraft',
  'requestRollback',
  'cancelRollbackRequest',
  'decideRollback',
  'rollback',
  'suspend',
  'requestArchive',
  'decideArchive',
  'deleteRevision',
  'deleteApp',
  'archive',
  'purge',
];

export function hasAllowedActionsPayload(app: unknown): app is { allowedActions: ServerAllowedActions } {
  const actions = (app as { allowedActions?: ServerAllowedActions } | null)?.allowedActions;
  return Boolean(actions && typeof actions.actions === 'object');
}

export function hasMiniAppAction(app: unknown, key: MiniAppActionKey): boolean {
  const payload = (app as { allowedActions?: ServerAllowedActions } | null)?.allowedActions;
  return Boolean(payload?.actions?.[key]);
}

/** Every true server flag, in catalog order. Never adds a key on its own. */
export function allowedActionKeys(app: unknown): MiniAppActionKey[] {
  if (!hasAllowedActionsPayload(app)) return [];
  return MINIAPP_ACTION_ORDER.filter((key) => hasMiniAppAction(app, key));
}

export interface MiniAppActionEntry {
  key: MiniAppActionKey;
  enabled: boolean;
  reason?: string;
}

/**
 * Table-menu actions in catalog order. Enabled flags come from
 * `allowedActions.actions`; a blocked Approve in review is kept visible as a
 * disabled entry using the server-supplied `reasons.approve` (which the server
 * only sends to reviewers who can approve).
 */
export function listedActionEntries(app: unknown): MiniAppActionEntry[] {
  if (!hasAllowedActionsPayload(app)) return [];
  const payload = app.allowedActions;
  const entries: MiniAppActionEntry[] = [];
  for (const key of MINIAPP_ACTION_ORDER) {
    if (hasMiniAppAction(app, key)) {
      entries.push({ key, enabled: true });
      continue;
    }
    if (key === 'approve' && payload.reasons?.approve) {
      entries.push({ key, enabled: false, reason: payload.reasons.approve });
    }
  }
  return entries;
}

export const EXTRA_NAV_ICONS = {
  feedback: MessageSquare,
  review: FileDiff,
};
