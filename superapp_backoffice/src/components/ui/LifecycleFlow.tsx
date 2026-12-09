"use client";

import React from "react";

function FlowArrow({
  direction = "right",
  tone = "slate",
}: {
  direction?: "right" | "down";
  tone?: "slate" | "emerald" | "amber";
}) {
  const stroke =
    tone === "emerald"
      ? "stroke-emerald-500 dark:stroke-emerald-400"
      : tone === "amber"
        ? "stroke-amber-500 dark:stroke-amber-400"
        : "stroke-slate-400 dark:stroke-slate-500";

  if (direction === "down") {
    return (
      <svg width="14" height="22" viewBox="0 0 14 22" fill="none" aria-hidden="true" className="mx-auto">
        <line x1="7" y1="0" x2="7" y2="18" strokeWidth="1.75" className={stroke} />
        <path d="M3 14L7 20L11 14" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={stroke} />
      </svg>
    );
  }

  return (
    <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true" className="shrink-0 hidden lg:block">
      <line x1="0" y1="6" x2="20" y2="6" strokeWidth="1.75" className={stroke} />
      <path d="M16 2L22 6L16 10" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={stroke} />
    </svg>
  );
}

function StageBox({
  step,
  name,
  desc,
  badge,
  tone,
}: {
  step?: string;
  name: string;
  desc: string;
  badge?: string;
  tone: "slate" | "amber" | "rose" | "cyan" | "teal" | "emerald" | "indigo" | "muted";
}) {
  const styles: Record<string, string> = {
    slate: "border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white",
    amber: "border-amber-400/90 dark:border-amber-500/70 bg-amber-50/90 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200",
    rose: "border-rose-400/90 dark:border-rose-500/70 bg-rose-50/90 dark:bg-rose-950/30 text-rose-950 dark:text-rose-200",
    cyan: "border-cyan-400/90 dark:border-cyan-500/70 bg-cyan-50/90 dark:bg-cyan-950/30 text-cyan-950 dark:text-cyan-200",
    teal: "border-teal-400/90 dark:border-teal-500/70 bg-teal-50/90 dark:bg-teal-950/30 text-teal-950 dark:text-teal-200",
    emerald: "border-emerald-500/90 dark:border-emerald-500/80 bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-200",
    indigo: "border-indigo-300/90 dark:border-indigo-500/60 bg-indigo-50/80 dark:bg-indigo-950/30 text-indigo-950 dark:text-indigo-200",
    muted: "border-slate-300/80 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300",
  };

  return (
    <div className={`px-3.5 py-2.5 rounded-xl border-2 shadow-xs min-w-[148px] flex-1 ${styles[tone]}`}>
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <span className="font-mono text-xs font-bold">
          {step ? `${step}. ` : ""}
          {name}
        </span>
        {badge && (
          <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-black/5 dark:bg-white/10 shrink-0">
            {badge}
          </span>
        )}
      </div>
      <div className="text-[11px] opacity-80 leading-snug">{desc}</div>
    </div>
  );
}

export default function LifecycleFlow() {
  return (
    <div className="space-y-5 p-2">
      {/* Working Versions Track */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Working Versions (isWorkingVersion)
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            WebView &amp; Deep Link skip <code className="font-mono">TESTING</code> directly to <code className="font-mono">READY_TO_PUBLISH</code>
          </span>
        </div>

        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
          <StageBox step="1" name="DRAFT" desc="Editing metadata & config" tone="slate" />
          <FlowArrow />
          <StageBox step="2" name="PENDING_REVIEW" desc="Security scan + SA review" tone="amber" />
          <FlowArrow />
          <StageBox step="3" name="TESTING" desc="Test APK build & QA" badge="Compiled" tone="cyan" />
          <FlowArrow />
          <StageBox step="4" name="READY_TO_PUBLISH" desc="Verified for release" tone="teal" />
        </div>

        {/* Review Loop Callout */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 pl-0 lg:pl-[22%]">
          <div className="px-3 py-2 rounded-xl border border-rose-300/90 dark:border-rose-500/60 bg-rose-50/80 dark:bg-rose-950/30 text-xs text-rose-900 dark:text-rose-200 flex items-center gap-2">
            <span className="font-mono font-bold">⇄ CHANGES_REQUESTED</span>
            <span className="opacity-80">Returned from PENDING_REVIEW for fixes, then resubmitted</span>
          </div>
        </div>
      </div>

      {/* Transition to Released */}
      <div className="flex items-center justify-center">
        <div className="flex items-center gap-2">
          <FlowArrow direction="down" tone="emerald" />
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            Activate / Publish Live
          </span>
        </div>
      </div>

      {/* Released Versions Track */}
      <div className="space-y-2.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
          Released Versions (isReleasedVersion)
        </span>
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
          <StageBox step="5" name="ACTIVE" desc="Serving end users in SuperApp" tone="emerald" />
          <FlowArrow tone="emerald" />
          <StageBox name="PREVIOUS" desc="Retained for instant rollback" tone="indigo" />
          <FlowArrow />
          <StageBox name="DEPRECATED" desc="Retired historical version" tone="muted" />
        </div>
      </div>
    </div>
  );
}
