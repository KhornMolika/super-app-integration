"use client";

import React from "react";
import {
  GlobeIcon,
  PackageIcon,
  WrenchIcon,
  LinkIcon,
  TagIcon,
  FolderIcon,
  CheckCircleIcon,
  KeyIcon,
} from "@/components/ui/Icons";
import { IntegrationMethodTab } from "@/types";

interface Section03MethodsProps {
  activeMethodTab: IntegrationMethodTab;
  setActiveMethodTab: (tab: IntegrationMethodTab) => void;
}

const INLINE_CODE =
  "px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-xs";

function MethodCodeBlock({
  label,
  code,
}: {
  label: string;
  code: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
      <div className="px-3.5 py-2 border-b border-slate-800/80 bg-slate-900/70 text-[11px] font-mono font-semibold text-slate-400">
        {label}
      </div>
      <pre className="p-3.5 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Section04Cta({ label }: { label: string }) {
  return (
    <div className="pt-2 flex justify-end">
      <a
        href="#sdk-contract"
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-600 dark:text-brand-400 font-bold text-xs border border-brand-200 dark:border-brand-800 transition shadow-xs"
      >
        <span>{label}</span>
        <span>&rarr;</span>
      </a>
    </div>
  );
}

export function Section03Methods({
  activeMethodTab,
}: Section03MethodsProps) {
  return (
    <div className="space-y-6 text-base text-slate-600 dark:text-slate-300">
      {/* Method 1: WebView */}
      {activeMethodTab === "webview" && (
        <div id="webview-spec" className="space-y-6 scroll-mt-24">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
            <h5 className="text-lg font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <GlobeIcon /> WebView MiniApp Integration
            </h5>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Embeds your HTTPS web application inside an isolated SuperApp WebView container using the JavaScript Bridge (<code className={INLINE_CODE}>@fsasuperapp/miniapp-web-sdk</code> or CDN script). WebView apps require <strong>no APK build</strong> and ship UI updates instantaneously from your web origin.
            </p>
          </div>

          {/* Dedicated Domain Verification Section */}
          <section
            id="domain-verification"
            className="scroll-mt-28 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <h5 className="text-base font-bold text-slate-900 dark:text-white">
                  Mandatory Domain Ownership Verification
                </h5>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  WebView MiniApps must prove domain ownership before review submission.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-brand-500/10 text-brand-600 dark:text-brand-400 border border-brand-500/20 shrink-0">
                Automated Pre-flight Gate
              </span>
            </div>

            <div className="space-y-3 text-sm">
              <strong className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <TagIcon className="w-4 h-4 text-brand-500" />
                Host Association File (
                <code className={INLINE_CODE}>
                  /.well-known/superapp-miniapp-association.json
                </code>
                )
              </strong>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Your production URL must use <strong>HTTPS</strong> and be publicly reachable (private IPs and localhost are blocked by SSRF checks in production). Serve a static JSON file at{" "}
                <code className={INLINE_CODE}>
                  https://yourdomain.com/.well-known/superapp-miniapp-association.json
                </code>{" "}
                — you can generate, download, and verify it in{" "}
                <strong>Settings → Developer Tokens → Domain Pre-Verification</strong>.
              </p>
              <MethodCodeBlock
                label="JSON — /.well-known/superapp-miniapp-association.json"
                code={`{
  "appId": "com.fsa.your_miniapp",
  "verificationToken": "tok_live_...",
  "allowedDomains": ["miniapp.yourdomain.com"],
  "capabilities": ["Location", "Camera"]
}`}
              />
            </div>
          </section>

          <Section04Cta label="Continue to WebView SDK & Codebase Setup (Section 04)" />
        </div>
      )}

      {/* Method 2: Flutter Package */}
      {activeMethodTab === "flutter" && (
        <div id="flutter-spec" className="space-y-6 scroll-mt-24">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
            <h5 className="text-lg font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <PackageIcon /> Flutter Package Integration (Git &amp; Archive)
            </h5>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Deliver your MiniApp as a modular Flutter Dart package. After approval, the CI pipeline compiles your module into a SuperApp Test APK (<code className={INLINE_CODE}>Testing</code>) for device verification. Choose either <strong>Source Code (Git)</strong> or a <strong>Package Archive (.zip / .tar.gz)</strong>.
            </p>
          </div>

          {/* Delivery Options Grid */}
          <div
            id="flutter-delivery"
            className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs scroll-mt-28"
          >
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold">
                  <FolderIcon />
                </span>
                <div>
                  <strong className="text-sm font-bold text-slate-900 dark:text-white block">
                    Option A: Source Code (Git)
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Continuous Integration via automated Git clone
                  </span>
                </div>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Provide your Git repository URL and branch. The CI/CD engine clones the source, runs SAST / Semgrep scans, and compiles the package into the host SuperApp.
              </p>
              <ul className="space-y-1.5 list-disc pl-4 text-slate-600 dark:text-slate-400">
                <li>Private repositories authenticate via SSH Deploy Keys (ED25519)</li>
                <li>
                  Monorepo subpath resolution via <code className={INLINE_CODE}>gitPath</code>
                </li>
                <li>Automated dependency compatibility and vulnerability checks</li>
              </ul>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
                  <PackageIcon />
                </span>
                <div>
                  <strong className="text-sm font-bold text-slate-900 dark:text-white block">
                    Option B: Package Archive (.zip / .tar.gz)
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Pre-packaged standalone Dart package archive
                  </span>
                </div>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Upload a sanitized <code className={INLINE_CODE}>.zip</code> or{" "}
                <code className={INLINE_CODE}>.tar.gz</code> (<code className={INLINE_CODE}>.tgz</code>) archive containing your Flutter module source code and{" "}
                <code className={INLINE_CODE}>pubspec.yaml</code>.
              </p>
              <ul className="space-y-1.5 list-disc pl-4 text-slate-600 dark:text-slate-400">
                <li>Live dependency compatibility check against SuperApp host packages</li>
                <li>
                  Upload sanitization strips <code className={INLINE_CODE}>.git</code> and build artifacts
                </li>
                <li>SHA-256 integrity checksum recorded on upload</li>
              </ul>
            </div>
          </div>

          {/* Pubspec Standards & Code Contracts */}
          <div
            id="flutter-pubspec"
            className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 space-y-4 scroll-mt-28"
          >
            <h5 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircleIcon className="w-5 h-5 text-emerald-500" />
              <span>Flutter Package Structure &amp; Pubspec Contract</span>
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <strong className="text-slate-800 dark:text-slate-200 block">
                  1. Canonical Package Name
                </strong>
                <span className="text-slate-500 dark:text-slate-400">
                  Lowercase snake_case matching <code className={INLINE_CODE}>pubspec.yaml</code> (e.g.{" "}
                  <code className={INLINE_CODE}>my_transit_miniapp</code>).
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <strong className="text-slate-800 dark:text-slate-200 block">
                  2. Root Export &amp; Entry Widget
                </strong>
                <span className="text-slate-500 dark:text-slate-400">
                  Export your root widget (defaults to{" "}
                  <code className={INLINE_CODE}>MiniAppEntry</code>) from{" "}
                  <code className={INLINE_CODE}>lib/&lt;package_name&gt;.dart</code>.
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <strong className="text-slate-800 dark:text-slate-200 block">
                  3. Modular State Scoping
                </strong>
                <span className="text-slate-500 dark:text-slate-400">
                  Scope state management (Riverpod/Bloc) locally; avoid overriding host singletons.
                </span>
              </div>
            </div>
          </div>

          <Section04Cta label="Continue to Flutter SDK & Codebase Setup (Section 04)" />
        </div>
      )}

      {/* Method 3: Native SDK (Kotlin / Swift) */}
      {activeMethodTab === "native" && (
        <div id="native-spec" className="space-y-6 scroll-mt-24">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
            <h5 className="text-lg font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <WrenchIcon /> Native SDK Integration (Kotlin / Swift)
            </h5>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Deliver compiled native binaries for high-performance graphics, hardware drivers, or existing native modules. Conforming binaries (<code className={INLINE_CODE}>FSAMiniAppNativeEntry</code> on Android and <code className={INLINE_CODE}>FSAMiniAppNativeProtocol</code> on iOS) are bundled into a SuperApp Test APK (<code className={INLINE_CODE}>Testing</code>) after approval.
            </p>
          </div>

          {/* Native Binaries Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div
              id="native-android"
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 space-y-3 scroll-mt-28"
            >
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
                  AAR
                </span>
                <div>
                  <strong className="text-sm font-bold text-slate-900 dark:text-white block">
                    Android: AAR Library (<code className={INLINE_CODE}>.aar</code>)
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Compiled Kotlin / Java Android Archive
                  </span>
                </div>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Upload your <code className={INLINE_CODE}>.aar</code> binary and specify <code className={INLINE_CODE}>androidPackageName</code> (e.g. <code className={INLINE_CODE}>com.fsa.enterprise.hr</code>) and <code className={INLINE_CODE}>androidObjectName</code> (auto-detected from the AAR when available).
              </p>
              <MethodCodeBlock
                label="Kotlin — FSAMiniAppNativeEntry"
                code={`object MiniAppEntry : FSAMiniAppNativeEntry {
  override fun initialize(context: Context, appCtx: MiniAppNativeContext) { ... }
  override fun present(activity: Activity, payload: Map<String, Any?>) { ... }
}`}
              />
            </div>

            <div
              id="native-ios"
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 space-y-3 scroll-mt-28"
            >
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold">
                  ZIP
                </span>
                <div>
                  <strong className="text-sm font-bold text-slate-900 dark:text-white block">
                    iOS: Framework (<code className={INLINE_CODE}>.xcframework</code> / <code className={INLINE_CODE}>.zip</code>)
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Compiled Swift / Objective-C Binary Framework
                  </span>
                </div>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Upload a <code className={INLINE_CODE}>.zip</code> containing your compiled <code className={INLINE_CODE}>.xcframework</code> or <code className={INLINE_CODE}>.framework</code>, and specify <code className={INLINE_CODE}>iosModuleName</code> and <code className={INLINE_CODE}>iosTypeName</code>.
              </p>
              <MethodCodeBlock
                label="Swift — FSAMiniAppNativeProtocol"
                code={`@objc public class MiniAppEntry: NSObject, FSAMiniAppNativeProtocol {
  public static func initialize(with context: MiniAppNativeContext) { ... }
  public static func present(from controller: UIViewController) { ... }
}`}
              />
            </div>
          </div>

          <Section04Cta label="Continue to Native SDK & Codebase Setup (Section 04)" />
        </div>
      )}

      {/* Method 4: Deep Link */}
      {activeMethodTab === "deeplink" && (
        <div id="deeplink-spec" className="space-y-6 scroll-mt-24">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
            <h5 className="text-lg font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <LinkIcon /> Deep Link Integration Protocol
            </h5>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Uses SuperApp as a discovery launcher to hand off users to a standalone mobile app already installed on the device via Custom URL Schemes, with automatic Play Store, App Store, or HTTPS web fallbacks. Deep Link apps require <strong>no APK build</strong>. Partner apps can optionally install <code className={INLINE_CODE}>@fsasuperapp/miniapp-deeplink-sdk</code> to parse incoming SuperApp launch parameters and build return callbacks (<code className={INLINE_CODE}>fsasuperapp://miniapp/callback</code>).
            </p>
          </div>

          <div
            id="deeplink-params"
            className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 space-y-4 scroll-mt-28"
          >
            <h5 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyIcon className="w-4 h-4 text-brand-500" />
              <span>Configuration Parameters (Both / Android Only / iOS Only)</span>
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <strong className="text-slate-800 dark:text-slate-200 block">
                  1. URL Scheme (Required)
                </strong>
                <span className="text-slate-500 dark:text-slate-400">
                  RFC 3986 custom URI including <code className={INLINE_CODE}>://</code> (e.g.{" "}
                  <code className={INLINE_CODE}>fsahr://attendance</code>). Reserved schemes like{" "}
                  <code className={INLINE_CODE}>http</code>/<code className={INLINE_CODE}>https</code> are rejected.
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <strong className="text-slate-800 dark:text-slate-200 block">
                  2. Web Fallback URL (Optional, HTTPS)
                </strong>
                <span className="text-slate-500 dark:text-slate-400">
                  Must start with <code className={INLINE_CODE}>https://</code>; opened when the target mobile app is not installed.
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <strong className="text-slate-800 dark:text-slate-200 block">
                  3. Android Package Name &amp; Play Store URL
                </strong>
                <span className="text-slate-500 dark:text-slate-400">
                  Android application ID (e.g. <code className={INLINE_CODE}>com.example.app</code>) and HTTPS Google Play fallback link.
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <strong className="text-slate-800 dark:text-slate-200 block">
                  4. iOS Bundle ID &amp; App Store URL
                </strong>
                <span className="text-slate-500 dark:text-slate-400">
                  Apple Bundle ID and HTTPS App Store URL for installation fallback on iOS.
                </span>
              </div>
            </div>
          </div>

          <Section04Cta label="Continue to Deep Link Setup & Launch Behavior (Section 04)" />
        </div>
      )}
    </div>
  );
}
