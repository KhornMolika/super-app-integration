'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { forMiniApp, useLiveRefresh } from '@/lib/realtime';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { miniappsApi } from '@/api/miniapps.api';
import { unwrapItem } from '@/api';
import { Card, CardHeader } from '@/components/ui/card';
import { EditChip, EditNotice, EditPageShell, EditSummaryRail } from '@/components/miniapp-edit/EditPageShell';
import { editPolicy, infoSaveLabel } from '@/lib/miniapp-edit-policy';
import { Input, Label, Textarea } from '@/components/ui/inputs';
import { LogoUploadInput } from '@/components/ui/LogoUploadInput';
import { validateUrlFormat } from '@/components/ui/ValidatedUrlInput';
import { toast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { getAllowedActions } from '@/components/miniapp-detail/miniappActions';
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

const FIELD_LABEL: Record<InfoField, string> = {
  name: 'Name',
  shortDescription: 'Tagline',
  fullDescription: 'Description',
  logo: 'Icon',
  supportEmail: 'Support email',
  teamTelegramChatId: 'Team Telegram chat',
  termsUrl: 'Terms of use URL',
  termsDescription: 'Terms summary',
  privacyPolicyUrl: 'Privacy policy URL',
  privacyPolicyDescription: 'Privacy summary',
};

/** The info being edited: a version already in review wins over the live values. */
function infoOf(app: any): InfoForm {
  const rev = app?.pendingRevision || {};
  const pick = (...values: any[]) => {
    for (const v of values) if (v !== undefined && v !== null) return String(v);
    return '';
  };
  return {
    name: pick(rev.name, app?.name),
    shortDescription: pick(rev.shortDescription, rev.tagline, app?.shortDescription, app?.tagline),
    fullDescription: pick(rev.fullDescription, rev.description, app?.fullDescription, app?.description),
    logo: pick(rev.logo, app?.logo),
    supportEmail: pick(rev.supportEmail, app?.supportEmail),
    teamTelegramChatId: pick(rev.teamTelegramChatId, rev.alertTelegramChatId, app?.teamTelegramChatId, app?.alertTelegramChatId),
    termsUrl: pick(rev.termsUrl, app?.termsUrl, app?.legal?.termsUrl),
    termsDescription: pick(rev.termsDescription, app?.termsDescription, app?.legal?.termsDescription),
    privacyPolicyUrl: pick(rev.privacyPolicyUrl, app?.privacyPolicyUrl, app?.legal?.privacyPolicyUrl),
    privacyPolicyDescription: pick(rev.privacyPolicyDescription, app?.privacyPolicyDescription, app?.legal?.privacyPolicyDescription),
  };
}

/** Shown in the change summary: long text and image data are shortened. */
function preview(value: string): string {
  const v = value.trim();
  if (!v) return '(empty)';
  if (v.startsWith('data:')) return 'new image';
  return v.length > 80 ? `${v.slice(0, 77)}…` : v;
}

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
  const policy = editPolicy(app);
  const canEdit = Boolean(actions?.edit) && policy.info !== 'blocked';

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
      const saved: any = unwrapItem<any>(await miniappsApi.updateInfo(id, body));
      const count = `${changed.length} change${changed.length === 1 ? '' : 's'}`;
      if (policy.info === 'new-version') {
        const version = saved?.pendingRevision?.version;
        toast.success(
          `${count} sent for review${version ? ` as version ${version}` : ''}. The live listing changes when a Super Admin publishes it.`,
          'New version submitted',
        );
      } else {
        toast.success(`${count} saved.`, 'Info updated');
      }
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

  const fieldError = (key: InfoField) =>
    errors[key] ? <p className="mt-1.5 text-sm text-rose-600 dark:text-rose-400">{errors[key]}</p> : null;
  const changedNote = (key: InfoField) =>
    changed.includes(key) && !errors[key] ? (
      <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">Changed</p>
    ) : null;
  const errorRing = 'border-rose-400 dark:border-rose-500 focus:ring-rose-500/20';
  const configLabel = policy.info === 'new-version' ? 'Update environment' : 'Edit configuration';

  return (
    <EditPageShell
      appId={id}
      appName={app.name}
      title="Edit info"
      chips={
        <>
          <EditChip>{METHOD_LABEL[app.integrationMethod] || app.integrationMethod}</EditChip>
          <EditChip tone={policy.info === 'direct' ? 'good' : policy.info === 'blocked' ? 'muted' : 'warn'}>
            {policy.infoBadge}
          </EditChip>
        </>
      }
      description={
        <p>
          How the app is listed and who to contact. To change URLs, packages, capabilities or the audience, use{' '}
          <Link href={`/miniapps/${id}/environment`} className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
            {configLabel}
          </Link>
          .
        </p>
      }
      steps={policy.infoSteps}
      notices={
        !canEdit ? <EditNotice>{policy.infoBlockedReason || 'You can view this mini app but not edit it.'}</EditNotice> : null
      }
      rail={
        <EditSummaryRail
          meta={
            policy.liveVersion ? (
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">live {policy.liveVersion}</span>
            ) : undefined
          }
          changes={changed.map((k) => ({ label: FIELD_LABEL[k], from: preview(initial[k]), to: preview(form[k]) }))}
          note={policy.infoNote}
          primary={canEdit ? { label: infoSaveLabel(policy), onClick: save, disabled: !dirty } : undefined}
          onCancel={cancel}
          busy={saving}
        />
      }
    >
      <fieldset disabled={!canEdit || saving} className="min-w-0 flex flex-col gap-6 m-0 p-0 border-0">
          <Card>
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

          <Card>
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

          <Card>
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
            className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-6"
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
    </EditPageShell>
  );
}
