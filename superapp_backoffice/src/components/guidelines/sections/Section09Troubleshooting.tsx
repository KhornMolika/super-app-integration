"use client";

import React from "react";
import { IntegrationMethodTab } from "@/types";

interface RemedyItem {
  title: string;
  stageOrError: string;
  cause: string;
  fix: string;
}

const REMEDIES_BY_METHOD: Record<IntegrationMethodTab, RemedyItem[]> = {
  webview: [
    {
      title: "Production URL Blocked by SSRF Protection",
      stageOrError: 'ssrf — "Domain resolves to restricted address (SSRF protection enforced)"',
      cause:
        "In PROD mode, your WebView URL resolves to localhost, 127.0.0.1, or a private RFC 1918 subnet (10.x.x.x, 192.168.x.x), or uses HTTP instead of HTTPS.",
      fix: "Host your WebView app on a publicly reachable HTTPS domain with a valid TLS certificate (localhost/HTTP are only allowed in DEV).",
    },
    {
      title: "Domain Ownership Verification Failed",
      stageOrError: 'appId / verificationToken mismatch in "/.well-known/superapp-miniapp-association.json"',
      cause:
        "The association endpoint returned HTML (e.g. SPA index.html fallback), a non-200 status, or an appId / verificationToken that does not match Backoffice.",
      fix: "Generate the JSON file in Settings → Developer Tokens → Domain Pre-Verification and serve it as static application/json at /.well-known/superapp-miniapp-association.json.",
    },
    {
      title: "Security Header or DAST Audit Failed",
      stageOrError: "validationStatus = FAILED (domain_tls_audit / csp_headers_audit / dast_zap)",
      cause:
        "The target web server is missing Content-Security-Policy headers, has weak TLS configuration, or flagged a Critical/High finding during OWASP ZAP scanning.",
      fix: "Add strict CSP & frame-ancestors headers, verify valid HTTPS/TLS, resolve any ZAP findings shown in the scan log, and resubmit.",
    },
  ],
  flutter: [
    {
      title: "Flutter SDK or Host Dependency Conflict",
      stageOrError: "buildStatus = FAILED (dependency_scan / pubspec compatibility)",
      cause:
        "pubspec.yaml specifies a Dart/Flutter SDK constraint or package version that conflicts with the host SuperApp packages.",
      fix: 'Align your pubspec.yaml SDK constraint (e.g. sdk: ">=3.2.0 <4.0.0") and match host dependency versions using the pre-check tool in the Integration tab.',
    },
    {
      title: "Entry Widget Not Found in Main Library",
      stageOrError: 'Entry widget "<WidgetName>" was not found in lib/<package_name>.dart',
      cause:
        "The Entry Widget configured in Backoffice (defaults to MiniAppEntry) is missing or not exported from lib/<package_name>.dart.",
      fix: "Export your root Widget class from lib/<package_name>.dart and enter its exact class name in the Entry Widget field.",
    },
    {
      title: "Hardcoded Secret or SAST Finding Detected",
      stageOrError: "validationStatus = FAILED (secret_scan / sast)",
      cause:
        "Gitleaks detected an API key, credential, or private token in your Git history or archive, or Semgrep flagged an unsafe Dart pattern.",
      fix: "Remove the secret from code and Git history, rotate the credential, and read runtime tokens via appCtx.auth instead.",
    },
  ],
  native: [
    {
      title: "Native Entry Class or Protocol Not Detected",
      stageOrError: "No class implementing FSAMiniAppNativeEntry (Android) / FSAMiniAppNativeProtocol (iOS)",
      cause:
        "Your Android .aar does not expose a Kotlin object implementing FSAMiniAppNativeEntry, or your iOS .xcframework lacks an @objc class conforming to FSAMiniAppNativeProtocol.",
      fix: "Implement the required entry contract, rebuild your .aar / .xcframework, re-upload it, and select the auto-detected androidObjectName / iosTypeName.",
    },
    {
      title: "Invalid iOS Framework Archive Structure",
      stageOrError: "Artifact scan failed for iOS .zip upload",
      cause:
        "The uploaded .zip archive does not contain a valid compiled .xcframework or .framework bundle with Info.plist.",
      fix: "Zip the compiled .xcframework directory directly and re-upload it in the Native SDK Integration form.",
    },
    {
      title: "Secret or Static Security Gate Failed",
      stageOrError: "validationStatus = FAILED (secret_scan / sast / license_compliance)",
      cause:
        "Automated scanning detected embedded secrets, disallowed native calls, or an incompatible third-party license.",
      fix: "Remove any hardcoded secrets from the binary/resources, retrieve auth tokens via MiniAppNativeContext, and review the scan log in Backoffice.",
    },
  ],
  deeplink: [
    {
      title: "Reserved or Invalid Custom URL Scheme",
      stageOrError: "Scheme is a reserved protocol or violates RFC 3986",
      cause:
        "urlScheme uses a reserved scheme (http, https, file, javascript, data, intent) or is missing '://'.",
      fix: "Enter a custom app scheme with '://' (e.g. fsahr://open) that matches your Android intent-filter and iOS CFBundleURLSchemes.",
    },
    {
      title: "Store or Web Fallback URL Must Use HTTPS",
      stageOrError: "Fallback link must enforce secure HTTPS transport (https://)",
      cause:
        "playStoreUrl, appStoreUrl, or webFallbackUrl uses http:// instead of https://, or points to a private/unreachable host.",
      fix: "Update all fallback URLs to start with https:// and point to publicly reachable store or web URLs.",
    },
    {
      title: "External App Does Not Open on Device",
      stageOrError: "OS cannot resolve urlScheme; falls back to Store or Web URL",
      cause:
        "The urlScheme saved in Backoffice does not match the scheme/host declared in the installed mobile app's AndroidManifest.xml or Info.plist.",
      fix: "Verify the exact scheme and host in AndroidManifest.xml (<intent-filter>) and Info.plist (CFBundleURLSchemes) match Backoffice.",
    },
  ],
};

export function Section09Troubleshooting({
  activeMethodTab = "webview",
}: {
  activeMethodTab?: IntegrationMethodTab;
}) {
  const issues =
    REMEDIES_BY_METHOD[activeMethodTab] || REMEDIES_BY_METHOD.webview;

  return (
    <div className="space-y-3.5 text-base text-slate-600 dark:text-slate-300">
      {issues.map((item) => (
        <div
          key={item.title}
          className="p-5 rounded-xl border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.11),0_2px_4px_-1px_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.03] dark:ring-white/[0.04] bg-white dark:bg-slate-900/60 space-y-2.5"
        >
          <div className="space-y-1">
            <h5 className="font-bold text-sm text-slate-900 dark:text-white">
              {item.title}
            </h5>
            <div className="inline-block px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/60 font-mono text-xs text-rose-700 dark:text-rose-300">
              {item.stageOrError}
            </div>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <span className="font-semibold text-slate-900 dark:text-white">Cause: </span>
            {item.cause}
          </p>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">How to Fix: </span>
            {item.fix}
          </p>
        </div>
      ))}
    </div>
  );
}
