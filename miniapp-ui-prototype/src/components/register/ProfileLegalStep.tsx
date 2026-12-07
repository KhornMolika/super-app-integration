"use client";

import React, { useState } from "react";
import { Lock, CheckCircle2, AlertCircle, LayoutGrid, UserCheck } from "lucide-react";
import { Switch } from "@/components/motion/switch";
import { WizardForm } from "./wizard-types";

const ICON_COLORS = [
  "bg-brand-500",
  "bg-emerald-700",
  "bg-slate-800",
  "bg-amber-600",
  "bg-sky-700",
];

export function ProfileLegalStep({
  form,
  setForm,
  stepNum,
  totalSteps,
  existingAppIds,
}: {
  form: WizardForm;
  setForm: React.Dispatch<React.SetStateAction<WizardForm>>;
  stepNum: number;
  totalSteps: number;
  existingAppIds: string[];
}) {
  const [showContactOverride, setShowContactOverride] = useState(false);
  const [termsMode, setTermsMode] = useState<"URL" | "TEXT">(
    form.termsDescription && !form.termsUrl ? "TEXT" : "URL"
  );
  const [privacyMode, setPrivacyMode] = useState<"URL" | "TEXT">(
    form.privacyPolicyDescription && !form.privacyPolicyUrl ? "TEXT" : "URL"
  );
  const isDuplicateId =
    Boolean(form.appId.trim()) && existingAppIds.includes(form.appId.trim());

  return (
    <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
      <div className="pb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-brand-600 dark:text-brand-400">
            Step {stepNum} of {totalSteps} · Storefront & Compliance
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            App Profile, Team & Legal
          </h1>
        </div>

        {/* Live Storefront Mini-Preview Pill */}
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 shrink-0">
          <div
            className={`h-10 w-10 rounded-xl ${form.iconBg} text-white flex items-center justify-center text-xs font-bold`}
          >
            {(form.name || "MA").slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 max-w-[180px]">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {form.name || "MiniApp Preview"}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {form.tagline || "SuperApp catalog card"}
            </p>
          </div>
        </div>
      </div>

      {/* Identity */}
      <div className="py-6 space-y-4">
        <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400">
          Identity & Uniqueness
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">
              MiniApp Name *
            </label>
            <input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Micro-Lending Portal"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="flex items-center gap-1.5 text-xs font-medium">
                App ID *
                {form.packageName && <Lock className="w-3 h-3 text-slate-400" />}
              </label>
              {form.appId.trim() && (
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-mono ${
                    isDuplicateId
                      ? "text-rose-600"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {isDuplicateId ? (
                    <>
                      <AlertCircle className="w-3 h-3" /> Already taken
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3 h-3" /> Unique
                    </>
                  )}
                </span>
              )}
            </div>
            <input
              value={form.appId}
              onChange={(e) => setForm((p) => ({ ...p, appId: e.target.value }))}
              placeholder="micro_lending_miniapp"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-mono focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">
              URL Slug (Optional)
            </label>
            <input
              value={form.slug}
              onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
              placeholder="micro-lending"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">
              Initial Release Version
            </label>
            <input
              value={form.currentReleaseVersion}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  currentReleaseVersion: e.target.value,
                }))
              }
              placeholder="1.0.0"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1.5">Tagline</label>
            <input
              value={form.tagline}
              onChange={(e) =>
                setForm((p) => ({ ...p, tagline: e.target.value }))
              }
              placeholder="Short one-line summary shown in the SuperApp store"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1.5">
              Full Description
            </label>
            <textarea
              rows={2}
              value={form.fullDescription}
              onChange={(e) =>
                setForm((p) => ({ ...p, fullDescription: e.target.value }))
              }
              placeholder="Detailed overview of features and regulatory scope..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Visuals & Home Widget */}
      <div className="py-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400">
              Visuals & Optional Home Widget
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              512×512 PNG/JPG/SVG/WebP (max 2 MB) + optional SuperApp home
              widget.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {ICON_COLORS.map((bg) => (
              <button
                key={bg}
                type="button"
                onClick={() => setForm((p) => ({ ...p, iconBg: bg }))}
                className={`h-6 w-6 rounded-full ${bg} ${
                  form.iconBg === bg
                    ? "ring-2 ring-offset-2 ring-brand-500 dark:ring-offset-[#090B0A]"
                    : "opacity-70 hover:opacity-100"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5">
          <span className="flex items-center gap-2 text-xs font-medium">
            <LayoutGrid className="w-4 h-4 text-brand-500" />
            Include SuperApp Home Widget (Optional)
          </span>
          <Switch
            checked={form.homeWidgetEnabled}
            onCheckedChange={(checked) =>
              setForm((p) => ({ ...p, homeWidgetEnabled: checked }))
            }
            ariaLabel="Include SuperApp Home Widget"
          />
        </div>

        {form.homeWidgetEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={form.homeWidgetClass}
              onChange={(e) =>
                setForm((p) => ({ ...p, homeWidgetClass: e.target.value }))
              }
              placeholder="widgetClass (e.g. LoanSummaryCard)"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono"
            />
            <input
              value={form.homeWidgetViewId}
              onChange={(e) =>
                setForm((p) => ({ ...p, homeWidgetViewId: e.target.value }))
              }
              placeholder="viewId (e.g. loan_widget_v1)"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono"
            />
            <input
              value={form.homeWidgetUrl}
              onChange={(e) =>
                setForm((p) => ({ ...p, homeWidgetUrl: e.target.value }))
              }
              placeholder="Widget URL (for WebView)"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono"
            />
          </div>
        )}
      </div>

      {/* Tenancy & Team */}
      <div className="py-6 space-y-4">
        <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400">
          Tenancy, Audience & Alerts
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">
              Organization *
            </label>
            <select
              value={form.organization}
              onChange={(e) =>
                setForm((p) => ({ ...p, organization: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="FTC">FTC — Financial Technology Center</option>
              <option value="IRC">IRC — Insurance Regulator</option>
              <option value="SERC">SERC — Securities Regulator</option>
              <option value="TSA">TSA — Trust Regulator</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">
              Target Audience *
            </label>
            <select
              value={form.targetAudience}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  targetAudience: e.target.value as WizardForm["targetAudience"],
                }))
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="PUBLIC">PUBLIC — Citizens & Consumers</option>
              <option value="ALL_FSA_STAFF">ALL_FSA_STAFF — Internal</option>
              <option value="ORGANIZATION_ONLY">
                ORGANIZATION_ONLY — Owning Org Only
              </option>
            </select>
          </div>
          {/* Auto-queried from user account */}
          <div className="sm:col-span-2 rounded-xl border border-border bg-secondary/60 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs">
              <UserCheck className="w-4 h-4 text-primary shrink-0" />
              <span className="text-muted-foreground">
                From your account:{" "}
                <span className="font-medium text-foreground">
                  {form.ownerName}
                </span>{" "}
                · {form.supportEmail || form.ownerEmail} ·{" "}
                {form.teamName || "Core FinTech"}{" "}
                <span className="font-mono text-[11px]">
                  ({form.teamTelegramChatId})
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowContactOverride((v) => !v)}
              className="text-[11px] font-medium text-primary hover:underline self-start sm:self-auto shrink-0"
            >
              {showContactOverride ? "Hide override" : "Override"}
            </button>
          </div>

          {showContactOverride && (
            <>
              <div>
                <label className="block text-xs font-medium mb-1.5">
                  Support Email (Optional override)
                </label>
                <input
                  value={form.supportEmail}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, supportEmail: e.target.value }))
                  }
                  placeholder={form.ownerEmail}
                  className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">
                  Support URL & Alert Telegram ID
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={form.supportUrl}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, supportUrl: e.target.value }))
                    }
                    placeholder="https://help..."
                    className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-mono"
                  />
                  <input
                    value={form.alertTelegramChatId}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        alertTelegramChatId: e.target.value,
                      }))
                    }
                    placeholder="-100991234"
                    className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Legal (URL or Hosted Text) */}
      <div className="py-6 space-y-4">
        <h2 className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
          Legal & Privacy (URL or Hosted Text)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium">Terms of Service *</label>
              <div className="inline-flex rounded-md border border-border p-0.5 bg-secondary">
                {(["URL", "TEXT"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTermsMode(m)}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded-sm transition-colors ${
                      termsMode === m
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground"
                    }`}
                  >
                    {m === "URL" ? "URL" : "Text"}
                  </button>
                ))}
              </div>
            </div>
            {termsMode === "URL" ? (
              <input
                value={form.termsUrl}
                onChange={(e) =>
                  setForm((p) => ({ ...p, termsUrl: e.target.value }))
                }
                placeholder="https://fsa.gov.kh/legal/terms"
                className="w-full rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-mono"
              />
            ) : (
              <textarea
                rows={3}
                value={form.termsDescription}
                onChange={(e) =>
                  setForm((p) => ({ ...p, termsDescription: e.target.value }))
                }
                placeholder="Enter hosted Terms of Service text..."
                className="w-full rounded-xl border border-border bg-card px-3.5 py-2 text-xs"
              />
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium">Privacy Policy *</label>
              <div className="inline-flex rounded-md border border-border p-0.5 bg-secondary">
                {(["URL", "TEXT"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPrivacyMode(m)}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded-sm transition-colors ${
                      privacyMode === m
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground"
                    }`}
                  >
                    {m === "URL" ? "URL" : "Text"}
                  </button>
                ))}
              </div>
            </div>
            {privacyMode === "URL" ? (
              <input
                value={form.privacyPolicyUrl}
                onChange={(e) =>
                  setForm((p) => ({ ...p, privacyPolicyUrl: e.target.value }))
                }
                placeholder="https://fsa.gov.kh/legal/privacy"
                className="w-full rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-mono"
              />
            ) : (
              <textarea
                rows={3}
                value={form.privacyPolicyDescription}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    privacyPolicyDescription: e.target.value,
                  }))
                }
                placeholder="Enter hosted Privacy Policy text..."
                className="w-full rounded-xl border border-border bg-card px-3.5 py-2 text-xs"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
