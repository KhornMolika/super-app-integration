"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  Plus,
  Search,
  ArrowUpRight,
  Globe,
  Package,
  Smartphone,
  Link2,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { usePrototype } from "@/components/PrototypeProvider";
import { CopyChip, StatusPill } from "@/components/ui/Primitives";
import {
  Tabs as BeuiTabs,
  TabsList as BeuiTabsList,
  TabsTrigger as BeuiTabsTrigger,
} from "@/components/motion/tabs";
import { IntegrationMethod, MiniAppRecord } from "@/lib/types";

const METHOD_META: Record<
  IntegrationMethod,
  { label: string; icon: React.ReactNode }
> = {
  WEBVIEW: { label: "WebView", icon: <Globe className="w-3.5 h-3.5" /> },
  FLUTTER_PACKAGE: {
    label: "Flutter",
    icon: <Package className="w-3.5 h-3.5" />,
  },
  NATIVE_SDK: {
    label: "Native SDK",
    icon: <Smartphone className="w-3.5 h-3.5" />,
  },
  DEEP_LINK: { label: "Deep Link", icon: <Link2 className="w-3.5 h-3.5" /> },
};

function getEntryHref(app: MiniAppRecord) {
  if (
    app.lifecycle === "DRAFT" ||
    app.lifecycle === "CHANGES_REQUESTED" ||
    app.lifecycle === "REJECTED"
  ) {
    return `/miniapps/register?draftId=${app.id}`;
  }
  return `/miniapps/${app.id}`;
}

export default function DirectoryPage() {
  const { miniApps, role } = usePrototype();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"ALL" | "PRODUCTION" | "ATTENTION">(
    "ALL"
  );

  const canRegister =
    role === "SUPER_ADMIN" ||
    role === "ORG_ADMIN" ||
    role === "MA_DEVELOPER";

  const roleScoped = useMemo(() => {
    return miniApps.filter((m) => {
      if (role === "ORG_ADMIN" || role === "MA_DEVELOPER") {
        return m.organization === "FTC";
      }
      return true;
    });
  }, [miniApps, role]);

  const counts = useMemo(
    () => ({
      ALL: roleScoped.length,
      PRODUCTION: roleScoped.filter((m) => m.availability === "PRODUCTION")
        .length,
      ATTENTION: roleScoped.filter(
        (m) =>
          m.latestBuild === "FAILED" ||
          m.lifecycle === "DRAFT" ||
          m.lifecycle === "CHANGES_REQUESTED"
      ).length,
    }),
    [roleScoped]
  );

  const filtered = useMemo(() => {
    return roleScoped.filter((m) => {
      if (filter === "PRODUCTION" && m.availability !== "PRODUCTION") {
        return false;
      }
      if (
        filter === "ATTENTION" &&
        m.latestBuild !== "FAILED" &&
        m.lifecycle !== "DRAFT" &&
        m.lifecycle !== "CHANGES_REQUESTED"
      ) {
        return false;
      }
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        m.name.toLowerCase().includes(q) ||
        m.appId.toLowerCase().includes(q) ||
        m.organization.toLowerCase().includes(q)
      );
    });
  }, [roleScoped, filter, query]);

  return (
    <div className="min-h-screen flex flex-col">
      <TopNav
        rightSlot={
          canRegister ? (
            <Link
              href="/miniapps/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Register MiniApp
            </Link>
          ) : null
        }
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {/* Flat Page Header — zero card wrapper */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 hairline-b">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              MiniApps
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Status-routed directory: drafts resume in the{" "}
              <span className="text-slate-700 dark:text-slate-200 font-medium">
                Method-First Wizard
              </span>
              ; active apps open in the{" "}
              <span className="text-slate-700 dark:text-slate-200 font-medium">
                Unified Workspace
              </span>
              .
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by name, appId, org..."
                className="w-60 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 60fps.design-inspired Counted Filter Tabs powered by @beui/tabs */}
        <div className="py-3 hairline-b flex items-center justify-between gap-4">
          <BeuiTabs
            value={filter}
            onValueChange={(v) => setFilter(v as typeof filter)}
            variant="pill"
          >
            <BeuiTabsList className="bg-transparent p-0 gap-1">
              <BeuiTabsTrigger value="ALL" className="text-xs px-3 py-1.5">
                All Apps{" "}
                <span className="ml-1 font-mono text-[10px] opacity-60 tabular-nums">
                  {counts.ALL}
                </span>
              </BeuiTabsTrigger>
              <BeuiTabsTrigger
                value="PRODUCTION"
                className="text-xs px-3 py-1.5"
              >
                Production{" "}
                <span className="ml-1 font-mono text-[10px] opacity-60 tabular-nums">
                  {counts.PRODUCTION}
                </span>
              </BeuiTabsTrigger>
              <BeuiTabsTrigger
                value="ATTENTION"
                className="text-xs px-3 py-1.5"
              >
                Needs Attention / Drafts{" "}
                <span className="ml-1 font-mono text-[10px] opacity-60 tabular-nums">
                  {counts.ATTENTION}
                </span>
              </BeuiTabsTrigger>
            </BeuiTabsList>
          </BeuiTabs>
        </div>

        {/* Hairline-divided flat list with gutter-safe hover motion */}
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
          {filtered.map((app, i) => {
            const meta = METHOD_META[app.method];
            const href = getEntryHref(app);
            const isDraft = app.lifecycle === "DRAFT";

            return (
              <motion.div
                key={app.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: i * 0.03 }}
              >
                <Link
                  href={href}
                  className="group flex flex-col lg:flex-row lg:items-center justify-between gap-4 py-4 px-2.5 -mx-2.5 rounded-xl hover:bg-slate-100/70 dark:hover:bg-slate-900/60 transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div
                      className={`h-10 w-10 rounded-xl ${app.iconBg} text-white flex items-center justify-center text-xs font-bold shrink-0 transition-transform duration-200 group-hover:scale-[1.03]`}
                    >
                      {app.iconLetter}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">
                          {app.name}
                        </span>
                        <CopyChip value={app.appId} />
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {meta.icon}
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate max-w-xl">
                        {app.tagline}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:justify-end shrink-0">
                    <StatusPill label={app.lifecycle} prefix="Lifecycle" />
                    <StatusPill label={app.availability} prefix="Stage" />
                    {app.latestBuild === "FAILED" && (
                      <StatusPill label={app.latestBuild} prefix="Build" />
                    )}
                    <span className="ml-2 font-mono text-xs tabular-nums text-slate-400">
                      v{app.currentVersion}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 dark:text-brand-400 ml-1">
                      {isDraft ? "Continue Wizard" : "Open Workspace"}
                      <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </div>
                </Link>
              </motion.div>
            );
          })}

          {filtered.length === 0 && (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              No MiniApps match this role or filter.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
