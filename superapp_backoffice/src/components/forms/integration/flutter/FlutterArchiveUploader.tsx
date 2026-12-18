"use client";

import React, { useState } from "react";
import { CheckIcon } from "@/components/ui/Icons";
import { copyText } from "@/lib/clipboard";

export interface FlutterArchiveUploaderProps {
  isUploading: boolean;
  archiveUploadSuccess: any;
  archiveUploadError: string | null;
  error?: string;
  onFileSelected: (e: React.ChangeEvent<HTMLInputElement>) => void;
  isEditable?: boolean;
  existingFilename?: string;
  existingChecksum?: string;
  existingSize?: number;
  sdkWarning?: string | null;
}

function checkClientDartSdkCompatibility(sdkConstraint?: string, platformDartVersion = '3.12.0'): string | null {
  if (!sdkConstraint || typeof sdkConstraint !== 'string') return null;
  const trimmed = sdkConstraint.trim();
  const m = trimmed.match(/[\^>=]?\s*(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  const major = parseInt(m[1], 10);
  const minor = parseInt(m[2], 10);
  const patch = m[3] ? parseInt(m[3], 10) : 0;
  const [pMajor, pMinor, pPatch] = platformDartVersion.split('.').map((v) => parseInt(v, 10) || 0);
  const isHigher =
    major > pMajor ||
    (major === pMajor && minor > pMinor) ||
    (major === pMajor && minor === pMinor && patch > pPatch);
  if (isHigher) {
    return `Your package requires Dart SDK ${trimmed}, but the SuperApp platform currently runs on Dart ${platformDartVersion}. Please update your environment constraint to '>=3.0.0 <4.0.0' to ensure compatibility.`;
  }
  return null;
}

function Command({ label, cmd }: { label: string; cmd: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
        <button
          type="button"
          onClick={() => {
            copyText(cmd);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-lg bg-slate-950 p-2.5 font-mono text-xs text-slate-100">{cmd}</pre>
    </div>
  );
}

/** Pick the package archive; shows what the inspection found. */
export default function FlutterArchiveUploader({
  isUploading,
  archiveUploadSuccess,
  archiveUploadError,
  error,
  onFileSelected,
  isEditable = true,
  existingFilename,
  existingChecksum,
  existingSize,
  sdkWarning: propSdkWarning,
}: FlutterArchiveUploaderProps) {
  const [showHelp, setShowHelp] = useState(false);

  const base =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_BACKOFFICE_URL ||
    (typeof window !== "undefined" ? window.location.origin : "");

  const hasArchive = Boolean(archiveUploadSuccess || existingFilename || existingChecksum);
  const filename = archiveUploadSuccess?.filename || existingFilename || "package.zip";
  const sha = (archiveUploadSuccess?.sha256 || existingChecksum || "").substring(0, 12);
  const size = archiveUploadSuccess?.size || existingSize;
  const perms: any[] = archiveUploadSuccess?.detectedPermissions || [];

  const sdkWarning =
    archiveUploadSuccess?.sdkWarning ||
    archiveUploadSuccess?.pubspec?.sdkWarning ||
    checkClientDartSdkCompatibility(archiveUploadSuccess?.pubspec?.environment?.sdk) ||
    propSdkWarning;

  const displayError = archiveUploadError || error;

  return (
    <section
      className={`rounded-2xl border bg-white dark:bg-slate-900/40 p-5 space-y-3 transition-colors ${
        !isUploading && displayError
          ? "border-rose-400 dark:border-rose-700 ring-1 ring-rose-500/20"
          : "border-slate-200/80 dark:border-slate-800"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Package file <span className="text-rose-500">*</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            .zip or .tar.gz with pubspec.yaml at the top.{" "}
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              aria-expanded={showHelp}
              className="font-medium text-slate-700 dark:text-slate-300 underline-offset-2 hover:underline"
            >
              {showHelp ? "Hide how to pack it" : "How to pack it"}
            </button>
          </p>
        </div>
        <label
          className={`h-9 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 ${
            isUploading || !isEditable
              ? "bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700/80 cursor-not-allowed"
              : hasArchive
                ? "border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                : "bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
          }`}
        >
          {isUploading ? "Checking..." : hasArchive ? "Replace file" : "Choose file"}
          <input
            type="file"
            accept=".zip,.tar.gz,.tgz,.tar"
            onChange={onFileSelected}
            disabled={isUploading || !isEditable}
            className="sr-only"
          />
        </label>
      </div>

      {isUploading && (
        <div
          role="status"
          aria-live="polite"
          className="pt-2 space-y-2 animate-in fade-in duration-150"
        >
          <div className="flex items-center gap-2.5">
            <svg className="w-4 h-4 animate-spin text-brand-500 shrink-0" fill="none" viewBox="0 0 24 24" aria-hidden="true">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Inspecting package archive...
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verifying pubspec.yaml, computing SHA-256 checksum, and scanning declared capabilities.
              </p>
            </div>
          </div>
          <div className="h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full w-full rounded-full bg-brand-500/70 animate-pulse" />
          </div>
        </div>
      )}

      {showHelp && (
        <div className="space-y-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 p-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Run one of these in your package folder. It removes build files and makes the .zip.
          </p>
          <Command label="macOS, Linux, Git Bash" cmd={`curl -sSL ${base}/tools/pack-miniapp.sh | bash`} />
          <Command label="Windows PowerShell" cmd={`irm ${base}/tools/pack-miniapp.ps1 | iex`} />
        </div>
      )}

      {!isUploading && displayError && (
        <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
          {displayError}
        </p>
      )}

      {!isUploading && hasArchive && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 min-w-0">
            <CheckIcon className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
            <span className="font-mono truncate">{filename}</span>
          </p>
          <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
            {[
              ["Size", size ? `${(size / 1024).toFixed(1)} KB` : ""],
              ["SHA-256", sha ? `${sha}...` : ""],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="flex items-center gap-1.5 min-w-0">
                  <dt className="text-slate-500 dark:text-slate-400">{k}:</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 truncate">{v}</dd>
                </div>
              ))}
          </dl>
          {perms.length > 0 && (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Uses: {perms.map((p) => (typeof p === "string" ? p : p.type || p.name)).join(", ")}
            </p>
          )}
        </div>
      )}

      {sdkWarning && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/40 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5 animate-in fade-in duration-200">
          <span className="text-base shrink-0 select-none">⚠️</span>
          <div className="flex-1 space-y-1 min-w-0">
            <div className="font-bold text-amber-950 dark:text-amber-100 flex items-center gap-1.5 flex-wrap">
              <span>Dart SDK Runtime Compatibility Notice</span>
              <span className="text-xs px-1.5 py-0.5 rounded font-mono font-bold bg-amber-200/70 dark:bg-amber-900 text-amber-900 dark:text-amber-200">
                SuperApp Platform: Dart 3.12.0
              </span>
            </div>
            <div className="leading-relaxed font-medium">{sdkWarning}</div>
          </div>
        </div>
      )}
    </section>
  );
}
