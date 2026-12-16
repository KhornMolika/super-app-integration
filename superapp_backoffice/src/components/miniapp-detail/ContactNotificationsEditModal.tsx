'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Loader2, Mail, MessageCircle, X } from 'lucide-react';
import { miniappsApi } from '@/api';
import { Button, Input } from '@/components/ui/inputs';
import { toast } from '@/components/ui/Toast';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEGRAM_CHAT_RE = /^(-?\d+|@[A-Za-z0-9_]{5,})$/;

export interface ContactNotificationsEditModalProps {
  open: boolean;
  onClose: () => void;
  miniAppId: string;
  supportEmail: string;
  teamTelegramChatId: string;
  onSaved?: (updated: any) => Promise<void> | void;
}

export function ContactNotificationsEditModal({
  open,
  onClose,
  miniAppId,
  supportEmail,
  teamTelegramChatId,
  onSaved,
}: ContactNotificationsEditModalProps) {
  const [mounted, setMounted] = useState(false);
  const [email, setEmail] = useState(supportEmail);
  const [chatId, setChatId] = useState(teamTelegramChatId);
  const [emailError, setEmailError] = useState('');
  const [chatError, setChatError] = useState('');
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setEmail(supportEmail);
    setChatId(teamTelegramChatId);
    setEmailError('');
    setChatError('');
    setApiError('');
    setSaving(false);
    const timer = window.setTimeout(() => emailInputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open, supportEmail, teamTelegramChatId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, saving, onClose]);

  if (!open || !mounted) return null;

  const initialEmail = supportEmail.trim();
  const initialChatId = teamTelegramChatId.trim();
  const nextEmail = email.trim();
  const nextChatId = chatId.trim();
  const emailChanged = nextEmail !== initialEmail;
  const chatChanged = nextChatId !== initialChatId;
  const dirty = emailChanged || chatChanged;

  const validate = () => {
    let valid = true;
    setEmailError('');
    setChatError('');
    setApiError('');

    if (nextEmail && !EMAIL_RE.test(nextEmail)) {
      setEmailError('Enter a valid email address, e.g. support@organization.com.');
      valid = false;
    }
    if (nextChatId && !TELEGRAM_CHAT_RE.test(nextChatId)) {
      setChatError('Use a numeric chat ID (e.g. -1001234567890) or @channelusername.');
      valid = false;
    }
    return valid;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !dirty || !validate()) return;

    const payload: Record<string, string> = {};
    if (emailChanged) payload.supportEmail = nextEmail;
    if (chatChanged) payload.teamTelegramChatId = nextChatId;

    setSaving(true);
    try {
      const updated = await miniappsApi.updateInfo(miniAppId, payload);
      await onSaved?.(updated);

      if (payload.supportEmail !== undefined && updated?.pendingRevision) {
        toast.success(
          payload.teamTelegramChatId !== undefined
            ? 'Telegram alerts now use the new chat ID. The support email was saved to a draft revision for review.'
            : 'Support email saved to a draft revision. Submit the revision for review to publish it.',
          'Saved to draft revision',
        );
      } else {
        toast.success('Contact and notification details updated.', 'Saved');
      }
      onClose();
    } catch (err: any) {
      const message = err?.message || 'Could not save contact details. Please try again.';
      setApiError(message);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-notifications-edit-title"
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        className="fixed inset-0"
        onClick={saving ? undefined : onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-in zoom-in-95 duration-150 dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 w-full bg-brand-600 dark:bg-brand-500" />

        <div className="flex items-start justify-between gap-4 px-6 pt-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-500/20 bg-brand-500/10 text-brand-600 dark:text-brand-300">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="contact-notifications-edit-title"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-white"
              >
                Edit contact &amp; notifications
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Update the support address and Telegram channel for this MiniApp.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close edit contact dialog"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 pb-6 pt-5">
          {apiError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs leading-relaxed text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{apiError}</span>
            </div>
          ) : null}

          <div>
            <label
              htmlFor="contact-support-email"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Support email
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <Input
                ref={emailInputRef}
                id="contact-support-email"
                name="supportEmail"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailError) setEmailError('');
                }}
                placeholder="support@organization.com"
                disabled={saving}
                aria-invalid={Boolean(emailError)}
                className={`pl-9 ${emailError ? 'border-rose-500 dark:border-rose-500' : ''}`}
              />
            </div>
            {emailError ? (
              <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{emailError}</p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Shown to users who need help with this MiniApp. Leave empty to remove it.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="contact-team-telegram-chat"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Team Telegram chat ID
            </label>
            <div className="relative">
              <MessageCircle
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <Input
                id="contact-team-telegram-chat"
                name="teamTelegramChatId"
                value={chatId}
                onChange={(event) => {
                  setChatId(event.target.value);
                  if (chatError) setChatError('');
                }}
                placeholder="-1001234567890 or @my_team_channel"
                disabled={saving}
                aria-invalid={Boolean(chatError)}
                className={`pl-9 font-mono ${chatError ? 'border-rose-500 dark:border-rose-500' : ''}`}
              />
            </div>
            {chatError ? (
              <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{chatError}</p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Group or channel that receives scan, build and release alerts for this MiniApp.
              </p>
            )}
          </div>

          <p className="rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-400">
            For a live MiniApp, support email changes are added to a draft revision for review.
            Telegram alert routing updates immediately.
          </p>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={saving}
              className="h-9 px-3.5 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={saving || !dirty}
              className="h-9 gap-1.5 px-3.5 text-xs"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              {saving ? 'Saving...' : 'Save changes'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

export default ContactNotificationsEditModal;
