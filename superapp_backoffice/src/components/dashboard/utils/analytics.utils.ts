import { User } from '@/api/users.api';
import { Organization } from '@/api/organizations.api';
import { ActivityDataPoint, DonutTab, OrgStatItem } from '../types';
import { appStatusOf, versionStageOf } from '@/components/miniapp-detail/MiniAppStatusBadges';

/**
 * Generates 90-day activity trend telemetry aggregated by date.
 */
export function generateActivityTrend(miniAppsList: any[]): ActivityDataPoint[] {
  const days: ActivityDataPoint[] = [];
  const now = new Date();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  for (let i = 89; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().split('T')[0];
    const label = `${monthNames[d.getMonth()]} ${d.getDate()}`;

    // Count actual miniApps created or updated on this exact date
    const appSubs = miniAppsList.filter((app) => {
      const dStr = app.createdAt || app.updatedAt;
      return dStr ? dStr.startsWith(iso) : false;
    }).length;

    const appRevs = miniAppsList.filter((app) => {
      const appStatus = appStatusOf(app);
      const stage = versionStageOf(app);
      const isLiveOrReview = appStatus === 'LIVE' || (stage !== null && stage !== 'DRAFT');
      if (!isLiveOrReview) return false;
      const dStr = app.updatedAt || app.createdAt;
      return dStr ? dStr.startsWith(iso) : false;
    }).length;

    days.push({
      date: iso,
      label,
      submissions: appSubs,
      reviews: appRevs,
    });
  }

  return days;
}

type AppStatusGroup = 'DRAFT' | 'LIVE' | 'SUSPENDED' | 'ARCHIVED';
type VersionStageGroup =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'TESTING'
  | 'READY_TO_PUBLISH'
  | 'ACTIVE'
  | 'RELEASED';

function getAppStatusGroup(app: any): AppStatusGroup {
  const status = appStatusOf(app);
  if (status === 'LIVE' || status === 'SUSPENDED' || status === 'ARCHIVED') {
    return status;
  }
  return 'DRAFT';
}

function getVersionStageGroup(app: any): VersionStageGroup {
  const status = appStatusOf(app);
  if (status === 'SUSPENDED' || status === 'ARCHIVED') return 'RELEASED';

  const pendingStage = String(app?.pendingRevision?.revisionStatus || '')
    .trim()
    .toUpperCase();
  if (pendingStage) {
    if (pendingStage === 'ACTIVE') return 'RELEASED';
    if (
      pendingStage === 'DRAFT' ||
      pendingStage === 'PENDING_REVIEW' ||
      pendingStage === 'CHANGES_REQUESTED' ||
      pendingStage === 'TESTING' ||
      pendingStage === 'READY_TO_PUBLISH'
    ) {
      return pendingStage;
    }
  }

  if (status === 'LIVE') return 'RELEASED';

  const stage = versionStageOf(app);
  if (
    stage === 'ACTIVE' ||
    stage === 'READY_TO_PUBLISH' ||
    stage === 'TESTING' ||
    stage === 'PENDING_REVIEW' ||
    stage === 'CHANGES_REQUESTED'
  ) {
    return stage;
  }
  return 'DRAFT';
}

/**
 * Builds donut chart tabs for app status, version stage, integrations, and optionally user roles.
 */
export function generateDonutTabs(
  miniAppsList: any[],
  usersList: User[],
  canReadUsers: boolean,
): DonutTab[] {
  // 1. App status breakdown (mini_apps.status)
  const statusCounts: Record<AppStatusGroup, number> = {
    DRAFT: 0,
    LIVE: 0,
    SUSPENDED: 0,
    ARCHIVED: 0,
  };
  // 2. Version stage breakdown (working version / pending revision)
  const stageCounts: Record<VersionStageGroup, number> = {
    DRAFT: 0,
    PENDING_REVIEW: 0,
    CHANGES_REQUESTED: 0,
    TESTING: 0,
    READY_TO_PUBLISH: 0,
    ACTIVE: 0,
    RELEASED: 0,
  };

  miniAppsList.forEach((app) => {
    statusCounts[getAppStatusGroup(app)]++;
    stageCounts[getVersionStageGroup(app)]++;
  });

  const statusTab: DonutTab = {
    id: 'status',
    label: 'Status',
    centerLabel: 'MiniApps',
    footerLabel: 'App statuses',
    segments: [
      { label: 'Draft', value: statusCounts.DRAFT, color: '#64748b' },
      { label: 'Live', value: statusCounts.LIVE, color: '#10b981' },
      { label: 'Suspended', value: statusCounts.SUSPENDED, color: '#f97316' },
      { label: 'Archived', value: statusCounts.ARCHIVED, color: '#94a3b8' },
    ],
  };

  const versionStageTab: DonutTab = {
    id: 'version_stage',
    label: 'Version Stage',
    centerLabel: 'MiniApps',
    footerLabel: 'Version stages',
    segments: [
      { label: 'Draft', value: stageCounts.DRAFT, color: '#64748b' },
      { label: 'Pending review', value: stageCounts.PENDING_REVIEW, color: '#f59e0b' },
      { label: 'Changes requested', value: stageCounts.CHANGES_REQUESTED, color: '#f43f5e' },
      { label: 'Testing', value: stageCounts.TESTING, color: '#0ea5e9' },
      { label: 'Ready to publish', value: stageCounts.READY_TO_PUBLISH, color: '#6366f1' },
      { label: 'Active', value: stageCounts.ACTIVE, color: '#14b8a6' },
      { label: 'Released', value: stageCounts.RELEASED, color: '#10b981' },
    ],
  };

  // Integration methods breakdown
  const webviewCount = miniAppsList.filter((a) => a.integrationMethod === 'WEBVIEW').length;
  const flutterCount = miniAppsList.filter((a) => a.integrationMethod === 'FLUTTER_PACKAGE' || !a.integrationMethod).length;
  const deepLinkCount = miniAppsList.filter((a) => a.integrationMethod === 'DEEP_LINK').length;
  const nativeSdkCount = miniAppsList.filter((a) => a.integrationMethod === 'NATIVE_SDK').length;

  const integrationTab: DonutTab = {
    id: 'integration',
    label: 'Integrations',
    centerLabel: 'MiniApps',
    footerLabel: 'Integration types',
    segments: [
      { label: 'Flutter', value: flutterCount, color: '#06b6d4' },
      { label: 'WebView', value: webviewCount, color: '#3b82f6' },
      { label: 'Deep Link', value: deepLinkCount, color: '#8b5cf6' },
      { label: 'Native SDK', value: nativeSdkCount, color: '#ec4899' },
    ],
  };

  // User roles breakdown if permitted
  if (canReadUsers && usersList.length > 0) {
    let superAdmins = 0;
    let admins = 0;
    let devs = 0;

    usersList.forEach((u) => {
      const uRole = u.role?.name || (u.roles && u.roles[0]?.name) || '';
      if (uRole === 'SUPER_ADMIN') superAdmins++;
      else if (uRole === 'ORG_ADMIN') admins++;
      else devs++;
    });

    const userRolesTab: DonutTab = {
      id: 'user_roles',
      label: 'Roles',
      centerLabel: 'Users',
      footerLabel: 'User roles',
      segments: [
        { label: 'Developers', value: devs, color: '#6366f1' },
        { label: 'Org Admins', value: admins, color: '#0ea5e9' },
        { label: 'Super Admins', value: superAdmins, color: '#8b5cf6' },
      ],
    };

    return [statusTab, versionStageTab, integrationTab, userRolesTab];
  }

  return [statusTab, versionStageTab, integrationTab];
}

/**
 * Computes organization metrics with attached miniApps count and sorts descending.
 */
export function generateOrgStats(
  organizationsList: Organization[],
  miniAppsList: any[],
): OrgStatItem[] {
  return organizationsList
    .map((org) => {
      const orgApps = miniAppsList.filter(
        (app) =>
          app.organizationId === org.id ||
          app.organization?.id === org.id ||
          (app.organization?.name && app.organization.name === org.name),
      );
      return {
        id: org.id,
        name: org.name,
        code: org.code,
        parentAuthority: org.parentAuthority,
        status: org.status,
        miniAppsCount: orgApps.length,
      };
    })
    .sort((a, b) => b.miniAppsCount - a.miniAppsCount);
}

/**
 * Counts user roles and unapproved/pending statuses.
 */
export function calculateUserCounts(usersList: User[]) {
  let devCount = 0;
  let admCount = 0;
  let pendingUserCount = 0;

  usersList.forEach((u) => {
    const uRole = u.role?.name || (u.roles && u.roles[0]?.name) || '';
    if (uRole === 'MA_DEVELOPER' || uRole === 'MINI_APP_DEVELOPER') {
      devCount++;
    } else if (uRole === 'ORG_ADMIN' || uRole === 'SUPER_ADMIN') {
      admCount++;
    }
    if (u.status === 'PENDING' || u.isActive === false) {
      pendingUserCount++;
    }
  });

  return { devCount, admCount, pendingUserCount };
}
