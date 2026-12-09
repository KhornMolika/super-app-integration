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
    <div className="space-y-6">
      {/* 1. Hero Profile Card */}
      <Card className="p-6 sm:p-8 rounded-3xl">

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Avatar and Primary Identity Info */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 sm:gap-6 min-w-0">
            {/* Vibrant Avatar with Online Dot */}
            <div className="relative shrink-0">
              <UserAvatar
                name={userDisplayName}
                email={user?.email}
                avatarUrl={user?.avatarUrl}
                size="xl"
                className="w-20 h-20 sm:w-22 sm:h-22"
                textClassName="text-2xl sm:text-3xl font-extrabold"
                gradient="bg-gradient-to-tr from-brand-600 via-indigo-600 to-violet-500 text-white"
                ring="ring-4 ring-white/10 dark:ring-slate-800"
                shadow="shadow-lg"
              />
              <span
                className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 ring-4 ring-white dark:ring-slate-900 flex items-center justify-center shadow-xs"
                title="Account Active & Verified"
              >
                <CheckIcon className="w-3 h-3 text-white stroke-[3]" />
              </span>
            </div>

            {/* Names & Metadata */}
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                  {userDisplayName}
                </h3>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${roleBadgeStyle}`}>
                  <ShieldCheckIcon className="w-3.5 h-3.5" />
                  <span>{roleBadgeLabel}</span>
                </span>
              </div>

              {/* Subtitle: Email & Position */}
              <div className="flex flex-wrap items-center gap-y-1 gap-x-3 text-xs text-slate-500 dark:text-slate-400">
                {userEmail && (
                  <div className="flex items-center gap-1.5">
                    <MailIcon className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-mono text-slate-700 dark:text-slate-300">{userEmail}</span>
                  </div>
                )}
                {userPosition && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">{userPosition}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Top Actions */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0 pt-2 lg:pt-0">
            <Button
              type="button"
              onClick={handleOpenEdit}
              className="bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs h-9 px-4 rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-2"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleOpenPasswordModal}
              className="text-xs h-9 px-3.5 rounded-xl border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/80 font-semibold flex items-center gap-2 cursor-pointer"
            >
              <LockIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Change Password</span>
            </Button>

            {userEmail && (
              <Button
                type="button"
                variant="outline"
                onClick={handleOpenEmailModal}
                disabled={sendingTestEmail}
                className="text-xs h-9 px-3.5 rounded-xl border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/80 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <MailIcon className={`w-3.5 h-3.5 text-brand-500 ${sendingTestEmail ? 'animate-spin' : ''}`} />
                <span>{sendingTestEmail ? 'Sending...' : 'Send Test Email'}</span>
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* 2. Account & Profile Details */}
      <Card className="p-6 sm:p-7 rounded-3xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center">
                    <ShieldCheckIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Account &amp; Profile Details
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Organization, staff metadata, and access permissions
                    </p>
                  </div>
                </div>
              </div>

              {/* Specification Rows */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs mt-2">
                {userId && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">User ID</span>
                    <button
                      type="button"
                      onClick={handleCopyId}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-mono text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer border border-slate-200/60 dark:border-slate-700/60"
                      title="Click to copy full User ID"
                    >
                      <span>{userId}</span>
                      <CopyIcon className="w-3 h-3 text-slate-400 shrink-0" />
                      {copiedId && <span className="text-emerald-500 font-bold ml-0.5">Copied!</span>}
                    </button>
                  </div>
                )}

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Organization</span>
                  <div className="flex items-center gap-2 text-right">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{orgName}</span>
                    {orgCode && (
                      <span className="px-1.5 py-0.5 rounded font-mono text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/70">
                        {orgCode}
                      </span>
                    )}
                  </div>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Position / Title</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                    {userPosition || '—'}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Staff ID</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 text-right">
                    {userStaffId || '—'}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Phone Number</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 text-right">
                    {userPhone || '—'}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Account Type</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                    {accountTypeLabel}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Account Status</span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border ${
                      isAccountActive
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isAccountActive ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                    <span>{isAccountActive ? 'Active' : 'Inactive'}</span>
                  </span>
                </div>

                <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Access Scope</span>
                  <span className="text-slate-700 dark:text-slate-300 font-medium sm:text-right leading-relaxed">
                    {accessScopeLabel}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Telegram Alerts</span>
                  <div className="flex items-center gap-3">
                    {isConnected ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span className="font-mono">
                          {telegramStatus?.user?.telegramUsername ? `@${telegramStatus.user.telegramUsername}` : 'Connected'}
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">Not connected</span>
                    )}
                    <Link
                      href="/settings/telegram"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                    >
                      <span>Configure</span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                {memberSince && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Member Since</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 text-right">{memberSince}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-400">
              <span>Account updates synchronized in real time.</span>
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
