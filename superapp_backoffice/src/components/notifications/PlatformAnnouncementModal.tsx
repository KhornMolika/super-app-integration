'use client';

import React, { useEffect, useState } from 'react';
import { Building2, Loader2, Megaphone, Send, Shield, Users, X } from 'lucide-react';
import {
  announcementsApi,
  organizationsApi,
  rolesApi,
  unwrapData,
  type Organization,
  type Role,
} from '@/api';
import { toast } from '@/components/ui/Toast';

type TargetType = 'ALL_STAFF' | 'ROLE' | 'ORGANIZATION';

interface PlatformAnnouncementModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPublished: () => void | Promise<void>;
}

export default function PlatformAnnouncementModal({
  isOpen,
  onClose,
  onPublished,
}: PlatformAnnouncementModalProps) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [targetType, setTargetType] = useState<TargetType>('ALL_STAFF');
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoadingOptions(true);
    Promise.all([
      rolesApi.getAll({ page: 1, limit: 100, isActive: true }),
      organizationsApi.getAll({ page: 1, limit: 100, status: 'ACTIVE' }),
    ])
      .then(([rolesRes, orgsRes]) => {
        if (cancelled) return;
        setRoles(unwrapData<Role>(rolesRes));
        setOrganizations(unwrapData<Organization>(orgsRes));
      })
      .catch(() => {
        if (!cancelled) {
          toast.error('Could not load roles or organizations.', 'Announcement');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingOptions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setTitle('');
    setMessage('');
    setLink('');
    setTargetType('ALL_STAFF');
    setSelectedRoles([]);
    setOrganizationId('');
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleRole = (name: string) => {
    setSelectedRoles((prev) =>
      prev.includes(name) ? prev.filter((r) => r !== name) : [...prev, name],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      toast.error('Title and message are required.', 'Announcement');
      return;
    }
    if (targetType === 'ROLE' && selectedRoles.length === 0) {
      toast.error('Select at least one role.', 'Announcement');
      return;
    }
    if (targetType === 'ORGANIZATION' && !organizationId) {
      toast.error('Select an organization.', 'Announcement');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await announcementsApi.publish({
        title: title.trim(),
        message: message.trim(),
        link: link.trim() || undefined,
        targetType,
        roles: targetType === 'ROLE' ? selectedRoles : undefined,
        organizationId:
          targetType === 'ORGANIZATION' ? organizationId : undefined,
      });
      toast.success(
        `Announcement sent to ${result?.recipients ?? 0} recipient${result?.recipients === 1 ? '' : 's'}.`,
        'Announcement published',
      );
      await onPublished();
      onClose();
    } catch (err: any) {
      const raw = err?.response?.data?.message || err?.message;
      toast.error(
        Array.isArray(raw) ? raw.join(', ') : String(raw || 'Could not publish announcement.'),
        'Announcement failed',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Publish platform announcement"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-950/50 dark:text-brand-400">
              <Megaphone className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Publish platform announcement
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Send in-app news to staff, a role, or an organization.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close announcement dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Title
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              placeholder="e.g. Platform maintenance window"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Message
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="Write the announcement staff should see in their notifications..."
              className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Optional link
            </label>
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              maxLength={500}
              placeholder="https://... or /releases"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Audience
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'ALL_STAFF' as TargetType, label: 'All staff', icon: Users },
                { id: 'ROLE' as TargetType, label: 'Role', icon: Shield },
                {
                  id: 'ORGANIZATION' as TargetType,
                  label: 'Organization',
                  icon: Building2,
                },
              ].map((option) => {
                const Icon = option.icon;
                const active = targetType === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTargetType(option.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {targetType === 'ROLE' && (
            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Roles
              </span>
              {isLoadingOptions ? (
                <p className="text-xs text-slate-500">Loading roles...</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {roles.map((role) => {
                    const active = selectedRoles.includes(role.name);
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => toggleRole(role.name)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {role.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {targetType === 'ORGANIZATION' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Organization
              </label>
              <select
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                disabled={isLoadingOptions}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">
                  {isLoadingOptions ? 'Loading organizations...' : 'Select an organization'}
                </option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} {org.code ? `(${org.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isSubmitting ? 'Publishing...' : 'Publish announcement'}
          </button>
        </div>
      </form>
    </div>
  );
}
