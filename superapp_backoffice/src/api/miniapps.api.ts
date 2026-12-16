import { apiClient, PaginatedResponse, unwrapItem } from './client';
import type { HomeWidget } from '@/types/miniapp.types';
import type { ServerAllowedActions } from '@/components/miniapp-detail/miniappActions';

export interface MiniApp {
  id: string;
  slug?: string;
  appId: string;
  name: string;
  tagline?: string;
  description?: string;
  shortDescription?: string;
  fullDescription?: string;
  iconUrl?: string;
  logo?: string;
  status: string;
  lifecycleStatus?: string;
  availabilityStatus?: string;
  /** mini_apps.status: DRAFT, LIVE, SUSPENDED or ARCHIVED. */
  appStatus?: string;
  /** Stage of the version being worked on; null when nothing is in progress. */
  versionStage?: string | null;
  /** Server-computed actions for this caller (list rows and detail). */
  allowedActions?: ServerAllowedActions;
  /** The caller's access on this app (GET /mini-apps/:id only): VIEW | EDIT | MAINTAIN | OWN | ADMIN. */
  myAccess?: string;
  ownerId?: string;
  ownerName?: string;
  ownerEmail?: string;
  owner?: { id?: string; name?: string; email?: string; avatarUrl?: string };
  version?: string;
  currentReleaseVersion?: string;
  activeTestVersion?: string;
  targetAudience?: 'PUBLIC' | 'ALL_FSA_STAFF' | 'ORGANIZATION_ONLY' | string;
  integrationMethod?: any;
  integrationConfig?: any;
  homeWidget?: HomeWidget | null;
  capabilities?: any[];
  permissions?: any[];
  permissionRequests?: any[];
  alertTelegramChatId?: string;
  teamTelegramChatId?: string;
  supportEmail?: string;
  supportUrl?: string;
  legal?: any;
  validationErrors?: any;
  validationStatus?: string;
  validationStages?: any;
  validationReport?: any;
  issues?: any[];
  pendingRevision?: any;
  isFastTrack?: boolean;
  updatedAt?: string;
  createdAt?: string;
  [key: string]: any;
}

export interface MiniAppDeleteResult {
  success?: boolean;
  appId?: string;
  nexus?: { removed: string[]; failed: string[]; kept: string[] };
}

export const miniappsApi = {
  getAll: (
    filterOrStatus?:
      | string
      | {
          status?: string;
          mine?: boolean;
          page?: number;
          limit?: number;
          search?: string;
          integrationMethod?: string;
          sortBy?: string;
          sortOrder?: 'ASC' | 'DESC';
        },
  ) => {
    let params: Record<string, any> = {};
    if (typeof filterOrStatus === 'string') {
      params.status = filterOrStatus;
    } else if (filterOrStatus && typeof filterOrStatus === 'object') {
      params = { ...filterOrStatus };
    }
    return apiClient<PaginatedResponse<MiniApp> | MiniApp[]>('/api/mini-apps', { params });
  },

  getMyMiniApps: (status?: string) =>
    apiClient<MiniApp[]>('/api/mini-apps', { params: { status, mine: true } }),

  getById: async (id: string): Promise<MiniApp> => {
    const res = await apiClient<any>(`/api/mini-apps/${id}`);
    const app = unwrapItem<MiniApp>(res);
    if (!app?.id) return app;
    try {
      // The single source of truth for what the caller may do with this app.
      const allowed = await apiClient<any>(`/api/mini-apps/${app.id}/allowed-actions`);
      return { ...app, allowedActions: unwrapItem<any>(allowed) };
    } catch {
      return app;
    }
  },

  /** What the caller may do with this app (actions, phase, edit scopes, rollback targets). */
  getAllowedActions: (id: string) =>
    apiClient<any>(`/api/mini-apps/${id}/allowed-actions`).then((res) => unwrapItem<any>(res)),

  createDraft: async (data: any): Promise<MiniApp> => {
    const res = await apiClient<any>('/api/mini-apps/draft', { method: 'POST', body: data });
    return unwrapItem<MiniApp>(res);
  },

  create: async (data: any): Promise<MiniApp> => {
    const res = await apiClient<any>('/api/mini-apps', { method: 'POST', body: data });
    return unwrapItem<MiniApp>(res);
  },

  update: async (id: string, data: any): Promise<MiniApp> => {
    const res = await apiClient<any>(`/api/mini-apps/${id}`, { method: 'PATCH', body: data });
    return unwrapItem<MiniApp>(res);
  },

  /** Listing info only (Edit info page): live on save, no review. Other fields are refused. */
  updateInfo: async (id: string, data: Record<string, unknown>): Promise<MiniApp> => {
    const res = await apiClient<any>(`/api/mini-apps/${id}/info`, { method: 'PATCH', body: data });
    return unwrapItem<MiniApp>(res);
  },

  /** `confirm` (the App ID) is required to permanently delete an archived app. */
  delete: (id: string, confirm?: string) =>
    apiClient<MiniAppDeleteResult>(`/api/mini-apps/${id}`, {
      method: 'DELETE',
      params: confirm ? { confirm } : undefined,
    }),

  checkExists: (params: { appId?: string; name?: string; excludeId?: string; slug?: string }) =>
    apiClient<{ appIdExists: boolean; nameExists: boolean; slugExists?: boolean }>('/api/mini-apps/check-exists', { params }),

  checkUrl: (url: string) =>
    apiClient<{ reachable: boolean; error?: string }>('/api/mini-apps/check-url', { params: { url } }),

  generateToken: (params?: { appId?: string; domain?: string }) =>
    apiClient<{ token: string }>(
      '/api/mini-apps/generate-token',
      params ? { params } : undefined,
    ),

  verifyDomain: (data: {
    id?: string;
    productionUrl: string;
    appId?: string;
    verificationToken?: string;
    clientVerified?: boolean;
    allowedDomains?: string[];
    permissions?: any[];
  }) => {
    if (data.id) {
      return apiClient<{ verified: boolean; error?: string; message?: string; allowedDomains?: string[]; permissions?: any[] }>(
        `/api/mini-apps/${data.id}/verify-domain`,
        {
          method: 'POST',
          body: data,
        },
      ).then(unwrapItem);
    }
    return apiClient<{ verified: boolean; error?: string; message?: string; allowedDomains?: string[]; permissions?: any[] }>(
      '/api/mini-apps/verify-domain',
      {
        method: 'POST',
        body: data,
      },
    ).then(unwrapItem);
  },

  triggerAction: (
    id: string,
    action: string,
    reason?: string | Record<string, unknown>,
    extra?: Record<string, unknown>
  ) => {
    const payload =
      typeof reason === 'object' && reason !== null
        ? { ...reason, ...(extra || {}) }
        : { reason, ...(extra || {}) };
    // UI action names that differ from the backend route
    const routes: Record<string, string> = {
      'discard-revision': 'revision/delete',
      'delete-revision': 'revision/delete',
      'revert-to-draft': 'revert-to-draft',
      'request-rollback': 'rollback-request',
      'cancel-rollback-request': 'rollback-request/cancel',
      'decide-rollback': 'decide-rollback',
    };
    const route = routes[action] || action;
    return apiClient<{ success: boolean; message?: string }>(`/api/mini-apps/${id}/${route}`, {
      method: 'POST',
      body: payload,
    });
  },

  getActivities: (id: string) =>
    apiClient<any[]>(`/api/mini-apps/${id}/activities`),

  getVersions: (
    id: string,
    params?: {
      page?: number;
      limit?: number;
      sortOrder?: 'ASC' | 'DESC';
      status?: string;
      type?: string;
      search?: string;
    },
  ) =>
    apiClient<any>(`/api/mini-apps/${id}/versions`, { params }).then((res) =>
      res?.data ? res.data : res,
    ),

  /** Read-only detail snapshot for one version. */
  getVersionDetail: (id: string, version: string) =>
    apiClient<any>(
      `/api/mini-apps/${id}/versions/${encodeURIComponent(version)}`,
    ).then((res) => (res?.data ? res.data : res)),

  /** Versions, newest first, each with the capabilities it asks for and their review. */
  getVersionCapabilities: (id: string) =>
    apiClient<any>(`/api/mini-apps/${id}/version-capabilities`).then((res) =>
      Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [],
    ),

  /** Security scan runs, newest first (paged envelope: { data, meta }). */
  getScans: (id: string, params?: { page?: number; limit?: number; version?: string; scope?: string }) =>
    apiClient<any>(`/api/mini-apps/${id}/scans`, { params }),

  /** Test and release build runs, newest first (paged envelope: { data, meta }). */
  getBuilds: (id: string, params?: { page?: number; limit?: number; version?: string }) =>
    apiClient<any>(`/api/mini-apps/${id}/builds`, { params }),

  /** Authoritative security report, SBOM, and build status for a specific version. */
  getVersionReport: (id: string, version: string) =>
    apiClient<any>(`/api/mini-apps/${id}/versions/${encodeURIComponent(version)}/report`),

  rollback: (
    id: string,
    target: string,
    reason?: string,
    options?: { rollbackOnly?: boolean },
  ) =>
    apiClient<{
      success?: boolean;
      message?: string;
      rollbackApplied?: boolean;
      rescanStarted?: boolean;
      resumePending?: boolean;
    }>(`/api/mini-apps/${id}/rollback`, {
      method: 'POST',
      body: {
        targetVersion: target,
        targetVersionId: target,
        reason,
        ...(options?.rollbackOnly ? { rollbackOnly: true } : {}),
      },
    }),

  requestRollback: (id: string, targetVersionId: string, reason: string) =>
    apiClient<any>(`/api/mini-apps/${id}/rollback-request`, {
      method: 'POST',
      body: { targetVersionId, reason },
    }),

  cancelRollbackRequest: (id: string, note?: string) =>
    apiClient<any>(`/api/mini-apps/${id}/rollback-request/cancel`, {
      method: 'POST',
      body: { note },
    }),

  decideRollback: (id: string, decision: 'approve' | 'decline', note?: string) =>
    apiClient<any>(`/api/mini-apps/${id}/decide-rollback`, {
      method: 'POST',
      body: { decision, note },
    }),

  rescan: (id: string, securityChecks?: string[], failedOnly?: boolean) =>
    apiClient<any>(`/api/mini-apps/${id}/rescan`, {
      method: 'POST',
      body: {
        ...(securityChecks && securityChecks.length > 0 ? { securityChecks } : {}),
        ...(failedOnly ? { failedOnly: true } : {}),
      },
    }),

  /** Publishes (or confirms) the scanned Flutter package in Nexus pub-hosted. */
  publishPackage: (id: string) =>
    apiClient<any>(`/api/mini-apps/${id}/publish-package`, { method: 'POST' }).then((res) =>
      unwrapItem<{
        packageName: string;
        version: string;
        publishedNow: boolean;
        nexusPublishedAt?: string;
        nexusPublishCheckedAt?: string;
      }>(res),
    ),

  cancelValidation: (id: string) =>
    apiClient<any>(`/api/mini-apps/${id}/cancel-validation`, { method: 'POST' }),

  // Both return the backend's { success, data } envelope: unwrapped here, or every
  // field (pubspec, packageStoragePath, ...) reads as undefined while success is true.
  inspectArtifact: (formData: FormData) =>
    apiClient<{
      success: boolean;
      pubspec?: {
        name?: string;
        version?: string;
        description?: string;
        dependencies?: Record<string, any>;
        environment?: Record<string, any>;
      };
      sha256?: string;
      filename?: string;
      size?: number;
      originalSize?: number;
      isSanitized?: boolean;
      strippedFilesCount?: number;
      detectedPermissions?: Array<{ type: string; purpose: string; source?: string; termsUrl?: string }>;
      message?: string;
    }>('/api/mini-apps/inspect-artifact', {
      method: 'POST',
      body: formData,
    }).then(unwrapItem),

  uploadArtifact: (formData: FormData) =>
    apiClient<{
      success?: boolean;
      packageUrl: string;
      packageStoragePath?: string;
      minioUrl?: string;
      minioKey?: string;
      packageName?: string;
      pubspec?: any;
      sha256?: string;
      filename?: string;
      size?: number;
      originalSize?: number;
      isSanitized?: boolean;
      strippedFilesCount?: number;
      detectedPermissions?: Array<{ type: string; purpose: string; source?: string; termsUrl?: string }>;
      message?: string;
    }>('/api/mini-apps/upload-artifact', {
      method: 'POST',
      body: formData,
    }).then(unwrapItem),

  getAllIssues: () =>
    apiClient<any[]>('/api/mini-apps/issues/all'),

  detectPermissions: (data: {
    productionUrl?: string;
    gitUrl?: string;
    gitBranch?: string;
    gitPath?: string;
    androidStoragePath?: string;
    iosStoragePath?: string;
    name?: string;
    appId?: string;
  }) =>
    apiClient<{
      detected: Array<{ type: string; purpose: string; source: string }>;
      warnings?: string[];
    }>('/api/mini-apps/detect-permissions', {
      method: 'POST',
      body: data,
    }).then(unwrapItem),

  generateInviteToken: (id: string, expiresIn: string) =>
    apiClient<{ token: string; expiresAt?: string }>(`/api/mini-apps/${id}/invite-token`, {
      method: 'POST',
      body: { expiresIn },
    }),

  getInviteToken: (id: string, expiresIn: string) =>
    apiClient<{ token: string; expiresAt?: string }>(`/api/mini-apps/${id}/invite-token`, {
      method: 'POST',
      body: { expiresIn },
    }),

  getCollaborators: (id: string) =>
    apiClient<any[]>(`/api/mini-apps/${id}/collaborators`),

  addCollaborator: (id: string, userId: string, role?: string) =>
    apiClient<any>(`/api/mini-apps/${id}/collaborators`, {
      method: 'POST',
      body: { userId, role: role || 'DEVELOPER' },
    }),

  removeCollaborator: (id: string, userId: string) =>
    apiClient<{ success: boolean }>(`/api/mini-apps/${id}/collaborators/${userId}`, {
      method: 'DELETE',
    }),

  /**
   * Hands the app to another active developer or admin of its organization.
   * The previous owner stays on as MAINTAINER unless keepPreviousOwner is false.
   */
  transferOwnership: (id: string, newOwnerId: string, keepPreviousOwner = true) =>
    apiClient<MiniApp>(`/api/mini-apps/${id}/transfer-ownership`, {
      method: 'POST',
      body: { newOwnerId, keepPreviousOwner },
    }),

  /**
   * Generates a fresh, dynamic preview token from the backend for sandbox testing.
   */
  getPreviewToken: (id: string) =>
    apiClient<{ token: string; expires_in: number; app_id: string; jti: string }>(
      `/api/mini-apps/${encodeURIComponent(id)}/preview-token`,
      { method: 'POST' },
    ).then(unwrapItem),
};

