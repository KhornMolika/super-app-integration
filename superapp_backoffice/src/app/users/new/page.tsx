'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Building2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { usersApi, organizationsApi, rolesApi, unwrapData, Organization } from '@/api';
import { useAuth } from '@/lib/auth';
import { isPlatformOwnerOrgCode, PLATFORM_OWNER_ORG_CODE } from '@/lib/config';
import { formatPhoneNumber, isValidPhoneNumber } from '@/lib/phone';
import { OrganizationSelect } from '@/components/organizations/OrganizationSelect';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import { toast } from '@/components/ui/Toast';

/**
 * Create user form.
 *
 * Role & organization scope:
 * - SUPER_ADMIN: any organization; any role (SUPER_ADMIN only in FTC); can also create mobile-only consumers.
 * - PLATFORM_ADMIN: any organization; any role except SUPER_ADMIN.
 * - ORG_ADMIN: own organization only; Mini App Developer (MA_DEVELOPER) only.
 */

type RoleKey =
  | 'MA_DEVELOPER'
  | 'ORG_ADMIN'
  | 'PLATFORM_ADMIN'
  | 'SUPER_ADMIN'
  | 'STAFF';

const ROLE_INFO: Record<RoleKey, { label: string; text: string }> = {
  MA_DEVELOPER: {
    label: 'Mini App Developer',
    text: 'Builds, tests in sandbox, and submits mini apps for their organization.',
  },
  ORG_ADMIN: {
    label: 'Organization Admin',
    text: 'Manages team developers, banners, and mini apps for their organization.',
  },
  PLATFORM_ADMIN: {
    label: 'Platform Admin',
    text: 'Oversees partner onboarding, capability catalog, and platform operations.',
  },
  SUPER_ADMIN: {
    label: 'Super Admin',
    text: `Full platform governance and system-wide controls (${PLATFORM_OWNER_ORG_CODE} only).`,
  },
  STAFF: {
    label: 'Mobile Staff',
    text: 'Uses internal mini apps on the mobile Super App. No Backoffice access.',
  },
};

const ROLE_ORDER: RoleKey[] = [
  'MA_DEVELOPER',
  'ORG_ADMIN',
  'PLATFORM_ADMIN',
  'SUPER_ADMIN',
  'STAFF',
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NEW_USER_DRAFT_KEY = 'fsa_new_user_draft';

interface FormState {
  name: string;
  email: string;
  setPassword: boolean;
  password: string;
  organizationId: string;
  role: RoleKey | '';
  staffId: string;
  position: string;
  phoneNumber: string;
}

type Errors = Partial<Record<keyof FormState, string>>;

function Field({
  label,
  htmlFor,
  required,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} className="text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}

const inputClass = (error?: string) =>
  `w-full h-[42px] rounded-xl border px-3.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
    error
      ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/20'
      : 'border-slate-200 dark:border-slate-800 focus:border-brand-500 focus:ring-brand-500/20'
  }`;

const dropdownButtonClass = (error?: string) =>
  `w-full h-[42px] rounded-xl px-3.5 bg-white dark:bg-slate-950 hover:bg-white dark:hover:bg-slate-950 ${
    error ? 'border-rose-400 dark:border-rose-500/60' : 'border-slate-200 dark:border-slate-800'
  }`;

export default function NewUserPage() {
  const router = useRouter();
  const { user: me, hasRole, can } = useAuth();
  const isSuper = hasRole('SUPER_ADMIN');
  const isPlatformAdmin = isSuper || hasRole('PLATFORM_ADMIN');
  const myOrgId = me?.organizationId || '';

  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [roleNames, setRoleNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<keyof FormState, boolean>>>({});
  const [taken, setTaken] = useState<{ email?: string; staffId?: string }>({});
  const [showPassword, setShowPassword] = useState(false);
  const [accountType, setAccountType] = useState<'STAFF' | 'CONSUMER'>('STAFF');
  const isConsumer = isSuper && accountType === 'CONSUMER';

  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  const [form, setForm] = useState<FormState>({
    name: '',
    email: '',
    setPassword: true,
    password: '',
    organizationId: '',
    role: 'MA_DEVELOPER',
    staffId: '',
    position: '',
    phoneNumber: '',
  });

  // Restore draft from localStorage on initial mount, clamped to current permissions,
  // and honor ?organizationId= query param when coming from an organization page
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const paramOrgId = new URLSearchParams(window.location.search).get('organizationId') || '';
    try {
      const raw = localStorage.getItem(NEW_USER_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.data === 'object') {
          setForm((prev) => ({
            ...prev,
            name: parsed.data.name || prev.name,
            email: parsed.data.email || prev.email,
            organizationId: isPlatformAdmin
              ? paramOrgId || parsed.data.organizationId || prev.organizationId
              : myOrgId,
            role: isPlatformAdmin ? parsed.data.role || prev.role : 'MA_DEVELOPER',
            staffId: parsed.data.staffId || prev.staffId,
            position: parsed.data.position || prev.position,
            phoneNumber: parsed.data.phoneNumber || prev.phoneNumber,
          }));
          if (!paramOrgId && isSuper && parsed.accountType === 'CONSUMER') {
            setAccountType('CONSUMER');
          }
          if (parsed.savedAt) setDraftSavedAt(parsed.savedAt);
          setHasRestoredDraft(true);
          return;
        }
      }
    } catch {
      // Ignore malformed draft
    }
    if (paramOrgId && isPlatformAdmin) {
      setForm((prev) => ({ ...prev, organizationId: paramOrgId }));
    }
  }, [isPlatformAdmin, isSuper, myOrgId]);

  // Auto-save form draft to localStorage (debounced 600ms)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!form.name && !form.email && !form.staffId && !form.phoneNumber) return;
    const timer = setTimeout(() => {
      try {
        const toSave = {
          data: {
            name: form.name,
            email: form.email,
            organizationId: form.organizationId,
            role: form.role,
            staffId: form.staffId,
            position: form.position,
            phoneNumber: form.phoneNumber,
          },
          accountType,
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(NEW_USER_DRAFT_KEY, JSON.stringify(toSave));
        setDraftSavedAt(toSave.savedAt);
      } catch {
        // Ignore storage errors
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [form.name, form.email, form.organizationId, form.role, form.staffId, form.position, form.phoneNumber, accountType]);

  const discardDraft = () => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(NEW_USER_DRAFT_KEY);
      }
    } catch {
      // Ignore
    }
    setAccountType('STAFF');
    setForm({
      name: '',
      email: '',
      setPassword: true,
      password: '',
      organizationId: isPlatformAdmin ? '' : myOrgId,
      role: 'MA_DEVELOPER',
      staffId: '',
      position: '',
      phoneNumber: '',
    });
    setHasRestoredDraft(false);
    setDraftSavedAt(null);
    toast.info('Draft discarded.');
  };

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const touch = (key: keyof FormState) => setTouched((t) => ({ ...t, [key]: true }));

  // Non-platform admins (ORG_ADMIN) can only create MA_DEVELOPER in their own organization
  useEffect(() => {
    if (!isPlatformAdmin) {
      setForm((f) => ({
        ...f,
        organizationId: myOrgId || f.organizationId,
        role: 'MA_DEVELOPER',
      }));
    }
  }, [isPlatformAdmin, myOrgId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [orgRes, roles] = await Promise.all([
          isPlatformAdmin ? organizationsApi.getAll({ limit: 100 }) : Promise.resolve({ data: [] }),
          rolesApi.getAll(),
        ]);
        if (!alive) return;
        setOrgs(unwrapData<Organization>(orgRes));
        setRoleNames((roles as any[]).map((r) => (typeof r === 'string' ? r : r?.name)).filter(Boolean));
      } catch (e: any) {
        if (alive) setLoadError(e?.message || 'Could not load organizations and roles.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [isPlatformAdmin]);

  const selectedOrg =
    orgs.find((o) => o.id === form.organizationId) || (me?.organization as Organization | undefined);
  const superAdminAllowed = isSuper && isPlatformOwnerOrgCode(selectedOrg?.code);

  const roleOptions = useMemo(() => {
    if (!isPlatformAdmin) return ['MA_DEVELOPER'] as RoleKey[];
    return ROLE_ORDER.filter((r) => roleNames.length === 0 || roleNames.includes(r)).filter(
      (r) => r !== 'SUPER_ADMIN' || superAdminAllowed,
    );
  }, [roleNames, superAdminAllowed, isPlatformAdmin]);

  // Reset role if the selected organization no longer allows it
  useEffect(() => {
    if (form.role && !roleOptions.includes(form.role as RoleKey)) {
      set('role', 'MA_DEVELOPER');
    }
  }, [roleOptions, form.role]);

  // Email and staff ID availability check (debounced)
  useEffect(() => {
    const email = form.email.trim().toLowerCase();
    const staffId = form.staffId.trim();
    if (!EMAIL.test(email) && !(staffId && form.organizationId)) return;
    const t = setTimeout(async () => {
      try {
        const res: any = await usersApi.availability({
          email: EMAIL.test(email) ? email : undefined,
          staffId: staffId || undefined,
          organizationId: form.organizationId || undefined,
        });
        const r = res?.data ?? res;
        setTaken({
          email: r?.emailTaken ? email : undefined,
          staffId: r?.staffIdTaken ? `${form.organizationId}:${staffId}` : undefined,
        });
      } catch {
        // Server validates again on submit
      }
    }, 400);
    return () => clearTimeout(t);
  }, [form.email, form.staffId, form.organizationId]);

  const errors: Errors = useMemo(() => {
    const e: Errors = {};
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    if (!name) e.name = 'Enter the full name.';
    else if (name.length < 2) e.name = 'At least 2 characters.';
    else if (name.length > 120) e.name = 'At most 120 characters.';
    if (!email) e.email = 'Enter an email address.';
    else if (email.length > 254) e.email = 'At most 254 characters.';
    else if (!EMAIL.test(email)) e.email = 'Enter a valid email address.';
    else if (taken.email === email) e.email = 'This email is already used by another account.';
    if (form.setPassword) {
      const pw = form.password.trim();
      if (!pw) e.password = 'Enter a temporary password.';
      else if (pw.length < 6) e.password = 'At least 6 characters.';
      else if (pw.length > 128) e.password = 'At most 128 characters.';
    }
    if (!isConsumer) {
      if (!form.organizationId) e.organizationId = 'Choose an organization.';
      if (!form.role) e.role = 'Choose a role.';
      const staffId = form.staffId.trim();
      if (staffId.length > 50) e.staffId = 'At most 50 characters.';
      else if (staffId && taken.staffId === `${form.organizationId}:${staffId}`)
        e.staffId = 'Already used in this organization.';
      if (form.position.trim().length > 100) e.position = 'At most 100 characters.';
    }
    if (form.phoneNumber.trim() && !isValidPhoneNumber(form.phoneNumber)) {
      e.phoneNumber = 'Enter a valid phone number (e.g. 096 123 4567).';
    }
    return e;
  }, [form, taken, isConsumer]);

  const shown = (key: keyof FormState) => (touched[key] ? errors[key] : undefined);
  const hasErrors = Object.keys(errors).length > 0;

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTouched({
      name: true,
      email: true,
      password: true,
      organizationId: true,
      role: true,
      staffId: true,
      position: true,
      phoneNumber: true,
    });
    if (hasErrors) {
      toast.warning('Fix the highlighted fields first.');
      const firstInvalidKey = (
        ['organizationId', 'role', 'name', 'email', 'password', 'staffId', 'position', 'phoneNumber'] as const
      ).find((k) => Boolean(errors[k]));
      if (firstInvalidKey) {
        const elId = firstInvalidKey === 'organizationId' ? 'organization' : firstInvalidKey;
        const el = document.getElementById(elId);
        el?.focus();
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    setSubmitting(true);
    try {
      const common = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.setPassword ? form.password.trim() : undefined,
        phoneNumber: formatPhoneNumber(form.phoneNumber) || undefined,
      };
      const res: any = await usersApi.create(
        (isConsumer
          ? { ...common, accountType: 'CONSUMER' }
          : {
              ...common,
              organizationId: form.organizationId,
              roleNames: [isPlatformAdmin ? form.role : 'MA_DEVELOPER'],
              staffId: form.staffId.trim() || undefined,
              position: form.position.trim() || undefined,
            }) as any,
      );
      const created = res?.data ?? res;
      try {
        if (typeof window !== 'undefined') {
          localStorage.removeItem(NEW_USER_DRAFT_KEY);
        }
      } catch {
        // Ignore
      }
      setHasRestoredDraft(false);
      setDraftSavedAt(null);
      toast.success(`${form.name.trim()} was added.`, 'User created');
      router.push(created?.id ? `/users/${created.id}` : '/users');
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the user.', 'Not created');
    } finally {
      setSubmitting(false);
    }
  };

  if (!can('user:manage')) {
    return (
      <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
        You do not have permission to add users.
      </div>
    );
  }

  const activeRoleKey = (isPlatformAdmin ? form.role : 'MA_DEVELOPER') as RoleKey;

  return (
    <form onSubmit={submit} noValidate className="w-full min-w-0 space-y-5 pb-28 sm:pb-10">
      <div>
        <Link
          href="/users"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Users
        </Link>
        <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">New user</h1>
      </div>

      {hasRestoredDraft && (
        <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/30 px-4 py-2.5 flex items-center justify-between text-xs text-sky-800 dark:text-sky-300">
          <span>
            Unsaved draft restored
            {draftSavedAt
              ? ` · ${new Date(draftSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : ''}
          </span>
          <button
            type="button"
            onClick={discardDraft}
            className="font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer ml-3"
          >
            Discard
          </button>
        </div>
      )}

      {loadError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {loadError}
        </div>
      )}

      {loading ? (
        <div className="h-96 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      ) : (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-6">
          {/* Access & Scope */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Access &amp; role</h2>
            <div className={`grid gap-4 ${isSuper && !isConsumer ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              {isSuper && (
                <Field
                  label="Account type"
                  hint={
                    isConsumer
                      ? 'Uses the mobile Super App only. No organization or role.'
                      : 'Belongs to an organization with Backoffice or internal app access.'
                  }
                >
                  <CleanDropdown
                    label=""
                    value={accountType}
                    highlightActive={false}
                    matchTriggerWidth
                    menuTitle="Account type"
                    buttonClassName={dropdownButtonClass()}
                    valueClassName="max-w-none font-medium text-slate-900 dark:text-slate-100"
                    options={[
                      { value: 'STAFF', label: 'Organization member' },
                      { value: 'CONSUMER', label: 'Public mobile user' },
                    ]}
                    onChange={(v) => setAccountType(v as 'STAFF' | 'CONSUMER')}
                  />
                </Field>
              )}

              {!isConsumer && (
                <>
                  <Field
                    label="Organization"
                    htmlFor="organization"
                    required={isPlatformAdmin}
                    hint={!isPlatformAdmin ? 'Assigned to your organization.' : undefined}
                    error={shown('organizationId')}
                  >
                    {isPlatformAdmin ? (
                      <OrganizationSelect
                        id="organization"
                        organizations={orgs}
                        value={form.organizationId}
                        placeholder="Choose an organization"
                        error={shown('organizationId')}
                        onChange={(id) => {
                          set('organizationId', id || '');
                          touch('organizationId');
                        }}
                      />
                    ) : (
                      <div className="flex items-center gap-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-800 dark:text-slate-200">
                        <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="break-words">
                          {selectedOrg
                            ? `${selectedOrg.name}${selectedOrg.code ? ` (${selectedOrg.code})` : ''}`
                            : 'Your organization'}
                        </span>
                      </div>
                    )}
                  </Field>

                  <Field
                    label="Role"
                    required={isPlatformAdmin}
                    hint={activeRoleKey && ROLE_INFO[activeRoleKey] ? ROLE_INFO[activeRoleKey].text : undefined}
                    error={shown('role')}
                  >
                    {isPlatformAdmin ? (
                      <CleanDropdown
                        label=""
                        value={form.role}
                        highlightActive={false}
                        matchTriggerWidth
                        menuTitle="Select role"
                        buttonClassName={dropdownButtonClass(shown('role'))}
                        valueClassName="max-w-none font-medium text-slate-900 dark:text-slate-100"
                        options={roleOptions.map((r) => ({
                          value: r,
                          label: ROLE_INFO[r].label,
                        }))}
                        onChange={(v) => {
                          set('role', v as RoleKey);
                          touch('role');
                        }}
                      />
                    ) : (
                      <div className="flex items-center gap-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-800 dark:text-slate-200">
                        <ShieldCheck className="w-4 h-4 text-brand-500 shrink-0" />
                        <span>{ROLE_INFO.MA_DEVELOPER.label}</span>
                      </div>
                    )}
                  </Field>
                </>
              )}
            </div>
          </div>

          {/* Account & Credentials */}
          <div className="border-t border-slate-100 dark:border-slate-800/80 pt-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Account</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="name" required error={shown('name')}>
                <input
                  id="name"
                  autoComplete="off"
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                  onBlur={() => touch('name')}
                  aria-invalid={Boolean(shown('name'))}
                  className={inputClass(shown('name'))}
                />
              </Field>
              <Field
                label="Email"
                htmlFor="email"
                required
                error={
                  shown('email') ||
                  (taken.email === form.email.trim().toLowerCase() ? errors.email : undefined)
                }
              >
                <input
                  id="email"
                  type="email"
                  autoComplete="off"
                  value={form.email}
                  onChange={(e) => set('email', e.target.value)}
                  onBlur={() => touch('email')}
                  aria-invalid={Boolean(shown('email'))}
                  className={inputClass(shown('email'))}
                />
              </Field>

              <Field
                label="Password setup"
                hint={
                  form.setPassword
                    ? 'Share it with the user; they change it on first sign-in.'
                    : isConsumer
                      ? 'They use password reset in the mobile app.'
                      : 'They use password reset on the sign-in page.'
                }
              >
                <CleanDropdown
                  label=""
                  value={form.setPassword ? 'NOW' : 'RESET'}
                  highlightActive={false}
                  matchTriggerWidth
                  menuTitle="Password setup"
                  buttonClassName={dropdownButtonClass()}
                  valueClassName="max-w-none font-medium text-slate-900 dark:text-slate-100"
                  options={[
                    { value: 'NOW', label: 'Set temporary password' },
                    { value: 'RESET', label: 'User sets via reset' },
                  ]}
                  onChange={(v) => set('setPassword', v === 'NOW')}
                />
              </Field>

              {form.setPassword && (
                <Field
                  label="Temporary password"
                  htmlFor="password"
                  required
                  hint="At least 6 characters."
                  error={shown('password')}
                >
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(e) => set('password', e.target.value)}
                      onBlur={() => touch('password')}
                      aria-invalid={Boolean(shown('password'))}
                      className={inputClass(shown('password')) + ' pr-11'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-1.5 my-auto h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </Field>
              )}
            </div>
          </div>

          {/* Profile */}
          <div className="border-t border-slate-100 dark:border-slate-800/80 pt-5 space-y-4">
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isConsumer ? 'Mobile profile' : 'Staff profile'}
              </h2>
              <span className="text-xs text-slate-400">Optional</span>
            </div>
            {isConsumer ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Phone" htmlFor="phoneNumber" error={shown('phoneNumber')}>
                  <input
                    id="phoneNumber"
                    type="tel"
                    autoComplete="off"
                    placeholder="096 123 4567"
                    value={form.phoneNumber}
                    onChange={(e) => set('phoneNumber', formatPhoneNumber(e.target.value))}
                    onBlur={() => touch('phoneNumber')}
                    aria-invalid={Boolean(shown('phoneNumber'))}
                    className={inputClass(shown('phoneNumber'))}
                  />
                </Field>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                <Field
                  label="Staff ID"
                  htmlFor="staffId"
                  hint="Unique within the organization."
                  error={
                    shown('staffId') ||
                    (form.staffId.trim() && taken.staffId === `${form.organizationId}:${form.staffId.trim()}`
                      ? errors.staffId
                      : undefined)
                  }
                >
                  <input
                    id="staffId"
                    autoComplete="off"
                    value={form.staffId}
                    onChange={(e) => set('staffId', e.target.value)}
                    onBlur={() => touch('staffId')}
                    aria-invalid={Boolean(shown('staffId'))}
                    className={inputClass(shown('staffId'))}
                  />
                </Field>
                <Field label="Position" htmlFor="position" error={shown('position')}>
                  <input
                    id="position"
                    autoComplete="off"
                    value={form.position}
                    onChange={(e) => set('position', e.target.value)}
                    onBlur={() => touch('position')}
                    aria-invalid={Boolean(shown('position'))}
                    className={inputClass(shown('position'))}
                  />
                </Field>
                <Field label="Phone" htmlFor="phoneNumber" error={shown('phoneNumber')}>
                  <input
                    id="phoneNumber"
                    type="tel"
                    autoComplete="off"
                    placeholder="096 123 4567"
                    value={form.phoneNumber}
                    onChange={(e) => set('phoneNumber', formatPhoneNumber(e.target.value))}
                    onBlur={() => touch('phoneNumber')}
                    aria-invalid={Boolean(shown('phoneNumber'))}
                    className={inputClass(shown('phoneNumber'))}
                  />
                </Field>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 py-3 sm:static sm:border-t sm:border-slate-100 sm:dark:border-slate-800/80 sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-5 sm:backdrop-blur-0">
            <div className="flex gap-2.5 sm:justify-end">
              <Link
                href="/users"
                className="flex-1 sm:flex-none text-center px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting || loading}
                className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
              >
                {submitting ? 'Creating...' : 'Create user'}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
