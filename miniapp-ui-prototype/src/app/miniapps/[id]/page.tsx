"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  Edit3,
  GitBranch,
  AlertTriangle,
  FlaskConical,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Lock,
  ChevronRight,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { usePrototype } from "@/components/PrototypeProvider";
import { CopyChip, StatusPill } from "@/components/ui/Primitives";
import { DiagnosticDrawer } from "@/components/workspace/DiagnosticDrawer";
import {
  Tabs as BeuiTabs,
  TabsList as BeuiTabsList,
  TabsTrigger as BeuiTabsTrigger,
} from "@/components/motion/tabs";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "versions", label: "Versions" },
  { id: "configuration", label: "Configuration" },
  { id: "security", label: "Security" },
  { id: "review", label: "Review" },
  { id: "activity", label: "Activity" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function MiniAppWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const { miniApps, role, updateMiniApp, notify } = usePrototype();
  const [tab, setTab] = useState<TabId>("overview");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const app = useMemo(
    () => miniApps.find((m) => m.id === id) ?? miniApps[0],
    [miniApps, id]
  );

  // Six-role visibility rules from MINIAPP_WORKSPACE_REDESIGN_SPEC.md
  const canEditInfo =
    role === "SUPER_ADMIN" ||
    role === "ORG_ADMIN" ||
    role === "MA_DEVELOPER";
  const canRequestVersion =
    (role === "SUPER_ADMIN" ||
      role === "ORG_ADMIN" ||
      role === "MA_DEVELOPER") &&
    app.lifecycle !== "SUBMITTED" &&
    app.lifecycle !== "IN_REVIEW";
  const canSeeAdminTools =
    role === "SUPER_ADMIN" || role === "PLATFORM_ADMIN";
  const canReview =
    role === "SUPER_ADMIN" || role === "APP_REVIEWER";

  const handleDiagnosticAction = () => {
    if (!app.diagnostic) return;
    if (app.diagnostic.category === "SANDBOX") {
      updateMiniApp(app.id, (prev) => ({
        ...prev,
        availability: "PRODUCTION",
        diagnostic: undefined,
        activity: [
          {
            id: `act-${Date.now()}`,
            actor: role,
            action: "Marked Testing Passed",
            detail: "Promoted from Sandbox Testing to Production",
            time: "Just now",
          },
          ...prev.activity,
        ],
      }));
      notify("Sandbox testing marked passed · Promoted to Production");
    } else {
      updateMiniApp(app.id, (prev) => ({
        ...prev,
        latestBuild: "SUCCESS",
        diagnostic: undefined,
        activity: [
          {
            id: `act-${Date.now()}`,
            actor: role,
            action: "Retried Test Build",
            detail: "Build assembly succeeded cleanly",
            time: "Just now",
          },
          ...prev.activity,
        ],
      }));
      notify("Build retried & succeeded");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFAF5] dark:bg-[#131B0A]">
      <TopNav />

      {/* Flat Workspace Header + 4-Cell Status Strip + Attached 6-Tab Bar */}
      <section className="bg-card hairline-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              MiniApps
            </Link>
            <ChevronRight className="w-3 h-3" />
            <span className="text-foreground font-medium">{app.name}</span>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5">
            <div className="flex items-center gap-3.5">
              <div
                className={`h-11 w-11 rounded-xl ${app.iconBg} text-[#FDFAF5] flex items-center justify-center text-sm font-bold shrink-0`}
              >
                {app.iconLetter}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold tracking-tight text-foreground">
                    {app.name}
                  </h1>
                  <CopyChip value={app.appId} />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>{app.organization}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    {app.method.replace("_", " ")}
                  </span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    v{app.currentVersion}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEditInfo && (
                <Link
                  href={`/miniapps/${app.id}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Information
                </Link>
              )}
              {canRequestVersion && (
                <Link
                  href={`/miniapps/${app.id}/versions/new`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary hover:opacity-90 px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  Request New Version
                </Link>
              )}
            </div>
          </div>

          {/* 4-Dimension Status Strip (aligned grid, zero pill clutter) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-b border-border divide-y sm:divide-y-0 sm:divide-x divide-border mb-1">
            {[
              { label: "Lifecycle", value: app.lifecycle },
              { label: "Availability", value: app.availability },
              { label: "Security Scan", value: app.securityScan },
              { label: "Latest Build", value: app.latestBuild },
            ].map((dim) => (
              <div
                key={dim.label}
                className="py-2.5 px-3 first:pl-0 flex items-center justify-between gap-2"
              >
                <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                  {dim.label}
                </span>
                <StatusPill label={dim.value} />
              </div>
            ))}
          </div>

          {/* Unified 6-Tab Bar powered by @beui/tabs */}
          <BeuiTabs
            value={tab}
            onValueChange={(v) => setTab(v as TabId)}
            variant="underline"
            className="-mb-px"
          >
            <BeuiTabsList className="border-b-0">
              {TABS.map((t) => {
                const count =
                  t.id === "versions"
                    ? app.versions.length
                    : t.id === "activity"
                    ? app.activity.length
                    : null;
                return (
                  <BeuiTabsTrigger key={t.id} value={t.id} className="text-xs">
                    {t.label}
                    {count !== null && (
                      <span className="ml-1.5 font-mono text-[10px] opacity-60 tabular-nums">
                        {count}
                      </span>
                    )}
                  </BeuiTabsTrigger>
                );
              })}
            </BeuiTabsList>
          </BeuiTabs>
        </div>
      </section>

      {/* Slim 1-Line Alert Strip — opens Slide-Over Drawer instead of stacked giant cards */}
      {app.diagnostic && (
        <div
          className={`hairline-b ${
            app.diagnostic.category === "SANDBOX"
              ? "bg-accent-50/70 dark:bg-accent-950/30"
              : "bg-rose-50/80 dark:bg-rose-950/30"
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              {app.diagnostic.category === "SANDBOX" ? (
                <FlaskConical className="w-4 h-4 text-accent-600 dark:text-accent-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              )}
              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {app.diagnostic.title}
              </span>
              <span className="hidden md:inline text-xs text-slate-600 dark:text-slate-300 truncate">
                — {app.diagnostic.rootCause}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="shrink-0 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {app.diagnostic.category === "SANDBOX"
                ? "Sandbox Preview & QA"
                : "View Diagnostics"}
            </button>
          </div>
        </div>
      )}

      {/* Workspace Body — 2-Column Hairline Grid (Zero Stacked Cards) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
          >
            {tab === "overview" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Left 65% (8 cols): Flat hairline-divided sections */}
                <div className="lg:col-span-8 lg:pr-8 lg:hairline-r divide-y divide-slate-200/80 dark:divide-slate-800">
                  <div className="pb-6">
                    <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">
                      Storefront Summary (Read-Only)
                    </h2>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {app.description}
                    </p>
                  </div>

                  <div className="py-6">
                    <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-3">
                      Approved Capabilities ({app.capabilities.length})
                    </h2>
                    <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                      {app.capabilities.map((cap) => (
                        <div
                          key={cap.type}
                          className="py-2.5 flex items-center justify-between gap-4"
                        >
                          <div>
                            <span className="text-sm font-medium text-slate-900 dark:text-white">
                              {cap.label}
                            </span>
                            <p className="text-xs text-slate-500">
                              {cap.purpose}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400">
                            {cap.type}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-6">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400">
                        Recent Activity
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab("activity")}
                        className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline"
                      >
                        Full timeline →
                      </button>
                    </div>
                    <div className="space-y-3">
                      {app.activity.slice(0, 3).map((act) => (
                        <div
                          key={act.id}
                          className="flex items-start justify-between gap-4 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {act.action}
                            </span>{" "}
                            <span className="text-slate-500">
                              · {act.detail}
                            </span>
                          </div>
                          <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                            {act.time}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right 35% (4 cols): Sticky Key-Value Metadata Rail */}
                <aside className="lg:col-span-4 space-y-5">
                  <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400">
                    Technical Metadata
                  </h2>
                  <dl className="divide-y divide-slate-200/80 dark:divide-slate-800 text-xs">
                    {[
                      ["Organization", app.organization],
                      ["Current Version", `v${app.currentVersion}`],
                      ["Audience", app.targetAudience.replace(/_/g, " ")],
                      ["Owner", app.ownerName],
                      ["Support", app.supportEmail],
                      ["Updated", app.updatedAt],
                    ].map(([k, v]) => (
                      <div
                        key={k}
                        className="py-2.5 flex items-center justify-between gap-4"
                      >
                        <dt className="text-slate-500">{k}</dt>
                        <dd className="font-mono text-slate-900 dark:text-slate-100 tabular-nums text-right">
                          {v}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </aside>
              </div>
            )}

            {tab === "versions" && (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                <div className="pb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Release History
                    </h2>
                    <p className="text-xs text-slate-500">
                      Every submitted version is immutable with its own build &
                      review record.
                    </p>
                  </div>
                </div>
                {app.versions.map((v) => (
                  <div
                    key={v.version}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                          v{v.version}
                        </span>
                        <StatusPill
                          label={
                            v.status === "ACTIVE" ? "PRODUCTION" : "TESTING"
                          }
                        />
                        <span className="text-xs text-slate-400">
                          {v.releasedAt} · {v.author}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        {v.changelog}
                      </p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-slate-400">
                      <div>{v.packageRef}</div>
                      <div>{v.checksum}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === "configuration" && (
              <div className="max-w-3xl divide-y divide-slate-200/80 dark:divide-slate-800">
                <div className="pb-4">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Integration Configuration (Read-Only)
                  </h2>
                  <p className="text-xs text-slate-500">
                    To update runtime URLs, packages, or SDK coordinates, use{" "}
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      Request New Version
                    </span>
                    .
                  </p>
                </div>
                <dl className="divide-y divide-slate-200/80 dark:divide-slate-800 text-xs">
                  {Object.entries(app.config)
                    .filter(([, val]) => val !== undefined)
                    .map(([key, val]) => (
                      <div
                        key={key}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <dt className="text-slate-500 font-mono">{key}</dt>
                        <dd className="font-mono text-slate-900 dark:text-slate-100">
                          {Array.isArray(val) ? val.join(", ") : String(val)}
                        </dd>
                      </div>
                    ))}
                </dl>

                {canSeeAdminTools && (
                  <div className="pt-5 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        Platform Admin Tools
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Visible only to SUPER_ADMIN & PLATFORM_ADMIN
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => notify("Container registry synced", "info")}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Sync Container Metadata
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === "security" && (
              <div className="max-w-3xl divide-y divide-slate-200/80 dark:divide-slate-800">
                <div className="pb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      CI Gate 1 Security Scanners
                    </h2>
                    <p className="text-xs text-slate-500">
                      7 automated security engines + CycloneDX SBOM attestation.
                    </p>
                  </div>
                  <StatusPill label={app.securityScan} prefix="Gate 1" />
                </div>
                {[
                  "Gitleaks Secret Scan",
                  "Semgrep SAST",
                  "Dart Static Analysis",
                  "Trivy Dependency SCA",
                  "Capability Manifest Check",
                  "Origin / TLS Policy",
                  "SBOM Attestation (CycloneDX)",
                ].map((engine) => (
                  <div
                    key={engine}
                    className="py-3 flex items-center justify-between text-xs"
                  >
                    <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                      <ShieldCheck className="w-4 h-4 text-brand-500" />
                      {engine}
                    </span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">
                      {app.securityScan === "PASSED" ? "PASS · 0 findings" : app.securityScan}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {tab === "review" && (
              <div className="max-w-2xl space-y-5">
                <div className="pb-4 hairline-b flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Reviewer Decision & Checklist
                    </h2>
                    <p className="text-xs text-slate-500">
                      Current verdict: {app.lifecycle}
                    </p>
                  </div>
                  {canReview && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          updateMiniApp(app.id, (prev) => ({
                            ...prev,
                            lifecycle: "CHANGES_REQUESTED",
                          }));
                          notify("Changes requested from developer", "warning");
                        }}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
                      >
                        Request Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateMiniApp(app.id, (prev) => ({
                            ...prev,
                            lifecycle: "APPROVED",
                          }));
                          notify("MiniApp approved");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-500 hover:bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {canReview
                    ? "You have reviewer permissions. Use the actions above to approve or request changes."
                    : "Switch role to App Reviewer or Super Admin in the top bar to test review actions."}
                </p>
              </div>
            )}

            {tab === "activity" && (
              <div className="max-w-2xl divide-y divide-slate-200/80 dark:divide-slate-800">
                {app.activity.map((act) => (
                  <div
                    key={act.id}
                    className="py-3.5 flex items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3">
                      <Clock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {act.action}{" "}
                          <span className="font-normal text-slate-500">
                            by {act.actor}
                          </span>
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {act.detail}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {act.time}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <DiagnosticDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        diagnostic={app.diagnostic}
        onRetryBuild={handleDiagnosticAction}
      />
    </div>
  );
}
