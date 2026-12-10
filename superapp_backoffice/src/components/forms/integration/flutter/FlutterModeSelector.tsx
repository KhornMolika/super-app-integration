"use client";

import React from "react";
import { PackageIcon, GlobeIcon, CheckIcon } from "@/components/ui/Icons";

export type FlutterIntegrationMode = "artifact" | "git";

export interface FlutterModeSelectorProps {
  mode: FlutterIntegrationMode;
  onSelectMode: (mode: FlutterIntegrationMode) => void;
  disabled?: boolean;
}

export default function FlutterModeSelector({
  mode,
  onSelectMode,
  disabled = false,
}: FlutterModeSelectorProps) {
  const options = [
    {
      id: "artifact" as FlutterIntegrationMode,
      title: "Upload package archive",
      description: "Upload a .zip or .tar.gz file directly.",
      icon: PackageIcon,
    },
    {
      id: "git" as FlutterIntegrationMode,
      title: "Connect Git repository",
      description: "Link a GitHub or GitLab repository.",
      icon: GlobeIcon,
    },
  ];

  return (
    <fieldset>
      <legend className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
        Package source <span className="text-rose-500">*</span>
      </legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {options.map((opt) => {
          const isSelected = mode === opt.id;
          const Icon = opt.icon;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => onSelectMode(opt.id)}
              className={`relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all ${
                isSelected
                  ? "border-brand-500 bg-brand-50/70 dark:bg-brand-500/15 ring-1 ring-brand-500 shadow-sm"
                  : "border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700"
              } ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
            >
              <span
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                  isSelected
                    ? "bg-brand-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                }`}
              >
                <Icon className="w-5 h-5" />
              </span>
              <span className="min-w-0 flex-1 pr-6">
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {opt.title}
                </span>
                <span className="block mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {opt.description}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 border transition-colors ${
                  isSelected
                    ? "bg-brand-600 border-brand-600 text-white"
                    : "border-slate-300 dark:border-slate-600 bg-transparent"
                }`}
              >
                {isSelected && <CheckIcon className="w-3 h-3" />}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
