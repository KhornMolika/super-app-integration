import { apiClient, PaginatedResponse } from './client';

export interface UserRole {
  id: string;
  name: string;
}

export interface UserOrganization {
  id: string;
  name: string;
  code?: string;
  parentAuthority?: string;
  status?: string;
  logo?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  accountType?: 'STAFF' | 'CONSUMER' | 'STAFF_AND_CONSUMER';
  avatarUrl?: string | null;
  externalId?: string | null;
  position?: string | null;
  staffId?: string | null;
  phoneNumber?: string | null;
  telegramChatId?: string | null;
  telegramUsername?: string | null;
  telegramConnectedAt?: string | null;
  isActive?: boolean;
  status?: string;
  roleId?: string;
  role?: UserRole;
  roles?: UserRole[];
  organizationId?: string | null;
  organization?: UserOrganization | null;
  permissions?: string[];
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
}

export const usersApi = {
  getProfile: () =>
    apiClient<any>('/api/users/me').then((res) =>
      res?.data && res?.email === undefined ? res.data : res,
    ),

  updateProfile: (data: {
    name?: string;
    position?: string;
    staffId?: string;
    phoneNumber?: string;
    avatarUrl?: string;
    telegramChatId?: string;
    telegramUsername?: string;
    teamTelegramChatId?: string;
  }) =>
    apiClient<any>('/api/users/me', {
      method: 'PUT',
      body: data,
    }).then((res) => (res?.data && res?.email === undefined ? res.data : res)),

  getAll: (params?: Record<string, any>) =>
    apiClient<PaginatedResponse<User> | User[]>('/api/users', { params }),

  /** Create-user form: is this email, or this staff ID in that organization, already used? */
  availability: (params: { email?: string; staffId?: string; organizationId?: string }) =>
    apiClient<{ emailTaken: boolean; staffIdTaken: boolean }>('/api/users/availability', { params }),

  getStats: () =>
    apiClient<{ total: number; active: number; pending: number; unverified?: number; inactive: number }>('/api/users/stats'),

  getById: (id: string) =>
    apiClient<User>(`/api/users/${id}`),

  create: (data: {
    name: string;
    email: string;
    roleNames?: string[];
    roleIds?: string[];
    organizationId: string;
    password?: string;
    staffId?: string;
    position?: string;
    phoneNumber?: string;
    telegramChatId?: string;
    telegramUsername?: string;
    isActive?: boolean;
  }) =>
    apiClient<User>('/api/users', {
      method: 'POST',
      body: data,
    }),

  update: (
    id: string,
    data: {
      name?: string;
      email?: string;
      roleNames?: string[];
      roleIds?: string[];
      organizationId?: string;
      password?: string;
      telegramChatId?: string;
      telegramUsername?: string;
      isActive?: boolean;
    },
  ) =>
    apiClient<User>(`/api/users/${id}`, {
      method: 'PUT',
      body: data,
    }),

  delete: (id: string) =>
    apiClient<{ success: boolean; message: string }>(`/api/users/${id}`, {
      method: 'DELETE',
    }),

  approve: (id: string, roleName = 'MA_DEVELOPER') =>
    apiClient<User>(`/api/users/${id}/approve`, {
      method: 'POST',
      body: { roleName },
    }),

  verifyEmail: (id: string) =>
    apiClient<User>(`/api/users/${id}/verify-email`, {
      method: 'POST',
    }),

  uploadMyAvatar: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient<User>('/api/users/me/avatar', {
      method: 'POST',
      body: formData,
    });
  },

  deleteMyAvatar: () =>
    apiClient<User>('/api/users/me/avatar', {
      method: 'DELETE',
    }),

  uploadAvatar: (id: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient<User>(`/api/users/${id}/avatar`, {
      method: 'POST',
      body: formData,
    });
  },

  deleteAvatar: (id: string) =>
    apiClient<User>(`/api/users/${id}/avatar`, {
      method: 'DELETE',
    }),
};
