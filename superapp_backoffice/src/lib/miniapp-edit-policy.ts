/**
 * What saving Edit info or Edit configuration does, for each stage of a mini
 * app. The backend applies the same rules (miniapp-mutation.helper); this
 * module only tells the two edit pages what to say and which buttons to show.
 *
 * | Stage                                   | Edit info            | Edit configuration                       |
 * | --------------------------------------- | -------------------- | ---------------------------------------- |
 * | Draft, changes requested                | saved directly       | save as draft, or save and submit (scan) |
 * | In review (scan or Super Admin review)  | saved directly       | saved, the scan runs again               |
 * | Approved, testing, test passed, failed  | saved directly       | saved, back to scan and review           |
 * | Test build running                      | saved directly       | waits for the build to finish            |
 * | Live                                    | new version (review) | new version (scan, review, test build)   |
 * | Suspended                               | new version (review) | new version; app stays hidden            |
 * | Archived                                | read only            | read only                                |
 */

export type InfoMode = 'direct' | 'new-version' | 'blocked';
export type ConfigMode = 'draft' | 'rescan' | 'back-to-review' | 'wait' | 'new-version' | 'blocked';

export interface EditPolicySubject {
  status?: string | null;
  availabilityStatus?: string | null;
  buildStatus?: string | null;
  integrationMethod?: string | null;
  currentReleaseVersion?: string | null;
  pendingRevision?: { version?: string | null; infoOnly?: boolean | null } | null;
}

export interface EditPolicy {
  info: InfoMode;
  config: ConfigMode;
  /** Short label for the page's badge. */
  infoBadge: string;
  configBadge: string;
  /** One sentence under the title: what happens when you save. */
  infoNote: string;
  configNote: string;
  /** Steps strip, in order. */
  infoSteps: string[];
  configSteps: string[];
  /** Why editing is not possible right now (blocked or wait). */
  infoBlockedReason?: string;
  configBlockedReason?: string;
  /** A version already in review that a save will update. */
  pendingVersion?: string;
  liveVersion?: string;
}

const DRAFT = ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'];
const REVIEW = ['SUBMITTED', 'IN_REVIEW'];
const RUNNING_BUILD = ['BUILDING', 'QUEUED', 'RUNNING'];
export const COMPILED = ['FLUTTER_PACKAGE', 'NATIVE_SDK'];

const ARCHIVED_REASON =
  'This mini app is archived and read only. A Super Admin can Restore it as a draft to change it again.';
const BUILD_REASON =
  'A test build is running for this mini app. Change the configuration when it finishes (a few minutes); Edit info works now.';

export function editPolicy(app: EditPolicySubject | null | undefined): EditPolicy {
  const status = String(app?.status || 'DRAFT').toUpperCase();
  const availability = String(app?.availabilityStatus || '').toUpperCase();
  const build = String(app?.buildStatus || '').toUpperCase();
  const compiled = COMPILED.includes(String(app?.integrationMethod || '').toUpperCase());
  const pendingVersion = app?.pendingRevision?.version || undefined;
  const liveVersion = app?.currentReleaseVersion || undefined;
  const buildRunning = status === 'BUILDING' || RUNNING_BUILD.includes(build);

  if (status === 'ARCHIVED') {
    return {
      info: 'blocked',
      config: 'blocked',
      infoBadge: 'Read only',
      configBadge: 'Read only',
      infoNote: ARCHIVED_REASON,
      configNote: ARCHIVED_REASON,
      infoSteps: [],
      configSteps: [],
      infoBlockedReason: ARCHIVED_REASON,
      configBlockedReason: ARCHIVED_REASON,
    };
  }

  const suspended = availability === 'SUSPENDED';
  const live = status === 'ACTIVE' || availability === 'PRODUCTION' || suspended;
  if (live) {
    const updates = pendingVersion
      ? `Updates version ${pendingVersion}, which is already in review.`
      : 'Creates a new version.';
    const keeps = liveVersion
      ? ` Version ${liveVersion} keeps serving until the new one is published.`
      : '';
    const hidden = suspended ? ' The app stays hidden until it is resumed.' : '';
    return {
      info: 'new-version',
      config: buildRunning ? 'wait' : 'new-version',
      infoBadge: 'New version · review',
      configBadge: 'New version · scan and review',
      infoNote: `${updates} A Super Admin reviews listing changes before they go live (no security scan).${keeps}${hidden}`,
      configNote: `${updates} It goes through the security scan and a Super Admin review${compiled ? ', then a test build' : ''}.${keeps}${hidden}`,
      infoSteps: ['Your changes', 'Super Admin review', 'Publish'],
      configSteps: [
        'Your changes',
        'Security scan',
        'Super Admin review',
        ...(compiled ? ['Test build on devices'] : []),
        'Publish',
      ],
      configBlockedReason: buildRunning ? BUILD_REASON : undefined,
      pendingVersion,
      liveVersion,
    };
  }

  const directInfo = {
    info: 'direct' as const,
    infoBadge: 'Saved directly',
    infoSteps: ['Your changes', 'Saved'],
  };

  if (DRAFT.includes(status)) {
    return {
      ...directInfo,
      infoNote: 'Saved to the draft straight away. Nothing is scanned until you submit.',
      config: 'draft',
      configBadge: 'Draft',
      configNote:
        'Save as draft keeps working on it without a scan. Save & submit sends it to the security scan and a Super Admin review.',
      configSteps: ['Your changes', 'Security scan', 'Super Admin review', ...(compiled ? ['Test build on devices'] : []), 'Go live'],
    };
  }

  if (REVIEW.includes(status)) {
    return {
      ...directInfo,
      infoNote: 'Saved straight away; the reviewer sees the new info. The scan does not run again.',
      config: 'rescan',
      configBadge: 'Scan runs again',
      configNote: 'Saving replaces what is in review and runs the security scan again. The review starts over.',
      configSteps: ['Your changes', 'Security scan', 'Super Admin review', ...(compiled ? ['Test build on devices'] : []), 'Go live'],
    };
  }

  // Approved, testing, test passed, build failed, building
  return {
    ...directInfo,
    infoNote: 'Saved straight away. The approval and the test build stay valid.',
    config: buildRunning ? 'wait' : 'back-to-review',
    configBadge: 'Back to scan and review',
    configNote:
      'The tested setup changes, so saving sends the app back to the security scan and a Super Admin review. The approval and the current test build are reset.',
    configSteps: ['Your changes', 'Security scan', 'Super Admin review', ...(compiled ? ['Test build on devices'] : []), 'Go live'],
    configBlockedReason: buildRunning ? BUILD_REASON : undefined,
  };
}

/** Label of the main save button on each page. */
export function infoSaveLabel(policy: EditPolicy): string {
  if (policy.info === 'new-version') return policy.pendingVersion ? 'Update version in review' : 'Submit new version';
  return 'Save changes';
}

export function configSaveLabel(policy: EditPolicy): string {
  switch (policy.config) {
    case 'draft':
      return 'Save & submit for scan';
    case 'rescan':
      return 'Save & scan again';
    case 'back-to-review':
      return 'Save & send to review';
    case 'new-version':
      return policy.pendingVersion ? 'Update version in review' : 'Submit new version';
    default:
      return 'Save';
  }
}
