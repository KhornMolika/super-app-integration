"use client";

import React from "react";
import { TagIcon, HashIcon } from "@/components/ui/Icons";
import type { IntegrationMethodTab } from "@/types";

const REQUIREMENTS_BY_METHOD: Record<
  IntegrationMethodTab,
  {
    idDesc: string;
    idExample: string;
    idHint: string;
    semverDesc: string;
    semverExample: string;
    semverHint: string;
    sandboxTitle: string;
    sandboxDesc: string;
    liveDesc: string;
  }
> = {
  webview: {
    idDesc:
      "Every WebView MiniApp receives an immutable App ID that must match the appId in your .well-known/superapp-miniapp-association.json file.",
    idExample: "com.fsa.hr_portal",
    idHint: "Domain-derived or auto-generated (miniapp_...); immutable after registration.",
    semverDesc:
      "Strict SemVer 2.0.0 is required for every version record tracked in Backoffice.",
    semverExample: "1.4.2",
    semverHint: "Info updates publish without scanning; URL/capability updates increment the version.",
    sandboxTitle: "Sandbox Preview (No Build Required)",
    sandboxDesc:
      "Verified directly in Backoffice Sandbox Preview or SuperApp test mode. WebView apps do not require an APK build — approved apps go straight to Ready to publish.",
    liveDesc:
      "Approved and published (App: Live, Version: Active), loading your verified HTTPS URL inside SuperApp.",
  },
  flutter: {
    idDesc:
      "Every Flutter MiniApp registers an immutable App ID alongside its lowercase Dart package name in pubspec.yaml.",
    idExample: "miniapp_hr_attendance_8f32a1",
    idHint: "Dart package name must use lowercase letters and underscores (e.g. hr_attendance).",
    semverDesc:
      "Strict SemVer 2.0.0 is required in pubspec.yaml and checked for compatibility with the SuperApp host.",
    semverExample: "1.4.2  (constraint: ^1.4.2)",
    semverHint: "Each update increments the version and preserves previous builds for rollback.",
    sandboxTitle: "Sandbox & Test Build (Compiled APK)",
    sandboxDesc:
      "CI compiles a SuperApp Test APK (Testing) so QA can verify your Flutter widget on real devices before Ready to publish.",
    liveDesc:
      "Approved and activated (App: Live, Version: Active), bundled into the official SuperApp release.",
  },
  native: {
    idDesc:
      "Every Native SDK MiniApp registers an immutable App ID paired with your Android package name and iOS module/bundle ID.",
    idExample: "com.fsa.enterprise.hr",
    idHint: "Immutable after registration; must match your Android AAR and iOS XCFramework entry plugin.",
    semverDesc:
      "Strict SemVer 2.0.0 is required for both Android .aar and iOS .xcframework release artifacts.",
    semverExample: "1.4.2",
    semverHint: "Duplicate artifact versions are rejected; new releases require an incremented version.",
    sandboxTitle: "Sandbox & Test Build (Compiled APK)",
    sandboxDesc:
      "CI bundles your native binaries into a SuperApp Test APK (Testing) for device QA before Ready to publish.",
    liveDesc:
      "Approved and activated (App: Live, Version: Active), shipped inside the official SuperApp release.",
  },
  deeplink: {
    idDesc:
      "Every Deep Link MiniApp registers an immutable App ID paired with your custom URI scheme and store identifiers.",
    idExample: "miniapp_external_hr_4b19c0",
    idHint: "Paired with your RFC 3986 URL scheme (e.g. fsahr://open) and Android/iOS app IDs.",
    semverDesc:
      "Strict SemVer 2.0.0 is required for tracking configuration revisions in Backoffice.",
    semverExample: "1.4.2",
    semverHint: "Updates to URL schemes, store links, or HTTPS fallbacks increment the version.",
    sandboxTitle: "Sandbox Preview (No Build Required)",
    sandboxDesc:
      "Verified via Backoffice Sandbox / SuperApp test launcher. Deep Link apps do not require an APK build — approved apps go straight to Ready to publish.",
    liveDesc:
      "Approved and published (App: Live, Version: Active), launching your standalone app from the SuperApp catalog.",
  },
};

export function Section02GeneralRequirements({
  activeMethodTab = "webview",
}: {
  activeMethodTab?: IntegrationMethodTab;
}) {
  const copy = REQUIREMENTS_BY_METHOD[activeMethodTab] || REQUIREMENTS_BY_METHOD.webview;

  return (
    <div className="space-y-6 text-base text-slate-600 dark:text-slate-300">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div id="req-identity" className="p-5 rounded-2xl border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.11),0_2px_4px_-1px_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.03] dark:ring-white/[0.04] bg-white dark:bg-slate-900/95 scroll-mt-40">
          <h5 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2 mb-2">
            <TagIcon /> MiniApp Identity
          </h5>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-3 leading-relaxed">
            {copy.idDesc}
          </p>
          <div className="bg-slate-950 text-slate-200 px-3.5 py-2.5 rounded-xl border border-slate-800 font-mono text-xs sm:text-sm">
            {copy.idExample}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5">
            {copy.idHint}
          </p>
        </div>

        <div id="req-semver" className="p-5 rounded-2xl border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.11),0_2px_4px_-1px_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.03] dark:ring-white/[0.04] bg-white dark:bg-slate-900/95 scroll-mt-40">
          <h5 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2 mb-2">
            <HashIcon /> Semantic Versioning
          </h5>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-3 leading-relaxed">
            {copy.semverDesc}
          </p>
          <div className="bg-slate-950 text-slate-200 px-3.5 py-2.5 rounded-xl border border-slate-800 font-mono text-xs sm:text-sm">
            {copy.semverExample}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5">
            {copy.semverHint}
          </p>
        </div>
      </div>

      <div id="req-environments" className="p-5 rounded-2xl border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.11),0_2px_4px_-1px_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.03] dark:ring-white/[0.04] bg-white dark:bg-slate-900/95 space-y-3 scroll-mt-40">
        <h5 className="font-semibold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
          Runtime Stages (Sandbox vs. Production)
        </h5>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <div className="p-4 rounded-xl bg-slate-100/85 dark:bg-slate-950/70 border border-slate-300/85 dark:border-slate-700/80">
            <span className="font-bold text-amber-600 dark:text-amber-400 block mb-1 text-xs uppercase tracking-wider">
              {copy.sandboxTitle}
            </span>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {copy.sandboxDesc}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-100/85 dark:bg-slate-950/70 border border-slate-300/85 dark:border-slate-700/80">
            <span className="font-bold text-emerald-600 dark:text-emerald-400 block mb-1 text-xs uppercase tracking-wider">
              Live Production
            </span>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {copy.liveDesc}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
