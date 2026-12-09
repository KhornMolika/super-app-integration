import { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '@/lib/auth';
import {
  miniappsApi,
  permissionsApi,
  superAppApi,
  telegramApi,
  isBackendUnreachableError,
  unwrapData,
} from '@/api';
import { usersApi, User } from '@/api/users.api';
import { organizationsApi, Organization } from '@/api/organizations.api';
import {
  DashboardMetrics,
  StorageInfo,
  TelegramInfo,
  DashboardInfrastructureUrls,
} from '../types';
import {
  generateActivityTrend,
  generateDonutTabs,
  generateOrgStats,
  calculateUserCounts,
} from '../utils/analytics.utils';
import { versionStageOf } from '@/components/miniapp-detail/MiniAppStatusBadges';
import { MINIAPP_TOPICS, useLiveRefresh } from '@/lib/realtime';

export function useDashboardData() {
  const { can, role, user } = useAuth();
  const isManager = role === 'MA_DEVELOPER';

  const [metrics, setMetrics] = useState<DashboardMetrics>({
    totalMiniApps: 0,
    pendingReviews: 0,
    pendingProposals: 0,
    supportedPermissions: 0,
    superAppTestVersion: 'v0.0.1',
    officialReleaseVersion: 'None yet',
    totalUsers: 0,
    totalOrganizations: 0,
    developerCount: 0,
    adminCount: 0,
    pendingUsersCount: 0,
  });

  const [miniAppsList, setMiniAppsList] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [organizationsList, setOrganizationsList] = useState<Organization[]>([]);
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [telegramInfo, setTelegramInfo] = useState<TelegramInfo | null>(null);
  const [ecosystemData, setEcosystemData] = useState<any>(null);
  const [isBackendDown, setIsBackendDown] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const fetchMetrics = useCallback(async (quiet?: boolean) => {
    try {
      let isDown = false;

      // Base calls accessible by all authorized backoffice sessions
      const calls: Promise<any>[] = [
        miniappsApi.getAll().catch((err) => {
          if (isBackendUnreachableError(err)) isDown = true;
          return [];
        }),
        permissionsApi.getProposals().catch((err) => {
          if (isBackendUnreachableError(err)) isDown = true;
          return [];
        }),
        permissionsApi.getAll().catch((err) => {
          if (isBackendUnreachableError(err)) isDown = true;
          return [];
        }),
        superAppApi.getEcosystemStatus().catch((err) => {
          if (isBackendUnreachableError(err)) isDown = true;
          return null;
        }),
        can('settings:manage')
          ? superAppApi.getStorageLicenseStatus().catch(() => null)
          : Promise.resolve(null),
        telegramApi.getStatus().catch(() => null),
      ];

      // Role-gated call: users directory
      if (can('user:read')) {
        calls.push(
          usersApi.getAll().catch((err) => {
            if (isBackendUnreachableError(err)) isDown = true;
            return [];
          }),
        );
      } else {
        calls.push(Promise.resolve([]));
      }

      // Role-gated call: organizations directory
      if (can('organization:read')) {
        calls.push(
          organizationsApi.getAll().catch((err) => {
            if (isBackendUnreachableError(err)) isDown = true;
            return [];
          }),
        );
      } else {
        calls.push(Promise.resolve([]));
      }

      const [
        miniAppsRes,
        proposalsRes,
        permissionsRes,
        ecosystem,
        storage,
        telegram,
        usersRes,
        orgsRes,
      ] = await Promise.all(calls);

      setIsBackendDown(isDown);

      const rawApps = unwrapData<any>(miniAppsRes);
      setMiniAppsList(rawApps);

      const rawUsers = unwrapData<User>(usersRes);
      setUsersList(rawUsers);

      const rawOrgs = unwrapData<Organization>(orgsRes);
      setOrganizationsList(rawOrgs);

      // Pending MiniApps needing review (working stages)
      const pendingApps = rawApps.filter((a: any) => {
        const stage = versionStageOf(a);
        return stage === 'IN_REVIEW' || stage === 'SUBMITTED';
      });

      // Pending Permission Proposals needing review
      const rawProposals = unwrapData<any>(proposalsRes);
      const pendingProposals = rawProposals.filter(
        (p: any) => p.status === 'PENDING_REVIEW' || p.status === 'Pending',
      );

      const permissions = unwrapData<any>(permissionsRes);
      const { devCount, admCount, pendingUserCount } = calculateUserCounts(rawUsers);

      setMetrics({
        totalMiniApps: rawApps.length,
        pendingReviews: pendingApps.length,
        pendingProposals: pendingProposals.length,
        supportedPermissions: permissions.length,
        superAppTestVersion: ecosystem?.superAppTestVersion || ecosystem?.superAppVersion || 'v0.0.1',
        officialReleaseVersion: ecosystem?.officialReleaseVersion || 'None yet',
        totalUsers: rawUsers.length,
        totalOrganizations: rawOrgs.length,
        developerCount: devCount,
        adminCount: admCount,
        pendingUsersCount: pendingUserCount,
      });

      if (ecosystem) setEcosystemData(ecosystem);
      if (storage) setStorageInfo(storage);
      if (telegram) setTelegramInfo(telegram);
    } catch (e) {
      console.error('Failed to fetch dashboard metrics', e);
      if (isBackendUnreachableError(e)) {
        setIsBackendDown(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [can]);
  useLiveRefresh([...MINIAPP_TOPICS, 'user', 'organization', 'capability', 'release', 'setting'], () => fetchMetrics(true), { debounceMs: 1500 });

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics, role]);

  // Derived ecosystem URLs
  const urls: DashboardInfrastructureUrls = useMemo(() => {
    const nexusUrl = ecosystemData?.integratedServices?.nexusRegistry?.url || 'http://localhost:8081';
    const jenkinsUrl = ecosystemData?.integratedServices?.jenkinsCiCd?.url || 'http://localhost:8085';
    const botUsername =
      telegramInfo?.botUsername || ecosystemData?.integratedServices?.telegramBot?.username || 'superapp_notification_bot';
    const botUrl = `https://t.me/${botUsername}`;
    const storageEndpoint =
      storageInfo?.endpoint || ecosystemData?.integratedServices?.minioStorage?.endpoint || 'localhost:9000';

    return {
      nexusUrl,
      jenkinsUrl,
      botUsername,
      botUrl,
      storageEndpoint,
    };
  }, [ecosystemData, telegramInfo, storageInfo]);

  const isTelegramConnected = Boolean(telegramInfo?.user?.isConnected || telegramInfo?.isConnected);

  // MA Developer specific counts
  const myPendingAppsCount = useMemo(() => {
    return miniAppsList.filter((a: any) => {
      const s = (a.status || '').toUpperCase();
      const vs = (a.versionStage || '').toUpperCase();
      return (
        ['IN_REVIEW', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED', 'TESTING', 'TEST_PASSED', 'BUILDING'].includes(s) ||
        ['IN_REVIEW', 'SUBMITTED', 'CHANGES_REQUESTED'].includes(vs)
      );
    }).length;
  }, [miniAppsList]);

  const myPublishedAppsCount = useMemo(() => {
    return miniAppsList.filter((a: any) => {
      const appStatus = (a.appStatus || '').toUpperCase();
      const status = (a.status || '').toUpperCase();
      const availability = (a.availabilityStatus || '').toUpperCase();
      return appStatus === 'LIVE' || status === 'LIVE' || status === 'ACTIVE' || availability === 'PRODUCTION';
    }).length;
  }, [miniAppsList]);

  // Analytics datasets
  const activityData = useMemo(() => {
    return generateActivityTrend(miniAppsList);
  }, [miniAppsList]);

  const donutTabs = useMemo(() => {
    return generateDonutTabs(miniAppsList, usersList, can('user:read'));
  }, [miniAppsList, usersList, can]);

  const orgStats = useMemo(() => {
    return generateOrgStats(organizationsList, miniAppsList);
  }, [organizationsList, miniAppsList]);

  const myOrganization = useMemo(() => {
    if (!user?.organizationId) return null;
    return organizationsList.find((o) => o.id === user.organizationId) || null;
  }, [user, organizationsList]);

  return {
    isManager,
    can,
    user,
    role,
    metrics,
    miniAppsList,
    usersList,
    organizationsList,
    storageInfo,
    telegramInfo,
    ecosystemData,
    isBackendDown,
    isLoading,
    urls,
    isTelegramConnected,
    myPendingAppsCount,
    myPublishedAppsCount,
    activityData,
    donutTabs,
    orgStats,
    myOrganization,
    fetchMetrics,
  };
}
