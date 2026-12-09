"use client";

import React from "react";

function StraightArrow({
  direction,
  label,
  tone = "slate",
}: {
  direction: "down" | "right";
  label?: string;
  tone?: "slate" | "emerald" | "rose";
}) {
  const strokeColor =
    tone === "emerald"
      ? "stroke-emerald-500 dark:stroke-emerald-400"
      : tone === "rose"
        ? "stroke-rose-500 dark:stroke-rose-400"
        : "stroke-slate-400 dark:stroke-slate-500";

  const labelStyle =
    tone === "emerald"
      ? "bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-300/80 dark:border-emerald-700/70"
      : tone === "rose"
        ? "bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-300/80 dark:border-rose-700/70"
        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700";

  if (direction === "right") {
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center">
          <svg width="26" height="12" viewBox="0 0 26 12" fill="none" aria-hidden="true">
            <line x1="0" y1="6" x2="20" y2="6" strokeWidth="1.75" className={strokeColor} />
            <path d="M16 2L22 6L16 10" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={strokeColor} />
          </svg>
        </div>
        {label && (
          <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${labelStyle}`}>
            {label}
          </span>
        )}
        <svg width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true">
          <line x1="0" y1="6" x2="14" y2="6" strokeWidth="1.75" className={strokeColor} />
          <path d="M10 2L16 6L10 10" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={strokeColor} />
        </svg>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center py-1">
      <svg width="14" height="22" viewBox="0 0 14 22" fill="none" aria-hidden="true">
        <line x1="7" y1="0" x2="7" y2="18" strokeWidth="1.75" className={strokeColor} />
        <path d="M3 14L7 20L11 14" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={strokeColor} />
      </svg>
      {label && (
        <span className={`my-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${labelStyle}`}>
          {label}
        </span>
      )}
      {label && (
        <svg width="14" height="16" viewBox="0 0 14 16" fill="none" aria-hidden="true">
          <line x1="7" y1="0" x2="7" y2="12" strokeWidth="1.75" className={strokeColor} />
          <path d="M3 8L7 14L11 8" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={strokeColor} />
        </svg>
      )}
    </div>
  );
}

export default function CapabilityDecisionFlow() {
  return (
    <div className="p-6 rounded-2xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/75 dark:bg-slate-950/70 shadow-xs">
      <div className="flex flex-col items-center">
        {/* Step 1 */}
        <div className="w-full max-w-sm px-4 py-3 rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xs text-center">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            1. MiniApp Requests N Scopes
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Marked Required or Optional
          </div>
        </div>

        <StraightArrow direction="down" />

        {/* Step 2 + Reject Branch */}
        <div className="w-full flex flex-col md:flex-row items-center justify-center gap-3">
          <div className="w-full max-w-sm px-4 py-3 rounded-xl border-2 border-amber-400/90 dark:border-amber-500/70 bg-amber-50/90 dark:bg-amber-950/30 shadow-xs text-center">
            <div className="text-xs font-bold text-amber-950 dark:text-amber-200">
              2. Required Scope Unsupported?
            </div>
            <div className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
              Checked against Host Allowlist
            </div>
          </div>

          <div className="hidden md:flex items-center">
            <StraightArrow direction="right" label="Yes" tone="rose" />
          </div>
          <div className="flex md:hidden">
            <StraightArrow direction="down" label="Yes" tone="rose" />
          </div>

          <div className="w-full md:w-auto min-w-[210px] px-4 py-3 rounded-xl border-2 border-rose-400/90 dark:border-rose-500/70 bg-rose-50/90 dark:bg-rose-950/30 shadow-xs text-center">
            <div className="text-xs font-bold text-rose-950 dark:text-rose-200">
              REJECT MiniApp
            </div>
            <div className="text-xs text-rose-700 dark:text-rose-300/90 mt-0.5">
              Missing required capability
            </div>
          </div>
        </div>

        {/* No Branch */}
        <StraightArrow direction="down" label="No" tone="emerald" />

        {/* Step 3 */}
        <div className="w-full max-w-sm px-4 py-3 rounded-xl border-2 border-emerald-400/90 dark:border-emerald-500/70 bg-emerald-50/90 dark:bg-emerald-950/30 shadow-xs text-center">
          <div className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
            3. Approved &amp; JIT Consent
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-300/90 mt-0.5">
            Supported exposed • Unsupported disabled
          </div>
        </div>
      </div>
    </div>
  );
}
