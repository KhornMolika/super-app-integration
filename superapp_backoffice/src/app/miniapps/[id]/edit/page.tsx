'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { forMiniApp, useLiveRefresh } from '@/lib/realtime';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { miniappsApi } from '@/api/miniapps.api';
import { unwrapItem } from '@/api';
import { Card, CardHeader } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/inputs';
import { LogoUploadInput } from '@/components/ui/LogoUploadInput';
import { validateUrlFormat } from '@/components/ui/ValidatedUrlInput';
import { toast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { getAllowedActions, getMiniAppPhase } from '@/components/miniapp-detail/miniappActions';
import { toAccessLevel } from '@/lib/miniappAccess';
import type { InfoField } from '@/lib/miniapp-field-registry';

type InfoForm = Record<InfoField, string>;

const EMPTY: InfoForm = {
  name: '',
  shortDescription: '',
  fullDescription: '',
  logo: '',
  supportEmail: '',
  teamTelegramChatId: '',
  termsUrl: '',
  termsDescription: '',
  privacyPolicyUrl: '',
  privacyPolicyDescription: '',
};

const TAGLINE_MAX = 80;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const METHOD_LABEL: Record<string, string> = {
  WEBVIEW: 'WebView',
  FLUTTER_PACKAGE: 'Flutter Package',
  NATIVE_SDK: 'Native SDK',
  DEEP_LINK: 'Deep Link',
};

function infoOf(app: any): InfoForm {
  return {
    name: app?.name || '',
    shortDescription: app?.shortDescription ?? app?.tagline ?? '',
    fullDescription: app?.fullDescription ?? app?.description ?? '',
    logo: app?.logo || '',
    supportEmail: app?.supportEmail || '',
    teamTelegramChatId: app?.teamTelegramChatId || app?.alertTelegramChatId || '',
    termsUrl: app?.termsUrl ?? app?.legal?.termsUrl ?? '',
    termsDescription: app?.termsDescription ?? app?.legal?.termsDescription ?? '',
    privacyPolicyUrl: app?.privacyPolicyUrl ?? app?.legal?.privacyPolicyUrl ?? '',
    privacyPolicyDescription: app?.privacyPolicyDescription ?? app?.legal?.privacyPolicyDescription ?? '',
  };
}

const SECTIONS = [
  { id: 'listing', label: 'Listing' },
  { id: 'support', label: 'Support & alerts' },
  { id: 'legal', label: 'Legal' },
  { id: 'identity', label: 'Identity (locked)' },
];

export default function EditMiniAppInfoPage() {
  const params = useParams();
  const router = useRouter();
  const confirm = useConfirm();
  const { user, role, can } = useAuth();
  const id = (typeof params?.id === 'string' ? params.id : Array.isArray(params?.id) ? params.id[0] : '') || '';

  const [app, setApp] = useState<any>(null);
  const [initial, setInitial] = useState<InfoForm>(EMPTY);
  const [form, setForm] = useState<InfoForm>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<InfoField, string>>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = unwrapItem<any>(await miniappsApi.getById(id));
      setApp(data);
      const values = infoOf(data);
      setInitial(values);
      setForm(values);
    } catch (err: any) {
      setLoadError(err?.message || 'The mini app could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  // Someone else saved this app: take their values for the fields not being
  // edited here, keep what is being typed
  const latest = useRef({ initial, form });
  useEffect(() => {
    latest.current = { initial, form };
  }, [initial, form]);
  const refresh = useCallback(async () => {
    try {
      const data = unwrapItem<any>(await miniappsApi.getById(id));
      if (!data) return;
      const values = infoOf(data);
      const { initial: was, form: now } = latest.current;
      const merged = { ...values };
      for (const k of Object.keys(values) as InfoField[]) {
        if (now[k].trim() !== was[k].trim()) merged[k] = now[k];
      }
      setApp(data);
      setInitial(values);
      setForm(merged);
    } catch {
      // Keep what is on screen; the next change tries again
    }
  }, [id]);
  useLiveRefresh(forMiniApp([id, app?.id], ['miniapp', 'legal']), refresh, {
    enabled: Boolean(id) && !saving,
  });

  const changed = useMemo(
    () => (Object.keys(form) as InfoField[]).filter((k) => form[k].trim() !== initial[k].trim()),
    [form, initial],
  );
  const dirty = changed.length > 0;

  // Leaving with unsaved changes asks first
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const actions = app
    ? getAllowedActions(app, { role, userId: user?.id, can, access: toAccessLevel(app.myAccess) })
    : null;
  const phase = app ? getMiniAppPhase(app) : null;
  const blocked = phase === 'archived' || phase === 'suspended';
  const canEdit = Boolean(actions?.edit) && !blocked;

  const set = (key: InfoField) => (value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const validate = (): boolean => {
    const next: Partial<Record<InfoField, string>> = {};
    if (!form.name.trim()) next.name = 'Enter a name.';
    if (form.shortDescription.length > TAGLINE_MAX) next.shortDescription = `Keep the tagline under ${TAGLINE_MAX} characters.`;
    if (form.supportEmail.trim() && !EMAIL.test(form.supportEmail.trim())) next.supportEmail = 'Enter a valid email address.';
    for (const [key, label] of [
      ['termsUrl', 'Terms of use URL'],
      ['privacyPolicyUrl', 'Privacy policy URL'],
    ] as const) {
      if (form[key].trim()) {
        const v = validateUrlFormat(form[key], label, true);
        if (!v.valid) next[key] = v.error || `Enter a valid ${label}.`;
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = async () => {
    if (!dirty || saving || !canEdit) return;
    if (!validate()) {
      toast.warning('Some fields need attention before saving.', 'Check the form');
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, string> = {};
      for (const key of changed) body[key] = form[key].trim();
      await miniappsApi.updateInfo(id, body);
      toast.success(
        `${changed.length} change${changed.length === 1 ? '' : 's'} saved. ${app?.status === 'ACTIVE' ? 'Live now.' : ''}`.trim(),
        'Info updated',
      );
      router.push(`/miniapps/${id}`);
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || 'The changes could not be saved.';
      toast.error(Array.isArray(msg) ? msg.join(' ') : msg, 'Not saved');
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    if (dirty) {
      const ok = await confirm({
        title: 'Discard changes?',
        message: `You have ${changed.length} unsaved change${changed.length === 1 ? '' : 's'}. They will be lost.`,
        confirmText: 'Discard',
        cancelText: 'Keep editing',
        confirmVariant: 'warning',
      });
      if (!ok) return;
    }
    router.push(`/miniapps/${id}`);
  };

  if (loading || loadError || !app) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3 text-sm text-slate-500 dark:text-slate-400">
        {loadError ? (
          <>
            <p>{loadError}</p>
            <button type="button" onClick={load} className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
              Try again
            </button>
          </>
        ) : (
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600" aria-label="Loading" />
        )}
      </div>
    );
  }

  const isLive = Boolean(actions?.isLive);
  const fieldError = (key: InfoField) =>
    errors[key] ? <p className="mt-1.5 text-sm text-rose-600 dark:text-rose-400">{errors[key]}</p> : null;
  const changedNote = (key: InfoField) =>
    changed.includes(key) && !errors[key] ? (
      <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">Changed</p>
    ) : null;
  const errorRing = 'border-rose-400 dark:border-rose-500 focus:ring-rose-500/20';

  return (
    <div className="w-full min-w-0 pb-28 animate-in fade-in duration-500">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 px-1">
        <Link href="/miniapps" className="hover:text-brand-600 dark:hover:text-brand-400">MiniApps</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/miniapps/${id}`} className="hover:text-brand-600 dark:hover:text-brand-400 truncate max-w-xs">{app.name}</Link>
        <span aria-hidden="true">/</span>
        <span className="text-slate-900 dark:text-white font-semibold">Edit info</span>
      </nav>

      <div className="mb-6 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Edit app info</h1>
          <span className="inline-flex items-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 px-2.5 py-0.5 text-xs font-semibold">
            {isLive ? 'Applies immediately · no review' : 'Saved directly · no scan'}
          </span>
        </div>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          This changes how the app is listed and who to contact.{' '}
          {isLive ? 'Saving updates the live app straight away.' : 'It does not restart the security scan.'} To change URLs,
          packages, capabilities or the audience, use{' '}
          <Link href={`/miniapps/${id}/environment`} className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
            {isLive ? 'Update environment' : 'Edit configuration'}
          </Link>
          .
        </p>
      </div>

      {!canEdit && (
        <div className="mb-6 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-5 py-4 text-sm text-amber-900 dark:text-amber-200">
          {phase === 'archived'
            ? 'This mini app is archived. A Super Admin must restore it before it can be edited.'
            : phase === 'suspended'
              ? 'This mini app is suspended. Resume it before editing it.'
              : 'You can view this mini app but not edit it.'}
        </div>
      )}

      <div className="flex flex-wrap gap-6 items-start">
        <nav aria-label="Sections" className="hidden lg:flex flex-col gap-1 w-52 shrink-0 sticky top-4">
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="px-3 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
            >
              {s.label}
            </a>
          ))}
        </nav>

        <fieldset disabled={!canEdit || saving} className="flex-[999_1_560px] min-w-0 flex flex-col gap-6 m-0 p-0 border-0">
          <Card id="listing" className="scroll-mt-4">
            <CardHeader title="Listing" />
            <div className="flex flex-col gap-5">
              <LogoUploadInput
                value={form.logo}
                onChange={set('logo')}
                label="Icon"
                helperText="Square PNG, JPG, SVG or WebP, 512 × 512 px, up to 2 MB."
                disabled={!canEdit}
              />
              {changedNote('logo')}
              <div>
                <Label htmlFor="info-name">Name</Label>
                <Input
                  id="info-name"
                  value={form.name}
                  onChange={(e) => set('name')(e.target.value)}
                  className={errors.name ? errorRing : ''}
                />
                {fieldError('name') || (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    Renaming doesn’t change the App ID (<code className="font-mono">{app.appId}</code>) or the app’s links.
                  </p>
                )}
                {changedNote('name')}
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <Label htmlFor="info-tagline">Tagline</Label>
                  <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {form.shortDescription.length} / {TAGLINE_MAX}
                  </span>
                </div>
                <Input
                  id="info-tagline"
                  value={form.shortDescription}
                  onChange={(e) => set('shortDescription')(e.target.value)}
                  className={errors.shortDescription ? errorRing : ''}
                />
                {fieldError('shortDescription')}
                {changedNote('shortDescription')}
              </div>
              <div>
                <Label htmlFor="info-description">Description</Label>
                <Textarea
                  id="info-description"
                  rows={4}
                  value={form.fullDescription}
                  onChange={(e) => set('fullDescription')(e.target.value)}
                />
                {changedNote('fullDescription')}
              </div>
            </div>
          </Card>

          <Card id="support" className="scroll-mt-4">
            <CardHeader title="Support & alerts" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <Label htmlFor="info-support-email">Support email</Label>
                <Input
                  id="info-support-email"
                  type="email"
                  value={form.supportEmail}
                  onChange={(e) => set('supportEmail')(e.target.value)}
                  className={errors.supportEmail ? errorRing : ''}
                />
                {fieldError('supportEmail')}
                {changedNote('supportEmail')}
              </div>
              <div>
                <Label htmlFor="info-telegram">Team Telegram chat ID</Label>
                <Input
                  id="info-telegram"
                  value={form.teamTelegramChatId}
                  onChange={(e) => set('teamTelegramChatId')(e.target.value)}
                  className="font-mono"
                  placeholder="-1001234567890"
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Build, scan and review alerts for this app also go to this group.
                </p>
                {changedNote('teamTelegramChatId')}
              </div>
            </div>
          </Card>

          <Card id="legal" className="scroll-mt-4">
            <CardHeader title="Legal" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <Label htmlFor="info-terms-url">Terms of use URL</Label>
                <Input
                  id="info-terms-url"
                  type="url"
                  value={form.termsUrl}
                  onChange={(e) => set('termsUrl')(e.target.value)}
                  className={errors.termsUrl ? errorRing : ''}
                  placeholder="https://"
                />
                {fieldError('termsUrl')}
                {changedNote('termsUrl')}
              </div>
              <div>
                <Label htmlFor="info-privacy-url">Privacy policy URL</Label>
                <Input
                  id="info-privacy-url"
                  type="url"
                  value={form.privacyPolicyUrl}
                  onChange={(e) => set('privacyPolicyUrl')(e.target.value)}
                  className={errors.privacyPolicyUrl ? errorRing : ''}
                  placeholder="https://"
                />
                {fieldError('privacyPolicyUrl')}
                {changedNote('privacyPolicyUrl')}
              </div>
              <div>
                <Label htmlFor="info-terms-summary">Terms summary</Label>
                <Textarea
                  id="info-terms-summary"
                  rows={3}
                  value={form.termsDescription}
                  onChange={(e) => set('termsDescription')(e.target.value)}
                />
                {changedNote('termsDescription')}
              </div>
              <div>
                <Label htmlFor="info-privacy-summary">Privacy summary</Label>
                <Textarea
                  id="info-privacy-summary"
                  rows={3}
                  value={form.privacyPolicyDescription}
                  onChange={(e) => set('privacyPolicyDescription')(e.target.value)}
                />
                {changedNote('privacyPolicyDescription')}
              </div>
            </div>
          </Card>

          <section
            id="identity"
            className="scroll-mt-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-6"
          >
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-4 h-4 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="4" y="11" width="16" height="10" rx="2" strokeWidth="2" />
                <path strokeLinecap="round" strokeWidth="2" d="M8 11V7a4 4 0 018 0v4" />
              </svg>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Identity (locked)</h2>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">App ID</dt>
                <dd className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 break-all">{app.appId}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">URL slug</dt>
                <dd className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 break-all">{app.slug || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Organization</dt>
                <dd className="mt-1 text-slate-900 dark:text-slate-100">
                  {typeof app.organization === 'string' ? app.organization : app.organization?.name || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Integration method</dt>
                <dd className="mt-1 text-slate-900 dark:text-slate-100">{METHOD_LABEL[app.integrationMethod] || app.integrationMethod}</dd>
              </div>
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              App ID and slug are generated from the name at registration. Phones, stored builds and links point to them, so
              they stay the same when the app is renamed. To move the app to another organization, use Transfer ownership. To
              change the integration method, register a new mini app.
            </p>
          </section>
        </fieldset>
      </div>

      <div className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl">
        <div className="mx-auto max-w-6xl px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600 dark:text-slate-300" aria-live="polite">
            {dirty ? (
              <>
                <strong className="text-slate-900 dark:text-white tabular-nums">
                  {changed.length} change{changed.length === 1 ? '' : 's'}
                </strong>{' '}
                · {isLive ? 'goes live when you save' : 'saved directly'}
              </>
            ) : (
              'No changes yet'
            )}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={cancel}
              className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={!dirty || saving || !canEdit}
              className="h-10 px-5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-xs disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              {saving ? 'Saving…' : isLive ? 'Save changes · live now' : 'Save changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
