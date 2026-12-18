import { apiClient, unwrapData } from './client';

export interface NotificationItem {
  id: string;
  miniAppId?: string;
  miniApp?: {
    id: string;
    name: string;
    appId: string;
    category?: string;
    status?: string;
    integrationMethod?: string;
  };
  title: string;
  message: string;
  type?: string;
  audience?:
    | 'USER'
    | 'APP_ADMINS'
    | 'ORG_ADMINS'
    | 'PLATFORM_ADMINS'
    | 'ALL_STAFF'
    | 'ROLE'
    | 'ORGANIZATION'
    | string;
  entityType?: string;
  entityId?: string;
  organizationId?: string;
  isRead: boolean;
  createdAt: string;
  metadata?: any;
  data?: any;
}

export interface PublishAnnouncementPayload {
  title: string;
  message: string;
  link?: string;
  targetType: 'ALL_STAFF' | 'ROLE' | 'ORGANIZATION';
  roles?: string[];
  organizationId?: string;
}

export const announcementsApi = {
  publish: (data: PublishAnnouncementPayload) =>
    apiClient<{
      success: boolean;
      id: string;
      recipients: number;
      targetType: string;
    }>('/api/announcements', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export const notificationsApi = {
  getAll: (params?: { page?: number; limit?: number; search?: string; isRead?: boolean; type?: string }) => {
    const query = new URLSearchParams();
    query.set('limit', String(params?.limit ?? 100));
    if (params?.page) query.set('page', String(params.page));
    if (params?.search) query.set('search', params.search);
    if (params?.isRead !== undefined) query.set('isRead', String(params.isRead));
    if (params?.type) query.set('type', params.type);
    return apiClient<any>(`/api/notifications?${query.toString()}`).then((res) =>
      unwrapData<NotificationItem>(res)
    );
  },

  getById: (id: string) => {
    if (!id || id === 'undefined' || id === 'null') {
      return Promise.reject(new Error('Invalid notification ID'));
    }
    return apiClient<NotificationItem>(`/api/notifications/${id}`);
  },

  markAsRead: (id: string) => {
    if (!id || id === 'undefined' || id === 'null') {
      return Promise.resolve({ success: false });
    }
    return apiClient<{ success: boolean }>(`/api/notifications/${id}/mark-read`, {
      method: 'POST',
    });
  },

  markAllAsRead: () =>
    apiClient<{ success: boolean }>('/api/notifications/mark-all-read', {
      method: 'POST',
    }),

  markBulkAsRead: (ids: string[]) => {
    if (!ids.length) {
      return Promise.resolve({ success: true, updatedCount: 0 });
    }
    return apiClient<{ success: boolean; updatedCount: number }>(
      '/api/notifications/bulk-read',
      {
        method: 'POST',
        body: JSON.stringify({ ids }),
      },
    );
  },

  delete: (id: string) => {
    if (!id || id === 'undefined' || id === 'null') {
      return Promise.resolve({ success: false });
    }
    return apiClient<{ success: boolean }>(`/api/notifications/${id}`, {
      method: 'DELETE',
    });
  },

  deleteBulk: (ids: string[]) => {
    if (!ids.length) {
      return Promise.resolve({ success: true, deletedCount: 0 });
    }
    return apiClient<{ success: boolean; deletedCount: number }>(
      '/api/notifications/bulk',
      {
        method: 'DELETE',
        body: JSON.stringify({ ids }),
      },
    );
  },
};
