/**
 * Tells "Jenkins has not started the scan yet" apart from "the scan is
 * running or lost", so a scan stuck behind Jenkins is waited for instead of
 * failed after 15 minutes. Example: Jenkins in "Prepare for shutdown" keeps
 * new builds waiting for an executor until it restarts.
 */

/** Console lines Jenkins prints while a pipeline waits for somewhere to run. */
const WAITING_MARKERS = [
  'Still waiting to schedule task',
  'Waiting for next available executor',
  'Pausing (shutting down)',
];
const SHUTDOWN_MARKER = 'Pausing (shutting down)';
/** Printed once the pipeline got an executor and actually runs. */
const RUNNING_MARKER = 'Running on ';

export const SHUTDOWN_REASON =
  'Jenkins is preparing to shut down and is not starting new builds. ' +
  'The scan starts once Jenkins restarts or the shutdown is cancelled (Manage Jenkins).';

export interface ScanBuildView {
  building?: boolean;
  consoleText?: string;
}

export interface JenkinsQueueView {
  reachable: boolean;
  quietingDown: boolean;
  /** This app's scan is in the Jenkins queue (not started). */
  queued: boolean;
  why?: string;
}

/** True when the build's console shows it waiting for an executor, not running. */
export function waitingForExecutor(consoleText = ''): boolean {
  const lastWait = Math.max(
    ...WAITING_MARKERS.map((m) => consoleText.lastIndexOf(m)),
  );
  return lastWait >= 0 && lastWait > consoleText.lastIndexOf(RUNNING_MARKER);
}

/**
 * Why this app's scan has not started on Jenkins, or null when it is running,
 * finished, or Jenkins shows nothing waiting for it.
 *
 * `build` is this app's own build (already matched by MINIAPP_ID), if Jenkins
 * has created one; `jenkins` is the controller and queue state.
 */
export function scanWaitReason(input: {
  build?: ScanBuildView;
  jenkins?: JenkinsQueueView;
}): string | null {
  const { build, jenkins } = input;
  if (build?.building) {
    if (!waitingForExecutor(build.consoleText)) return null; // running
    if (
      (build.consoleText || '').includes(SHUTDOWN_MARKER) ||
      jenkins?.quietingDown
    ) {
      return SHUTDOWN_REASON;
    }
    return 'Jenkins has not given the scan an executor yet (all executors are busy or offline).';
  }
  if (!jenkins?.reachable) return null;
  if (jenkins.queued) {
    if (jenkins.quietingDown) return SHUTDOWN_REASON;
    const why = (jenkins.why || '').trim().replace(/\s+/g, ' ');
    return `The scan is waiting in the Jenkins queue${why ? `: ${why}` : ''}.`;
  }
  // Nothing of ours on Jenkins yet, but Jenkins will not start anything now
  if (jenkins.quietingDown && !build) return SHUTDOWN_REASON;
  return null;
}

/** MINIAPP_ID from a Jenkins queue item's `params` string ("\nNAME=value" lines). */
export function queuedMiniAppId(params: unknown): string | undefined {
  if (typeof params !== 'string') return undefined;
  const m = /(?:^|\n)MINIAPP_ID=([^\n]*)/.exec(params);
  return m ? m[1].trim() : undefined;
}
