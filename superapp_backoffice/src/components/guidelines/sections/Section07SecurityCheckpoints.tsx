"use client";

import React from "react";
import { IntegrationMethodTab } from "@/types";

interface StageItem {
  key: string;
  name: string;
  desc: string;
}

const STAGES_BY_METHOD: Record<
  IntegrationMethodTab,
  { intro: string; stages: StageItem[] }
> = {
  webview: {
    intro:
      "WebView submissions run 5 default automated validation stages while in PENDING_REVIEW:",
    stages: [
      {
        key: "ssrf",
        name: "SSRF Protection",
        desc: "Blocks private/RFC 1918 IP resolution and restricted internal hosts in PROD.",
      },
      {
        key: "domain_tls_audit",
        name: "Domain & TLS Audit",
        desc: "Verifies HTTPS transport and /.well-known/superapp-miniapp-association.json ownership.",
      },
      {
        key: "csp_headers_audit",
        name: "CSP Headers Audit",
        desc: "Checks Content-Security-Policy and framing headers on the target origin.",
      },
      {
        key: "dast_zap",
        name: "Dynamic Web Probe",
        desc: "Probes endpoints for common web misconfigurations, XSS, and open redirects.",
      },
      {
        key: "capability_gate",
        name: "Capability Gate",
        desc: "Validates requested capability scopes against SuperApp allowlists and risk tiers.",
      },
    ],
  },
  flutter: {
    intro:
      "Flutter Git repositories and .zip/.tar.gz archives run 6 default validation stages before test APK compilation:",
    stages: [
      {
        key: "secret_scan",
        name: "Secret Scan",
        desc: "Detects hardcoded API keys, credentials, and JWT private secrets in Dart source and assets.",
      },
      {
        key: "sast",
        name: "Static Analysis (SAST)",
        desc: "Enforces sandbox rules and flags unsafe Dart/platform patterns before host bundling.",
      },
      {
        key: "dependency_scan",
        name: "Dependency Audit",
        desc: "Audits pubspec.yaml dependencies for known vulnerabilities and host SDK compatibility.",
      },
      {
        key: "capability_gate",
        name: "Capability Gate",
        desc: "Ensures declared capabilities match SuperApp host support and approval rules.",
      },
      {
        key: "sbom",
        name: "CycloneDX SBOM",
        desc: "Generates a software bill of materials inventorying package dependencies.",
      },
      {
        key: "license_compliance",
        name: "License Compliance",
        desc: "Checks open-source package licenses for enterprise distribution compatibility.",
      },
    ],
  },
  native: {
    intro:
      "Native SDK binaries (.aar and .xcframework) run 7 default validation stages plus entry-contract inspection:",
    stages: [
      {
        key: "secret_scan",
        name: "Secret Scan",
        desc: "Scans native binaries, symbols, and metadata for embedded API secrets or keys.",
      },
      {
        key: "sast",
        name: "Static Analysis (SAST)",
        desc: "Checks native manifest/bytecode rules and verifies FSAMiniAppNativeEntry / FSAMiniAppNativeProtocol.",
      },
      {
        key: "dependency_scan",
        name: "Dependency Audit",
        desc: "Audits Gradle / CocoaPods dependency metadata for known CVEs.",
      },
      {
        key: "capability_gate",
        name: "Capability Gate",
        desc: "Validates requested native device capabilities against host allowlists.",
      },
      {
        key: "malware_scan",
        name: "Malware & Signature Scan",
        desc: "Inspects compiled binaries for suspicious native execution patterns and signatures.",
      },
      {
        key: "sbom",
        name: "CycloneDX SBOM",
        desc: "Generates a cryptographic bill of materials for native archive dependencies.",
      },
      {
        key: "license_compliance",
        name: "License Compliance",
        desc: "Validates third-party binary licenses against SuperApp distribution policy.",
      },
    ],
  },
  deeplink: {
    intro:
      "Deep Link apps run 4 default validation stages focused on URI safety, store links, and capability declarations:",
    stages: [
      {
        key: "scheme_audit",
        name: "URL Scheme Audit",
        desc: "Validates RFC 3986 custom schemes and rejects reserved protocols (http, https, file, intent).",
      },
      {
        key: "secret_scan",
        name: "Secret Scan",
        desc: "Checks registration metadata and URI parameters for accidentally embedded secrets or tokens.",
      },
      {
        key: "store_url_audit",
        name: "Store & Fallback URL Audit",
        desc: "Enforces HTTPS on official Google Play / Apple App Store links and webFallbackUrl.",
      },
      {
        key: "capability_gate",
        name: "Capability Gate",
        desc: "Validates declared capabilities and marketplace metadata before approval.",
      },
    ],
  },
};

export function Section07SecurityCheckpoints({
  activeMethodTab = "webview",
}: {
  activeMethodTab?: IntegrationMethodTab;
}) {
  const { intro, stages } =
    STAGES_BY_METHOD[activeMethodTab] || STAGES_BY_METHOD.webview;

  return (
    <div className="space-y-6 text-base text-slate-600 dark:text-slate-300">
      <p className="leading-relaxed">
        {intro} Submissions failing Critical or High severity checks set{" "}
        <code className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 font-mono text-xs">
          validationStatus = FAILED
        </code>{" "}
        with remediation details before review approval.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {stages.map((stage, index) => (
          <div
            key={stage.key}
            className="p-4 rounded-xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/75 shadow-xs flex flex-col justify-between gap-2.5"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-bold text-slate-400 dark:text-slate-500">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <code className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-300/80 dark:border-slate-700 font-mono text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                  {stage.key}
                </code>
              </div>
              <h5 className="font-bold text-slate-900 dark:text-white text-sm">
                {stage.name}
              </h5>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {stage.desc}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
