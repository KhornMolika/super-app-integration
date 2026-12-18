/**
 * The current suspension and archive request of an app, replayed from its
 * status events (mini_app_status_events, Phase 6f). Same shapes the
 * Backoffice reads (MiniAppSuspension, MiniAppArchiveRequest).
 *
 * No imports: the MiniApp entity uses this after load.
 */

export interface StatusEventLike {
  type?: string | null;
  reason?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  previousAvailability?: string | null;
  targetVersionId?: string | null;
  createdAt?: Date | string | null;
}

export interface SuspensionState {
  reason: string;
  suspendedById?: string;
  suspendedByName?: string;
  suspendedAt: string;
  previousAvailability?: string;
  archivedAt?: string;
}

export interface ArchiveRequestState {
  reason: string;
  requestedById?: string;
  requestedByName?: string;
  requestedAt: string;
}

/** An open request to serve a PREVIOUS version again (decided by a Super Admin). */
export interface RollbackRequestState {
  reason: string;
  targetVersionId: string;
  requestedById?: string;
  requestedByName?: string;
  requestedAt: string;
}

const iso = (d: Date | string | null | undefined) =>
  d ? (d instanceof Date ? d.toISOString() : new Date(d).toISOString()) : new Date(0).toISOString();
const opt = (v: string | null | undefined) => (v == null ? undefined : v);

/** Oldest first; events at the same moment keep their order. */
export function sortEvents<T extends StatusEventLike>(events: T[]): T[] {
  return events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => new Date(a.e.createdAt || 0).getTime() - new Date(b.e.createdAt || 0).getTime() || a.i - b.i)
    .map((x) => x.e);
}

export function retirementStateOf(events: StatusEventLike[] | null | undefined): {
  suspension: SuspensionState | null;
  archiveRequest: ArchiveRequestState | null;
  rollbackRequest: RollbackRequestState | null;
} {
  let suspension: SuspensionState | null = null;
  let archiveRequest: ArchiveRequestState | null = null;
  let rollbackRequest: RollbackRequestState | null = null;
  for (const e of sortEvents(events ?? [])) {
    const at = iso(e.createdAt);
    switch (String(e.type || '').toUpperCase()) {
      case 'SUSPENDED':
        suspension = {
          reason: e.reason ?? '',
          suspendedById: opt(e.actorId),
          suspendedByName: opt(e.actorName),
          suspendedAt: at,
          previousAvailability: opt(e.previousAvailability),
        };
        break;
      case 'ARCHIVED':
        // Archiving a suspended app keeps who suspended it and when
        suspension = {
          ...(suspension ?? {
            suspendedById: opt(e.actorId),
            suspendedByName: opt(e.actorName),
            suspendedAt: at,
            previousAvailability: opt(e.previousAvailability),
          }),
          reason: e.reason ?? '',
          archivedAt: at,
        };
        archiveRequest = null;
        rollbackRequest = null;
        break;
      case 'RESUMED':
      case 'RESTORED':
        suspension = null;
        archiveRequest = null;
        rollbackRequest = null;
        break;
      case 'ARCHIVE_REQUESTED':
        archiveRequest = {
          reason: e.reason ?? '',
          requestedById: opt(e.actorId),
          requestedByName: opt(e.actorName),
          requestedAt: at,
        };
        break;
      case 'ARCHIVE_DECLINED':
        archiveRequest = null;
        break;
      case 'ROLLBACK_REQUESTED':
        rollbackRequest = {
          reason: e.reason ?? '',
          targetVersionId: e.targetVersionId ?? '',
          requestedById: opt(e.actorId),
          requestedByName: opt(e.actorName),
          requestedAt: at,
        };
        break;
      case 'ROLLBACK_DECLINED':
      case 'ROLLBACK_CANCELLED':
      case 'ROLLBACK_APPLIED':
        rollbackRequest = null;
        break;
    }
  }
  return { suspension, archiveRequest, rollbackRequest };
}

/**
 * True when a rollback was applied to a suspended app and the automatic resume
 * that waits for the target version's rescan to PASS has not happened yet.
 * Any later resume, new suspension, archive or restore clears the marker.
 */
export function rollbackResumePending(events: StatusEventLike[] | null | undefined): boolean {
  let pending = false;
  for (const e of sortEvents(events ?? [])) {
    switch (String(e.type || '').toUpperCase()) {
      case 'ROLLBACK_RESUME_PENDING':
        pending = true;
        break;
      case 'SUSPENDED':
      case 'RESUMED':
      case 'ARCHIVED':
      case 'RESTORED':
        pending = false;
        break;
    }
  }
  return pending;
}
