'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { useAuth } from '@/lib/auth';
import { Card } from '@/components/ui/card';
import { Button, Input, Label } from '@/components/ui/inputs';
import { usersApi } from '@/api/users.api';
import { authApi } from '@/api/auth.api';
import { toast } from '@/components/ui/Toast';
import { AvatarUpload } from '@/components/users/AvatarUpload';
import { UserAvatar } from '@/components/users/UserAvatar';
import {
  ShieldCheckIcon,
  CopyIcon,
  CheckIcon,
  ArrowRightIcon,
  UserIcon,
  MailIcon,
  LockIcon,
  EyeIcon,
  EyeOffIcon,
} from 'lucide-react';
import { copyText } from '@/lib/clipboard';

interface UserProfileCardProps {
  user: {
    id?: string;
    name?: string;
    email?: string;
    avatarUrl?: string;
    position?: string | null;
    staffId?: string | null;
    phoneNumber?: string | null;
    accountType?: 'STAFF' | 'CONSUMER' | 'STAFF_AND_CONSUMER';
    status?: string;
    isActive?: boolean;
    createdAt?: string;
    organization?: { name?: string; code?: string } | null;
  } | null;
  role: string;
  telegramStatus: any;
  onSendTestEmail: (targetEmail?: string) => Promise<void>;
  sendingTestEmail: boolean;
  onProfileUpdated?: () => void;
}

export function UserProfileCard({
  user,
  role,
  telegramStatus,
  onSendTestEmail,
  sendingTestEmail,
  onProfileUpdated,
}: UserProfileCardProps) {
  const { refreshSession, updateUserAvatar } = useAuth();
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [testEmailAddress, setTestEmailAddress] = useState(user?.email || '');
  const [saving, setSaving] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [formData, setFormData] = useState({
    name: user?.name || '',
    position: user?.position || '',
    staffId: user?.staffId || '',
    phoneNumber: user?.phoneNumber || '',
    avatarUrl: user?.avatarUrl || '',
  });
  const [stagedAvatarFile, setStagedAvatarFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [isPendingAvatarRemoval, setIsPendingAvatarRemoval] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (stagedPreviewUrl) {
        URL.revokeObjectURL(stagedPreviewUrl);
      }
    };
  }, [stagedPreviewUrl]);

  useEffect(() => {
    if (!isEditModalOpen && !isPasswordModalOpen && !isEmailModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isEditModalOpen && !saving) setIsEditModalOpen(false);
      if (isPasswordModalOpen && !savingPassword) setIsPasswordModalOpen(false);
      if (isEmailModalOpen && !sendingTestEmail) setIsEmailModalOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditModalOpen, isPasswordModalOpen, isEmailModalOpen, saving, savingPassword, sendingTestEmail]);

  const handleAvatarUpload = async (file: File) => {
    const res = await usersApi.uploadMyAvatar(file);
    if (res?.avatarUrl) {
      updateUserAvatar(res.avatarUrl);
    }
    if (refreshSession) await refreshSession();
    if (onProfileUpdated) onProfileUpdated();
  };

  const handleAvatarDelete = async () => {
    await usersApi.deleteMyAvatar();
    updateUserAvatar(null);
    if (refreshSession) await refreshSession();
    if (onProfileUpdated) onProfileUpdated();
  };

  const userDisplayName = user?.name || 'Authorized User';
  const userEmail = user?.email || '';
  const userId = user?.id || '';
  const orgName = user?.organization?.name || 'Financial Services Authority (FSA)';
  const orgCode = user?.organization?.code || '';
  const userPosition = user?.position?.trim() || '';
  const userStaffId = user?.staffId?.trim() || '';
  const userPhone = user?.phoneNumber?.trim() || '';
  const accountTypeLabel =
    user?.accountType === 'STAFF_AND_CONSUMER'
      ? 'Staff & Consumer'
      : user?.accountType === 'CONSUMER'
      ? 'Consumer'
      : 'Staff';
  const isAccountActive =
    user?.status ? user.status.toUpperCase() === 'ACTIVE' : user?.isActive !== false;
  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '';

  const roleBadgeStyle =
    role === 'SUPER_ADMIN'
      ? 'bg-purple-500/10 text-purple-400 border-purple-500/25 ring-1 ring-purple-500/20'
      : role === 'ORG_ADMIN'
      ? 'bg-brand-500/10 text-brand-400 border-brand-500/25 ring-1 ring-brand-500/20'
      : 'bg-sky-500/10 text-sky-400 border-sky-500/25 ring-1 ring-sky-500/20';

  const roleBadgeLabel = role
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');

  const accessScopeLabel =
    role === 'SUPER_ADMIN'
      ? 'Runs the platform across every organization'
      : role === 'ORG_ADMIN'
      ? 'Manages the users and mini apps of their organization'
      : 'MiniApp Development, Sandbox Testing & Submissions';

  const isConnected = Boolean(telegramStatus?.user?.isConnected);

  const handleCopyId = () => {
    if (!userId) return;
    copyText(userId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
    toast.info('User ID copied to clipboard!', 'Copied');
  };

  const handleOpenEdit = () => {
    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedAvatarFile(null);
    setStagedPreviewUrl(null);
    setIsPendingAvatarRemoval(false);
    setFormData({
      name: user?.name || '',
      position: user?.position || '',
      staffId: user?.staffId || '',
      phoneNumber: user?.phoneNumber || '',
      avatarUrl: user?.avatarUrl || '',
    });
    setIsEditModalOpen(true);
  };

  const handleStageAvatarSelect = (file: File) => {
    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedAvatarFile(file);
    setStagedPreviewUrl(URL.createObjectURL(file));
    setIsPendingAvatarRemoval(false);
  };

  const handleStageAvatarRemove = () => {
    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedAvatarFile(null);
    setStagedPreviewUrl(null);
    setIsPendingAvatarRemoval(true);
  };

  const handleOpenPasswordModal = () => {
    setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setShowPasswords({ current: false, next: false, confirm: false });
    setPasswordError(null);
    setIsPasswordModalOpen(true);
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { currentPassword, newPassword, confirmPassword } = passwordForm;
    if (!currentPassword) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setPasswordError(null);
    setSavingPassword(true);
    try {
      await authApi.changePassword({
        oldPassword: currentPassword,
        newPassword,
      });
      toast.success('Your password has been updated.', 'Password Updated');
      setIsPasswordModalOpen(false);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err: any) {
      const msg = err?.message || 'Failed to update password.';
      setPasswordError(msg);
      toast.error(msg, 'Password Update Failed');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleOpenEmailModal = () => {
    setTestEmailAddress(user?.email || '');
    setIsEmailModalOpen(true);
  };

  const handleSendTestEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmailAddress.trim()) return;
    await onSendTestEmail(testEmailAddress.trim());
    setIsEmailModalOpen(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.warning('Name is required');
      return;
    }

    setSaving(true);
    try {
      if (stagedAvatarFile) {
        await handleAvatarUpload(stagedAvatarFile);
      } else if (isPendingAvatarRemoval) {
        await handleAvatarDelete();
      }
      const payload = {
        name: formData.name.trim(),
        position: formData.position.trim(),
        staffId: formData.staffId.trim(),
        phoneNumber: formData.phoneNumber.trim(),
      };
      if (user?.id) {
        await usersApi.update(user.id, payload);
      } else {
        await usersApi.updateProfile(payload);
      }
      toast.success('Your profile information has been updated successfully!');
      setIsEditModalOpen(false);
      if (onProfileUpdated) onProfileUpdated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top 2-Column Section: Identity + Alerts & Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left (8/12): Identity & Account Actions */}
        <Card className="lg:col-span-8 p-6 rounded-2xl flex flex-col justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 min-w-0">
            <button
              type="button"
              onClick={handleOpenEdit}
              title="Change profile photo"
              className="relative shrink-0 group cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              <UserAvatar
                name={userDisplayName}
                email={user?.email}
                avatarUrl={user?.avatarUrl}
                size="xl"
                className="w-20 h-20"
                textClassName="text-2xl font-bold"
                gradient="bg-gradient-to-tr from-brand-600 via-indigo-600 to-violet-500 text-white"
                ring="ring-2 ring-slate-100 dark:ring-slate-800"
                shadow="shadow-sm"
              />
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                  isAccountActive ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
                title={isAccountActive ? 'Active' : 'Inactive'}
              />
            </button>

            <div className="space-y-2 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
                  {userDisplayName}
                </h3>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${roleBadgeStyle}`}>
                  <ShieldCheckIcon className="w-3.5 h-3.5" />
                  <span>{roleBadgeLabel}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${
                    isAccountActive
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isAccountActive ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  <span>{isAccountActive ? 'Active' : 'Inactive'}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-y-1 gap-x-2.5 text-xs text-slate-500 dark:text-slate-400">
                {userEmail && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-slate-700 dark:text-slate-300">
                    <MailIcon className="w-3.5 h-3.5 text-slate-400" />
                    {userEmail}
                  </span>
                )}
                {userPosition && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">{userPosition}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              onClick={handleOpenEdit}
              className="bg-brand-600 hover:bg-brand-700 text-white font-semibold text-xs h-9 px-4 rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-2"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleOpenPasswordModal}
              className="text-xs h-9 px-3.5 rounded-xl border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center gap-2 cursor-pointer"
            >
              <LockIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Change Password</span>
            </Button>
          </div>
        </Card>

        {/* Right (4/12): Alerts & Channels */}
        <Card className="lg:col-span-4 p-6 rounded-2xl flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Alerts &amp; Channels
              </h4>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {isConnected ? '3 active' : '2 active'}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              <div className="py-2 flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">In-App</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Active
                </span>
              </div>

              <div className="py-2 flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Email</span>
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {userEmail ? 'Verified' : 'Not set'}
                  </span>
                  {userEmail && (
                    <button
                      type="button"
                      onClick={handleOpenEmailModal}
                      disabled={sendingTestEmail}
                      className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      {sendingTestEmail ? 'Sending...' : 'Test'}
                    </button>
                  )}
                </div>
              </div>

              <div className="py-2 flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Telegram</span>
                <div className="flex items-center gap-2.5">
                  {isConnected ? (
                    <span className="inline-flex items-center gap-1.5 font-mono text-emerald-600 dark:text-emerald-400 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {telegramStatus?.user?.telegramUsername ? `@${telegramStatus.user.telegramUsername}` : 'Connected'}
                    </span>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">Not connected</span>
                  )}
                  <Link
                    href="/settings/telegram"
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <span>Configure</span>
                    <ArrowRightIcon className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Account Details (2–4 Column Grid) */}
      <Card className="p-6 rounded-2xl">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3.5 border-b border-slate-100 dark:border-slate-800">
          Account Details
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-5 gap-x-8 pt-4 text-xs">
          <div className="space-y-1 sm:col-span-2 lg:col-span-1">
            <span className="text-slate-500 dark:text-slate-400 block">Organization</span>
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 font-semibold text-slate-900 dark:text-slate-100 leading-snug">
              <span className="break-words">{orgName}</span>
              {orgCode && (
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  ({orgCode})
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Position</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 block truncate">
              {userPosition || '—'}
            </span>
          </div>

          <div className="space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Staff ID</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 block">
              {userStaffId || '—'}
            </span>
          </div>

          <div className="space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Phone</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 block">
              {userPhone || '—'}
            </span>
          </div>

          <div className="space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Account type</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 block">
              {accountTypeLabel}
            </span>
          </div>

          <div className="space-y-1 sm:col-span-2 lg:col-span-1">
            <span className="text-slate-500 dark:text-slate-400 block">Access scope</span>
            <span className="font-medium text-slate-800 dark:text-slate-200 block leading-snug">
              {accessScopeLabel}
            </span>
          </div>

          <div className="space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Member since</span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100 block">
              {memberSince || '—'}
            </span>
          </div>

          {userId && (
            <div className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400 block">User ID</span>
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-700 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 transition-colors cursor-pointer max-w-full"
                title="Click to copy full User ID"
              >
                <span className="truncate">{userId}</span>
                <CopyIcon className="w-3 h-3 text-slate-400 shrink-0" />
                {copiedId && <span className="text-emerald-500 font-semibold">Copied</span>}
              </button>
            </div>
          )}
        </div>
      </Card>

      {/* Edit Profile Modal */}
      {isEditModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => !saving && setIsEditModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-profile-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700/80 dark:ring-1 dark:ring-white/10 p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 id="edit-profile-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">Edit User Profile</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Update your photo and public display name</p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                disabled={saving}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <Label className="mb-2 block">Profile Picture</Label>
                <AvatarUpload
                  currentAvatarUrl={user?.avatarUrl}
                  name={userDisplayName}
                  stagedFile={stagedAvatarFile}
                  previewUrl={stagedPreviewUrl}
                  isPendingRemoval={isPendingAvatarRemoval}
                  onFileSelect={handleStageAvatarSelect}
                  onRemove={handleStageAvatarRemove}
                  disabled={saving}
                  size="md"
                />
              </div>

              <div>
                <Label htmlFor="edit-name" className="mb-1.5 block">Full Name / Display Name</Label>
                <Input
                  id="edit-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Molika Khorn"
                  required
                />
              </div>

              <div>
                <Label htmlFor="edit-position" className="mb-1.5 block">Position / Title</Label>
                <Input
                  id="edit-position"
                  type="text"
                  value={formData.position}
                  onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                  placeholder="e.g. Software Engineer"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="edit-phone" className="mb-1.5 block">Phone Number</Label>
                  <Input
                    id="edit-phone"
                    type="tel"
                    value={formData.phoneNumber}
                    onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                    placeholder="e.g. +855 12 345 678"
                  />
                </div>
                <div>
                  <Label htmlFor="edit-staff-id" className="mb-1.5 block">Staff ID</Label>
                  <Input
                    id="edit-staff-id"
                    type="text"
                    value={formData.staffId}
                    onChange={(e) => setFormData({ ...formData, staffId: e.target.value })}
                    placeholder="e.g. FSA-0042"
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="bg-brand-600 hover:bg-brand-700 text-white font-semibold"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Change Password Modal */}
      {isPasswordModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => !savingPassword && setIsPasswordModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-password-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700/80 dark:ring-1 dark:ring-white/10 p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400 border border-brand-200 dark:border-brand-800">
                  <LockIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="change-password-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">Change Password</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Use at least 8 characters</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPasswordModalOpen(false)}
                disabled={savingPassword}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleChangePasswordSubmit} className="space-y-4">
              {passwordError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {passwordError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="current-password">Current Password</Label>
                  <Link
                    href="/forgot-password"
                    onClick={() => setIsPasswordModalOpen(false)}
                    className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="current-password"
                    type={showPasswords.current ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                    placeholder="Enter current password"
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((s) => ({ ...s, current: !s.current }))}
                    aria-label={showPasswords.current ? 'Hide current password' : 'Show current password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPasswords.current ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <Label htmlFor="new-password" className="mb-1.5 block">New Password</Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showPasswords.next ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                    placeholder="At least 8 characters"
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((s) => ({ ...s, next: !s.next }))}
                    aria-label={showPasswords.next ? 'Hide new password' : 'Show new password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPasswords.next ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <Label htmlFor="confirm-password" className="mb-1.5 block">Confirm New Password</Label>
                <div className="relative">
                  <Input
                    id="confirm-password"
                    type={showPasswords.confirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                    placeholder="Re-enter new password"
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((s) => ({ ...s, confirm: !s.confirm }))}
                    aria-label={showPasswords.confirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPasswords.confirm ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsPasswordModalOpen(false)}
                  disabled={savingPassword}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingPassword}
                  className="bg-brand-600 hover:bg-brand-700 text-white font-semibold"
                >
                  {savingPassword ? 'Updating...' : 'Update Password'}
                </Button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Send Test Email Modal */}
      {isEmailModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => !sendingTestEmail && setIsEmailModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="test-email-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700/80 dark:ring-1 dark:ring-white/10 p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400 border border-brand-200 dark:border-brand-800">
                  <MailIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="test-email-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">Send Test Email</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Dispatch a live HTML test notification</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEmailModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSendTestEmailSubmit} className="space-y-4">
              <div>
                <Label htmlFor="test-recipient-email">Recipient Email Address</Label>
                <Input
                  id="test-recipient-email"
                  type="email"
                  value={testEmailAddress}
                  onChange={(e) => setTestEmailAddress(e.target.value)}
                  placeholder="e.g. user@fsa.gov.kh"
                  required
                  className="font-mono text-xs mt-1.5"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEmailModalOpen(false)}
                  disabled={sendingTestEmail}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={sendingTestEmail}
                  className="bg-brand-600 hover:bg-brand-700 text-white font-semibold cursor-pointer"
                >
                  {sendingTestEmail ? 'Sending...' : 'Send Test Email'}
                </Button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
