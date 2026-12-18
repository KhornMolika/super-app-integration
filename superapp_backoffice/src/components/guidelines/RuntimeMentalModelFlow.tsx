"use client";

import React from "react";
import { ShieldCheck, Layers, Cpu, Smartphone } from "lucide-react";
import type { IntegrationMethodTab } from "@/types";

function StraightArrow({ className = "text-slate-400" }: { className?: string }) {
  return (
    <svg
      width="16"
      height="26"
      viewBox="0 0 16 26"
      fill="none"
      className={`block shrink-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <line x1="8" y1="1.5" x2="8" y2="20" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M3.5 16.5L8 21.5L12.5 16.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const METHOD_FLOW_COPY: Record<
  IntegrationMethodTab,
  {
    bridgeLabel: string;
    bridgeSublabel: string;
    runtimeBadge: string;
    runtimeLabel: string;
    runtimeSublabel: string;
    securitySublabel: string;
  }
> = {
  webview: {
    bridgeLabel: "FSASuperAppChannel JS Bridge",
    bridgeSublabel: "WebViewController Channel ↔ CapabilityBridge",
    runtimeBadge: "WebView Sandbox",
    runtimeLabel: "Your Hosted WebView MiniApp",
    runtimeSublabel: "React / Vue / Next.js • HTTPS + Domain Verified",
    securitySublabel: "Staff & Consumer Auth • Camera • Location • Biometrics",
  },
  flutter: {
    bridgeLabel: "FSASuperApp.of(context)",
    bridgeSublabel: "FlutterMiniAppContext ↔ CapabilityBridge",
    runtimeBadge: "Embedded Dart Package",
    runtimeLabel: "Your Flutter MiniAppEntry Widget",
    runtimeSublabel: "Dart Package (.zip / .tar.gz / Git) • Compiled into SuperApp",
    securitySublabel: "Staff & Consumer Auth • Camera • Location • Biometrics",
  },
  native: {
    bridgeLabel: "Native Plugin Bridge",
    bridgeSublabel: "FSAMiniAppNativePlugin / Protocol",
    runtimeBadge: "Compiled Native Module",
    runtimeLabel: "Your Android AAR / iOS XCFramework",
    runtimeSublabel: "Kotlin / Swift • Bundled in SuperApp Release",
    securitySublabel: "Staff & Consumer Auth • Camera • Location • Biometrics",
  },
  deeplink: {
    bridgeLabel: "External URI Launcher",
    bridgeSublabel: "launchUrl (externalApplication) + Store / HTTPS Fallback",
    runtimeBadge: "External Mobile App",
    runtimeLabel: "Your Standalone Installed App",
    runtimeSublabel: "Custom URL Scheme • Play Store / App Store / HTTPS Fallback",
    securitySublabel: "Launch URI Session Handoff • Callback Verification",
  },
};

export default function RuntimeMentalModelFlow({
  activeMethodTab = "webview",
}: {
  activeMethodTab?: IntegrationMethodTab;
}) {
  const copy = METHOD_FLOW_COPY[activeMethodTab] || METHOD_FLOW_COPY.webview;

  return (
    <div className="relative isolate rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-950/90 p-5 sm:p-7 overflow-hidden">
      {/* Subtle architectural dot background */}
      <div
        className="absolute inset-0 opacity-[0.35] dark:opacity-[0.2] pointer-events-none"
        style={{
          backgroundImage: "radial-gradient(#94a3b8 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
      />

      <div className="relative z-[1] w-full max-w-2xl min-w-0 mx-auto flex flex-col items-center">
        {/* Top Row: Host Shell + Identity & Capabilities */}
        <div className="w-full min-w-0 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-3">
          {/* Host Shell */}
          <div className="min-w-0 overflow-hidden rounded-xl bg-slate-900 dark:bg-slate-800/95 border border-slate-700/90 px-4 py-3.5 text-white shadow-md flex flex-col justify-center">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Layers className="w-3.5 h-3.5 text-brand-400" />
              <span>Host Shell</span>
            </div>
            <div className="text-sm font-bold mt-1">FSA SuperApp Container</div>
            <div className="text-xs text-slate-300 mt-1 break-words">
              Navigation Bar • Capsule [•••|⊙] • Auth Gateway
            </div>
          </div>

          {/* Horizontal Connector */}
          <div className="hidden md:flex shrink-0 items-center justify-center px-2">
            <div className="w-8 h-0.5 bg-gradient-to-r from-slate-500 to-emerald-500 relative">
              <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20" />
            </div>
          </div>

          {/* Identity & Capabilities */}
          <div className="min-w-0 overflow-hidden rounded-xl bg-emerald-50/90 dark:bg-emerald-950/45 border border-emerald-300/80 dark:border-emerald-700/70 px-4 py-3.5 shadow-sm flex flex-col justify-center">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Security &amp; Permissions</span>
            </div>
            <div className="text-sm font-bold text-emerald-950 dark:text-emerald-100 mt-1">
              Identity &amp; Capabilities
            </div>
            <div className="text-xs text-emerald-800/90 dark:text-emerald-300/90 mt-1 break-words">
              {copy.securitySublabel}
            </div>
          </div>
        </div>

        {/* Connector 1 */}
        <div className="relative z-[1] flex shrink-0 justify-center py-1">
          <StraightArrow className="text-brand-500 dark:text-brand-400" />
        </div>

        {/* IPC Layer */}
        <div className="w-full max-w-md min-w-0 overflow-hidden rounded-xl bg-brand-50/95 dark:bg-brand-950/50 border border-brand-400/80 dark:border-brand-600/70 px-4 py-3.5 text-center shadow-sm transition-colors">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-400">
            <Cpu className="w-3.5 h-3.5" />
            <span>IPC / Integration Layer</span>
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
            {copy.bridgeLabel}
          </div>
          <div className="text-xs font-mono text-brand-700 dark:text-brand-300 mt-1 break-words">
            {copy.bridgeSublabel}
          </div>
        </div>

        {/* Connector 2 */}
        <div className="relative z-[1] flex shrink-0 justify-center py-1">
          <StraightArrow className="text-sky-500 dark:text-sky-400" />
        </div>

        {/* Isolated Runtime */}
        <div className="w-full max-w-md min-w-0 overflow-hidden rounded-xl bg-sky-50/95 dark:bg-sky-950/45 border border-sky-300/90 dark:border-sky-600/70 px-4 py-3.5 text-center shadow-sm transition-colors">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
            <Smartphone className="w-3.5 h-3.5" />
            <span>{copy.runtimeBadge}</span>
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
            {copy.runtimeLabel}
          </div>
          <div className="text-xs text-sky-800/90 dark:text-sky-200/90 mt-1 break-words">
            {copy.runtimeSublabel}
          </div>
        </div>
      </div>
    </div>
  );
}
