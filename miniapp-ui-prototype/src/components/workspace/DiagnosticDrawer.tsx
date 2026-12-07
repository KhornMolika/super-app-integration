"use client";

import React from "react";
import { X, Terminal, Wrench, ShieldAlert, RefreshCw, CheckCircle2 } from "lucide-react";
import { Drawer } from "@/components/motion/drawer";
import { DiagnosticReport } from "@/lib/types";

export function DiagnosticDrawer({
  open,
  onClose,
  diagnostic,
  onRetryBuild,
}: {
  open: boolean;
  onClose: () => void;
  diagnostic?: DiagnosticReport;
  onRetryBuild?: () => void;
}) {
  if (!diagnostic) return null;

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => !next && onClose()}
      side="right"
      ariaLabel={diagnostic.title}
      className="w-full max-w-xl bg-[#FDFAF5] dark:bg-[#1B260E] border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col p-0"
    >
      <div className="px-6 py-4 hairline-b flex items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider text-rose-600 dark:text-rose-400">
            {diagnostic.category} · {diagnostic.owner}
          </span>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {diagnostic.title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div
        data-drawer-no-drag
        className="flex-1 overflow-y-auto px-6 py-5 divide-y divide-slate-200/80 dark:divide-slate-800"
      >
        <div className="pb-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            Accountability & Root Cause
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {diagnostic.rootCause}
          </p>
        </div>

        <div className="py-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            <Wrench className="w-4 h-4 text-accent-500" />
            Actionable Resolution
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {diagnostic.resolution}
          </p>
        </div>

        <div className="pt-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
            <Terminal className="w-4 h-4 text-slate-400" />
            Technical Console Diagnostic
          </div>
          <pre className="rounded-xl bg-slate-950 text-rose-300 p-4 text-xs font-mono leading-relaxed overflow-x-auto whitespace-pre-wrap">
            {diagnostic.consoleLog}
          </pre>
        </div>
      </div>

      <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-slate-900/60">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          Close
        </button>
        {onRetryBuild && (
          <button
            type="button"
            onClick={() => {
              onRetryBuild();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white"
          >
            {diagnostic.category === "SANDBOX" ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Testing Passed
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Test Build
              </>
            )}
          </button>
        )}
      </div>
    </Drawer>
  );
}
