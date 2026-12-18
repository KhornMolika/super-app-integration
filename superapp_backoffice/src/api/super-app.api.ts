import { apiClient } from './client';

export interface EcosystemStatus {
  superAppVersion: string;
  superAppTestVersion?: string;
  /** The Live official release; null until the first release build succeeds. */
  officialReleaseVersion?: string | null;
  /** Earlier official releases, newest first (not test builds). */
  previousReleases?: Array<{ version: string; releasedAt?: string | null }>;
  integratedServices?: {
    nexusRegistry?: { url: string; status: string };
    jenkinsCiCd?: { url: string; status: string };
    telegramBot?: { username: string; status: string };
    minioStorage?: { endpoint: string; status: string };
  };
  [key: string]: any;
}

export const superAppApi = {
  /** Super Admin: a new test build (APK + web preview) with the apps a test build includes now. */
  rebuildTestBuild: () =>
    apiClient<{ success: boolean; message: string; version: string }>(
      '/api/super-app-builds/test',
      { method: 'POST' },
    ),

  /** Super Admin: rebuild only the web preview (Backoffice preview and /preview/). */
  rebuildWebPreview: () =>
    apiClient<{ success: boolean; message: string }>('/api/super-app-builds/web', {
      method: 'POST',
    }),

  /** The web Super App build the backend is serving now. */
  getWebBuildInfo: () =>
    apiClient<{ available: boolean; build?: number; version?: string; commit?: string; builtAt?: string }>(
      '/api/superapp-web/-/info',
    ),

  getEcosystemStatus: () =>
    apiClient<any>('/api/super-app/ecosystem-status').then((res) =>
      res?.data && res?.superAppVersion === undefined ? res.data : res,
    ),

  getNextVersion: () =>
    apiClient<any>('/api/super-app/next-version').then((res) =>
      res?.data && res?.nextVersion === undefined ? res.data : res,
    ),

  verifyReleaseAssembly: (payload: any) =>
    apiClient<any>('/api/release-assembly/verify', {
      method: 'POST',
      body: payload,
    }).then((res) => (res?.data !== undefined ? res.data : res)),

  getStorageLicenseStatus: () =>
    apiClient<any>('/api/storage/license-status').then((res) =>
      res?.data !== undefined ? res.data : res,
    ),

  updateStorageLicense: (licenseKey: string) =>
    apiClient<any>('/api/storage/update-license', {
      method: 'POST',
      body: { licenseKey },
    }).then((res) => (res?.data !== undefined ? res.data : res)),

  /** SuperApp version + MiniApp inventory for the Store releases page. */
  getReleaseInventory: (params?: {
    scope?: 'official' | 'all';
    superAppVersion?: string;
    appStatus?: string;
    method?: string;
    q?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.scope) query.set('scope', params.scope);
    if (params?.superAppVersion) query.set('superAppVersion', params.superAppVersion);
    if (params?.appStatus) query.set('appStatus', params.appStatus);
    if (params?.method) query.set('method', params.method);
    if (params?.q) query.set('q', params.q);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return apiClient<any>(`/api/super-app/releases/inventory${suffix}`).then(
      (res) => (res?.data !== undefined ? res.data : res),
    );
  },

  /** Super Admin: delete a test build or unused archived official release (Nexus artifacts + record). */
  deleteReleaseBuild: (version: string) =>
    apiClient<any>(`/api/super-app/releases/${encodeURIComponent(version)}`, {
      method: 'DELETE',
    }).then((res) => (res?.data !== undefined ? res.data : res)),

  /** Store publishing submissions, next build numbers and current Live official release. */
  getStoreReleases: () =>
    apiClient<any>('/api/release-assembly/store-releases').then((res) =>
      res?.data !== undefined ? res.data : res,
    ),

  /** Promote the current Live official release to Google Play or App Store / TestFlight. */
  triggerStorePublish: (payload: {
    platform: 'ANDROID' | 'IOS';
    storeVersionName?: string;
    sourceReleaseVersion?: string;
    track?: string;
  }) =>
    apiClient<any>('/api/release-assembly/store-publish', {
      method: 'POST',
      body: payload,
    }).then((res) => (res?.data !== undefined ? res.data : res)),
};

