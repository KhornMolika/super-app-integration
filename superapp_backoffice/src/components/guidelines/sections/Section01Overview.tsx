"use client";

import React from "react";
import dynamic from "next/dynamic";
import { UserIcon, ShieldIcon } from "@/components/ui/Icons";
import type { IntegrationMethodTab } from "@/types";

const RuntimeMentalModelFlow = dynamic(
  () => import("@/components/guidelines/RuntimeMentalModelFlow"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[360px] w-full flex items-center justify-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-400">
        Loading Runtime Architecture Graph...
      </div>
    ),
  },
);

const QUICKSTART_BY_METHOD: Record<
  IntegrationMethodTab,
  {
    subtitle: string;
    step1Title: string;
    step1Desc: string;
    step2Desc: string;
    step3Desc: string;
    mentalDesc: string;
  }
> = {
  webview: {
    subtitle: "WebView MiniApp integration (React, Vue, Next.js, or HTML5) in 3 steps:",
    step1Title: "Install Web SDK & Verify Domain",
    step1Desc:
      "Install @fsasuperapp/miniapp-web-sdk and host /.well-known/superapp-miniapp-association.json on your HTTPS domain.",
    step2Desc:
      "Call FSASuperApp.ready() and use Staff Auth, QR Scanner, Location, or Biometrics through the JS bridge.",
    step3Desc:
      "Register in Backoffice. Automated security scans run, and once approved your WebView goes directly to Ready to Publish (no APK build needed).",
    mentalDesc:
      "Your HTTPS web app runs inside a sandboxed SuperApp WebView and communicates with host hardware and identity via JS postMessage.",
  },
  flutter: {
    subtitle: "Flutter Package integration (Dart module compiled into SuperApp) in 3 steps:",
    step1Title: "Add Flutter SDK & Export MiniAppEntry",
    step1Desc:
      "Add fsa_superapp_miniapp_flutter_sdk in pubspec.yaml and export your root MiniAppEntry widget from lib/<package_name>.dart.",
    step2Desc:
      "Connect capabilities via MethodChannel async APIs and verify package version compatibility against the SuperApp host.",
    step3Desc:
      "Upload .zip / .tar.gz or connect Git. After scan & approval, CI compiles a Test APK for Sandbox/device QA before publishing.",
    mentalDesc:
      "Your Flutter package is compiled into the SuperApp host shell and accesses native capabilities over Flutter MethodChannel.",
  },
  native: {
    subtitle: "Native SDK integration (Android .aar & iOS .xcframework) in 3 steps:",
    step1Title: "Implement Native Plugin Contract",
    step1Desc:
      "Build your Android .aar (FSAMiniAppNativePlugin) and iOS .xcframework (FSASuperAppMiniAppNativeProtocol) binaries.",
    step2Desc:
      "Request host capabilities through MiniAppNativeContext with graceful fallbacks via canIUse().",
    step3Desc:
      "Upload your native binaries in Backoffice. After security scan & approval, CI bundles a Test APK/build for QA before publishing.",
    mentalDesc:
      "Your compiled Android/iOS binary links into the SuperApp container and invokes host capabilities through the native plugin bridge.",
  },
  deeplink: {
    subtitle: "Deep Link integration (launching your standalone mobile app) in 3 steps:",
    step1Title: "Configure URI Scheme & Store Fallbacks",
    step1Desc:
      "Define your custom URI scheme (e.g. myapp://open), plus optional Android Package Name / Play Store URL, iOS Bundle ID / App Store URL, and HTTPS Web Fallback URL.",
    step2Desc:
      "No SDK required — simply handle the incoming custom URL scheme in your app's AndroidManifest.xml and iOS Info.plist.",
    step3Desc:
      "Register in Backoffice. Automated checks validate your URIs and move approved apps directly to Ready to Publish (no APK build needed).",
    mentalDesc:
      "The SuperApp launches your standalone installed app via its custom URL scheme, with automatic store or HTTPS web fallbacks.",
  },
};

export function Section01Overview({
  activeMethodTab = "webview",
}: {
  activeMethodTab?: IntegrationMethodTab;
}) {
  const copy = QUICKSTART_BY_METHOD[activeMethodTab] || QUICKSTART_BY_METHOD.webview;

  return (
    <div className="space-y-8 text-slate-600 dark:text-slate-300">
      {/* 3-Step Quickstart Timeline */}
      <div id="overview-quickstart" className="p-6 rounded-2xl bg-gradient-to-br from-slate-50 via-brand-50/35 to-slate-100/70 dark:from-slate-900/60 dark:via-brand-950/20 dark:to-slate-900/60 border border-slate-300/85 dark:border-slate-800 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.07)] dark:shadow-none scroll-mt-40">
        <h4 className="text-base font-bold text-slate-900 dark:text-white mb-2">
          MiniApp Integration in 3 Steps
        </h4>
        <p className="text-sm text-slate-500 mb-6">
          {copy.subtitle}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300/85 dark:border-slate-800 shadow-[0_3px_10px_-2px_rgba(15,23,42,0.1)] dark:shadow-none ring-1 ring-slate-900/[0.03] dark:ring-0 relative">
            <div className="w-7 h-7 rounded-full bg-brand-500 text-white font-bold text-xs flex items-center justify-center mb-3">
              1
            </div>
            <h5 className="font-bold text-slate-900 dark:text-white text-sm mb-1">
              {copy.step1Title}
            </h5>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {copy.step1Desc}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300/85 dark:border-slate-800 shadow-[0_3px_10px_-2px_rgba(15,23,42,0.1)] dark:shadow-none ring-1 ring-slate-900/[0.03] dark:ring-0 relative">
            <div className="w-7 h-7 rounded-full bg-indigo-500 text-white font-bold text-xs flex items-center justify-center mb-3">
              2
            </div>
            <h5 className="font-bold text-slate-900 dark:text-white text-sm mb-1">
              Connect Capabilities
            </h5>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {copy.step2Desc}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300/85 dark:border-slate-800 shadow-[0_3px_10px_-2px_rgba(15,23,42,0.1)] dark:shadow-none ring-1 ring-slate-900/[0.03] dark:ring-0 relative">
            <div className="w-7 h-7 rounded-full bg-emerald-500 text-white font-bold text-xs flex items-center justify-center mb-3">
              3
            </div>
            <h5 className="font-bold text-slate-900 dark:text-white text-sm mb-1">
              Register &amp; Automated Scan
            </h5>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {copy.step3Desc}
            </p>
          </div>
        </div>
      </div>

      {/* Mental Model Architecture Card */}
      <div id="overview-mental-model" className="p-6 rounded-2xl border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.11),0_2px_4px_-1px_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.03] dark:ring-white/[0.04] bg-white dark:bg-slate-900/75 space-y-3 scroll-mt-40">
        <h4 className="text-base font-bold text-slate-900 dark:text-white">
          Runtime Mental Model
        </h4>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          {copy.mentalDesc}
        </p>
        <RuntimeMentalModelFlow activeMethodTab={activeMethodTab} />
      </div>

      {/* Ecosystem Roles & Shared Responsibility */}
      <div id="overview-roles" className="scroll-mt-40">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-3">
          Shared Responsibility Model
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Role 1: MiniApp Developer */}
          <div className="p-5 rounded-xl bg-slate-100/80 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700/80 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <UserIcon />
                </div>
                <h4 className="font-bold text-slate-900 dark:text-white text-base">Your Team (MiniApp Developer)</h4>
              </div>
              <span className="px-2 py-0.5 text-xs font-semibold rounded bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                Build &amp; Maintain
              </span>
            </div>
            <ul className="text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
              <li>• Implement business UI, flows, and SuperApp SDK integration</li>
              <li>• Follow UI/UX safe-area insets and permission rules</li>
              <li>• Verify domain ownership or package compatibility before submitting</li>
              <li>• Test behavior in Sandbox / Test build before release</li>
            </ul>
          </div>

          {/* Role 2: Platform Review & Automated Verification */}
          <div className="p-5 rounded-xl bg-slate-100/80 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700/80 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <ShieldIcon />
                </div>
                <h4 className="font-bold text-slate-900 dark:text-white text-base">Platform Review &amp; Verification</h4>
              </div>
              <span className="px-2 py-0.5 text-xs font-semibold rounded bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                Trust &amp; Release
              </span>
            </div>
            <ul className="text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
              <li>• Runs automated security, dependency, and contract checks on submission</li>
              <li>• Reviews requested capabilities and compliance checklists</li>
              <li>• Provides Sandbox / test build verification prior to launch</li>
              <li>• Approves and promotes verified versions to the live SuperApp catalog</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
