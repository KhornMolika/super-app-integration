"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import CapabilityDecisionFlow from "@/components/guidelines/CapabilityDecisionFlow";
import { ShieldIcon, SearchIcon, SparklesIcon, CheckCircleIcon, ArrowRightIcon } from "@/components/ui/Icons";
import { PlusCircle, RefreshCw } from "lucide-react";
import { permissionsApi, CapabilityItem } from "@/api/permissions.api";
import { renderCapabilityIcon, getCapabilityVisual } from "@/lib/capability-visuals";
import {
  formatCapabilityCategory,
  getCapabilityCategoryKey,
} from "@/lib/capability-form.util";

import { IntegrationMethodTab } from "@/types";
import { copyText } from '@/lib/clipboard';

interface Section05CapabilitiesProps {
  activeMethodTab?: IntegrationMethodTab;
  setActiveMethodTab?: (tab: IntegrationMethodTab) => void;
}

interface CapabilitySyntax {
  code: string;
  lang: string;
  returnType: string;
}

function getCapabilitySyntax(
  capKey: string,
  method: IntegrationMethodTab,
  defaultJs?: string
): CapabilitySyntax {
  const key = capKey.toLowerCase();
  const canonicalMethodMap: Record<string, string> = {
    get_location: "getLocation",
    location: "getLocation",
    scan_qr_code: "scanQRCode",
    camera: "scanQRCode",
    take_photo: "takePhoto",
    photo_library: "pickPhoto",
    biometric_auth: "authenticateBiometric",
    biometrics: "authenticateBiometric",
    nfc: "readNfc",
    secure_storage: "secureStorage",
    storage: "secureStorage",
    notification: "showNotification",
  };
  const camelMethod = canonicalMethodMap[key] || capKey;

  switch (method) {
    case "flutter": {
      const map: Record<string, CapabilitySyntax> = {
        getLocation: { code: "await appCtx.capabilities.getLocation()", lang: "Dart", returnType: "Future<LocationData>" },
        scanQRCode: { code: "await appCtx.capabilities.scanQRCode()", lang: "Dart", returnType: "Future<ScanQrCodeResult>" },
        takePhoto: { code: "await appCtx.capabilities.takePhoto()", lang: "Dart", returnType: "Future<PhotoResult>" },
        pickPhoto: { code: "await appCtx.capabilities.pickPhoto()", lang: "Dart", returnType: "Future<PhotoResult>" },
        authenticateBiometric: { code: "await appCtx.capabilities.authenticateBiometric()", lang: "Dart", returnType: "Future<bool>" },
        readNfc: { code: "await appCtx.capabilities.readNfc()", lang: "Dart", returnType: "Future<NfcTagResult>" },
        secureStorage: { code: "await appCtx.capabilities.secureStorage(action: 'get', key: key)", lang: "Dart", returnType: "Future<String?>" },
        showNotification: { code: "await appCtx.capabilities.showNotification(title, body)", lang: "Dart", returnType: "Future<void>" },
      };
      return map[camelMethod] || { code: `await appCtx.capabilities.${camelMethod}()`, lang: "Dart", returnType: "Future<dynamic>" };
    }
    case "native": {
      const map: Record<string, CapabilitySyntax> = {
        getLocation: { code: "appCtx.capabilities.getLocation { loc -> ... }", lang: "Kotlin / Swift", returnType: "Result<Location>" },
        scanQRCode: { code: "appCtx.capabilities.scanQRCode { qr -> ... }", lang: "Kotlin / Swift", returnType: "Result<String>" },
        takePhoto: { code: "appCtx.capabilities.takePhoto { photo -> ... }", lang: "Kotlin / Swift", returnType: "Result<Photo>" },
        pickPhoto: { code: "appCtx.capabilities.pickPhoto { photo -> ... }", lang: "Kotlin / Swift", returnType: "Result<Photo>" },
        authenticateBiometric: { code: "appCtx.capabilities.authenticateBiometric(reason) { ok -> ... }", lang: "Kotlin / Swift", returnType: "Result<Boolean>" },
        readNfc: { code: "appCtx.capabilities.readNfc { tag -> ... }", lang: "Kotlin / Swift", returnType: "Result<NfcTag>" },
        secureStorage: { code: 'appCtx.capabilities.secureStorage("get", key)', lang: "Kotlin / Swift", returnType: "String?" },
        showNotification: { code: "appCtx.capabilities.showNotification(notification)", lang: "Kotlin / Swift", returnType: "Unit / Void" },
      };
      return map[camelMethod] || { code: `appCtx.capabilities.invoke("${capKey}", cb)`, lang: "Kotlin / Swift", returnType: "Result<Any>" };
    }
    case "deeplink": {
      return {
        code: "Handled by your standalone app via native OS permissions",
        lang: "OS Native",
        returnType: "No Bridge",
      };
    }
    case "webview":
    default: {
      const webExample =
        camelMethod === "secureStorage"
          ? `await FSASuperApp.secureStorage({ action: 'get', key })`
          : defaultJs
            ? (defaultJs.startsWith("await ") ? defaultJs : `await ${defaultJs}`)
            : `await FSASuperApp.${camelMethod}()`;
      return {
        code: webExample,
        lang: "JS / TS",
        returnType: "Promise<any>",
      };
    }
  }
}

// Safe fallback baseline if backend service is temporarily offline
const FALLBACK_CAPABILITIES: CapabilityItem[] = [
  {
    id: "camera",
    key: "camera",
    name: "Camera & Kiosk Scanner",
    description: "Capture photos, scan office attendance kiosk QR codes, and scan staff identity credentials.",
    category: "HARDWARE",
    requiredPermissions: ["android.permission.CAMERA", "NSCameraUsageDescription"],
    platform: "Cross-Platform",
    implementationType: "OS_SYSTEM_API",
    jsBridgeMethod: "FSASuperApp.scanQRCode()",
    status: "Active",
  },
  {
    id: "location",
    key: "location",
    name: "High-Precision GPS",
    description: "Access GPS coordinates for office building geofencing and branch proximity verification.",
    category: "DEVICE",
    requiredPermissions: ["android.permission.ACCESS_FINE_LOCATION", "NSLocationWhenInUseUsageDescription"],
    platform: "Cross-Platform",
    implementationType: "OS_SYSTEM_API",
    jsBridgeMethod: "FSASuperApp.getLocation()",
    status: "Active",
  },
  {
    id: "biometrics",
    key: "biometrics",
    name: "Biometric & FaceID Signing",
    description: "Hardware FaceID, TouchID, and Android BiometricPrompt for high-security approvals and leave requests.",
    category: "SECURITY",
    requiredPermissions: ["android.permission.USE_BIOMETRIC", "NSFaceIDUsageDescription"],
    platform: "Cross-Platform",
    implementationType: "OS_SYSTEM_API",
    jsBridgeMethod: "FSASuperApp.authenticateBiometric()",
    status: "Active",
  },
  {
    id: "storage",
    key: "storage",
    name: "Encrypted Hardware Vault",
    description: "Hardware-backed encrypted key-value storage (Android KeyStore & iOS Keychain) for offline attendance punch logs and leave quotas.",
    category: "STORAGE",
    requiredPermissions: [],
    platform: "Cross-Platform",
    implementationType: "OS_SYSTEM_API",
    jsBridgeMethod: "FSASuperApp.getSecureStorage()",
    status: "Active",
  },
  {
    id: "notification",
    key: "notification",
    name: "Transactional Push Alerts",
    description: "High-priority push alert dispatch triggered when office face recognition scanner or Telegram bot logs clock-in.",
    category: "DEVICE",
    requiredPermissions: ["android.permission.POST_NOTIFICATIONS"],
    platform: "Cross-Platform",
    implementationType: "OS_SYSTEM_API",
    jsBridgeMethod: "FSASuperApp.showNotification()",
    status: "Active",
  },
];

export function Section05Capabilities({
  activeMethodTab = "webview",
  setActiveMethodTab,
}: Section05CapabilitiesProps) {
  const [capabilities, setCapabilities] = useState<CapabilityItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isLiveSource, setIsLiveSource] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyCode = (code: string, key: string) => {
    copyText(code);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const fetchRealCapabilities = async () => {
    try {
      setLoading(true);
      const data = await permissionsApi.getCapabilities();
      if (Array.isArray(data) && data.length > 0) {
        setCapabilities(data);
        setIsLiveSource(true);
      } else {
        setCapabilities(FALLBACK_CAPABILITIES);
        setIsLiveSource(false);
      }
    } catch (err) {
      console.warn("Unable to fetch live capabilities from SuperApp host, using baseline catalog:", err);
      setCapabilities(FALLBACK_CAPABILITIES);
      setIsLiveSource(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRealCapabilities();
  }, []);

  // Compute unique categories from real capabilities
  const uniqueCategories = React.useMemo(() => {
    const set = new Set<string>();
    capabilities.forEach((c) => {
      if (c.category) set.add(getCapabilityCategoryKey(c.category));
    });
    return [
      "ALL",
      ...Array.from(set).sort((a, b) =>
        formatCapabilityCategory(a).localeCompare(formatCapabilityCategory(b)),
      ),
    ];
  }, [capabilities]);

  // Filter capabilities based on search & category
  const filteredCapabilities = React.useMemo(() => {
    return capabilities.filter((cap) => {
      const capCategory = getCapabilityCategoryKey(cap.category);
      const matchesCategory =
        categoryFilter === "ALL" || capCategory === categoryFilter;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        cap.name?.toLowerCase().includes(q) ||
        cap.key?.toLowerCase().includes(q) ||
        cap.description?.toLowerCase().includes(q) ||
        cap.jsBridgeMethod?.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [capabilities, categoryFilter, searchQuery]);

  return (
    <div className="space-y-12 text-base text-slate-600 dark:text-slate-300">
      <p className="leading-relaxed">
        The SuperApp acts as the <strong>central authority for all MiniApp capabilities</strong>. To maintain zero security drift and strict platform governance, capabilities follow a zero-trust runtime access model.
      </p>

      <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 dark:border-sky-900/60 dark:bg-sky-950/30 px-4 py-3 text-xs leading-relaxed text-sky-900 dark:text-sky-200">
        <strong>Authentication &amp; Authorization:</strong> the SuperApp host handles user login, sessions, and scoped token handoff; capabilities only govern host device APIs after the MiniApp is approved and the user consents. Deep Link apps do not use this bridge — they rely on OS permissions and their own authentication.{' '}
        <a href="#authentication-authorization" className="font-semibold underline underline-offset-2 hover:text-sky-700 dark:hover:text-sky-100">
          Read Authentication &amp; Authorization
        </a>
      </div>

      {/* Core Gatekeeper Callout */}
      <blockquote id="cap-gatekeeper" className="border-l-2 border-brand-500 pl-4 py-1 text-sm text-slate-700 dark:text-slate-300 space-y-1 scroll-mt-28">
        <span className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-xs block">
          Core Principle: Capability Gatekeeper
        </span>
        <p className="italic leading-relaxed">
          &ldquo;The SuperApp is the single central gatekeeper for all MiniApp capabilities. A MiniApp may request any capability, but it can only use capabilities exposed and supported by the SuperApp. Unsupported capabilities must be genuinely inaccessible.&rdquo;
        </p>
      </blockquote>

      {/* Strategy to Maximize App Store & Google Play Approval */}
      <section id="cap-approval" className="pt-10 border-t border-slate-200 dark:border-slate-800 space-y-6 scroll-mt-28">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h5 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
            <ShieldIcon />
            <span>Maximizing App Store &amp; Google Play Approval</span>
          </h5>
          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            Apple Guideline 4.7 &amp; Google Play Host Policy
          </span>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Apple and Google review the host application, metadata, third-party code, capabilities, and runtime behavior. The SuperApp enforces seven mandatory pillars:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 text-sm">
          <div className="space-y-1">
            <strong className="text-slate-900 dark:text-white font-semibold block">1. SuperApp as Central Gatekeeper</strong>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              If a MiniApp declares 5 capabilities and the SuperApp exposes 3, the remaining 2 are <strong>genuinely unavailable</strong>—never secretly accessible via hidden hooks.
            </p>
          </div>

          <div className="space-y-1">
            <strong className="text-slate-900 dark:text-white font-semibold block">2. Separate Required vs. Optional</strong>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              If a MiniApp requires an unsupported capability for its <strong>core function</strong> → <strong>Reject</strong>. If <strong>optional</strong> → integrate with that feature cleanly disabled.
            </p>
          </div>

          <div className="space-y-1">
            <strong className="text-slate-900 dark:text-white font-semibold block">3. Just-in-Time Runtime Requests</strong>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Prompt the user <strong>at runtime when the feature is actually used</strong> (Google Play compliance requirement).
            </p>
          </div>

          <div className="space-y-1">
            <strong className="text-slate-900 dark:text-white font-semibold block">4. Strict Capability Layer Isolation</strong>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              The host app is responsible for hosted software under Apple rules and never exposes native platform APIs without authorization.
            </p>
          </div>

          <div className="space-y-1">
            <strong className="text-slate-900 dark:text-white font-semibold block">5. Pre-Publish Automated Validation</strong>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Validate capabilities, privacy disclosures, URLs, TLS, prohibited content, and behavior before publishing.
            </p>
          </div>

          <div className="space-y-1">
            <strong className="text-slate-900 dark:text-white font-semibold block">6. Accurate Data Disclosures</strong>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Clearly disclose what data is collected, why, and with whom it is shared across Info.plist and Google Play disclosures.
            </p>
          </div>

          <div className="md:col-span-2 border-l-2 border-brand-500 pl-4 py-1 space-y-1">
            <strong className="text-slate-900 dark:text-white font-semibold block">7. Apple Guideline 4.7 &amp; Manifest Compliance</strong>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Implements structured MiniApp manifest declarations (bundle metadata, version constraints, age rating, and sandboxed bridge scopes) aligned with Apple&apos;s MiniApps Partner Program.
            </p>
          </div>
        </div>
      </section>

      {/* Practical Example & Decision Flow */}
      <section className="pt-10 border-t border-slate-200 dark:border-slate-800 space-y-12">
        {/* Practical Example */}
        <div className="space-y-4">
          <div>
            <h5 className="font-bold text-slate-900 dark:text-white text-sm uppercase tracking-wider">
              Capability Matching Example
            </h5>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Evaluating declared capabilities against SuperApp platform support:
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-6">Capability</th>
                  <th className="py-2.5 pr-6">Host Support</th>
                  <th className="py-2.5 pr-6">Requested As</th>
                  <th className="py-2.5">Evaluation Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono text-xs">
                <tr>
                  <td className="py-3 pr-6 font-semibold text-slate-900 dark:text-white">Camera</td>
                  <td className="py-3 pr-6 text-emerald-600 dark:text-emerald-400">Supported</td>
                  <td className="py-3 pr-6 text-slate-600 dark:text-slate-300">Required</td>
                  <td className="py-3 text-emerald-600 dark:text-emerald-400 font-semibold">OK — Active in Sandbox</td>
                </tr>
                <tr>
                  <td className="py-3 pr-6 font-semibold text-slate-900 dark:text-white">Location</td>
                  <td className="py-3 pr-6 text-emerald-600 dark:text-emerald-400">Supported</td>
                  <td className="py-3 pr-6 text-slate-600 dark:text-slate-300">Required</td>
                  <td className="py-3 text-emerald-600 dark:text-emerald-400 font-semibold">OK — Active in Sandbox</td>
                </tr>
                <tr>
                  <td className="py-3 pr-6 font-semibold text-slate-900 dark:text-white">Notification</td>
                  <td className="py-3 pr-6 text-emerald-600 dark:text-emerald-400">Supported</td>
                  <td className="py-3 pr-6 text-slate-600 dark:text-slate-300">Optional</td>
                  <td className="py-3 text-emerald-600 dark:text-emerald-400 font-semibold">OK — Active in Sandbox</td>
                </tr>
                <tr>
                  <td className="py-3 pr-6 font-semibold text-slate-900 dark:text-white">Contacts</td>
                  <td className="py-3 pr-6 text-slate-500 dark:text-slate-400">Unsupported</td>
                  <td className="py-3 pr-6 text-slate-600 dark:text-slate-300">Optional</td>
                  <td className="py-3 text-amber-600 dark:text-amber-400 font-semibold">BLOCKED — Safely Disabled</td>
                </tr>
                <tr>
                  <td className="py-3 pr-6 font-semibold text-slate-900 dark:text-white">Microphone</td>
                  <td className="py-3 pr-6 text-slate-500 dark:text-slate-400">Unsupported</td>
                  <td className="py-3 pr-6 text-slate-600 dark:text-slate-300">Required</td>
                  <td className="py-3 text-rose-600 dark:text-rose-400 font-semibold">UNSUPPORTED — Build Rejected</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Outcome: If Mic is <strong className="text-slate-900 dark:text-white">Required</strong>, the MiniApp is <strong className="text-rose-600 dark:text-rose-400">REJECTED</strong>. If marked <strong className="text-slate-900 dark:text-white">Optional</strong>, it is approved with Camera/Location/Notification active and Contacts/Mic safely disabled.
          </p>
        </div>

        {/* Decision Flowchart (Full Width so nodes never clip) */}
        <div className="space-y-3 pt-8 border-t border-slate-200/70 dark:border-slate-800/70">
          <h5 className="font-bold text-slate-900 dark:text-white text-sm uppercase tracking-wider">
            The Final Decision Rule Flow
          </h5>
          <CapabilityDecisionFlow />
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Unsupported capabilities are <strong className="text-slate-900 dark:text-white">technically inaccessible</strong> in the sandbox, ensuring host stability and zero store policy violations.
          </p>
        </div>
      </section>

      {/* ─── LIVE REAL SUPERAPP CAPABILITIES CATALOG ─── */}
      <div id="cap-directory" className="p-6 rounded-2xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/75 shadow-xs space-y-5 scroll-mt-28">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h5 className="font-bold text-slate-900 dark:text-white text-base">
                Supported SuperApp Capabilities Directory
              </h5>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 ${
                isLiveSource
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isLiveSource ? "bg-emerald-500 animate-pulse" : "bg-slate-400"}`} />
                <span>{isLiveSource ? "Live SuperApp Registry" : "Platform Baseline"}</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Real device bridge features and SDK methods exposed by the SuperApp host container.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchRealCapabilities}
              disabled={loading}
              title="Refresh capabilities catalog"
              className="p-2 rounded-lg border border-slate-300/85 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 hover:text-slate-900 dark:text-slate-300 transition-colors shadow-2xs cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-brand-500" : ""}`} />
            </button>
            <Link
              href="/capabilities"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition shadow-sm whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Propose Capability</span>
            </Link>
          </div>
        </div>

        {/* Filter & Search Bar */}
        {activeMethodTab === "deeplink" && (
          <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <strong>Deep Link Mode:</strong> Standalone Deep Link apps run outside the SuperApp container and request device permissions (Camera, Location, Biometrics, etc.) directly from Android/iOS. The bridge methods below apply to <strong>WebView</strong>, <strong>Flutter</strong>, and <strong>Native SDK</strong> MiniApps.
          </div>
        )}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
          {/* Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {uniqueCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  categoryFilter === cat
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs"
                    : "bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300/85 dark:border-slate-700/80"
                }`}
              >
                {cat === "ALL" ? "All" : formatCapabilityCategory(cat)}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative min-w-[220px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search capabilities..."
              className="w-full h-8 pl-8 pr-3 text-xs rounded-lg border border-slate-300/85 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-brand-500 shadow-2xs"
            />
            <div className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none flex items-center">
              <SearchIcon className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>

        {/* Capabilities Grid */}
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center space-y-2">
            <RefreshCw className="w-6 h-6 animate-spin text-brand-600 dark:text-brand-400" />
            <p className="text-xs text-slate-500 font-medium">Fetching real SuperApp capabilities from registry...</p>
          </div>
        ) : filteredCapabilities.length === 0 ? (
          <div className="p-8 text-center rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <p className="text-xs text-slate-500">No capabilities match your current search criteria.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredCapabilities.map((cap) => {
              const visual = getCapabilityVisual(cap.key, cap.category);
              const isApproved = cap.status === "Active";
              const syntax = getCapabilitySyntax(cap.key, activeMethodTab, cap.jsBridgeMethod);

              return (
                <div
                  key={cap.key || cap.id}
                  className="p-4 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300/85 dark:border-slate-700/80 flex flex-col justify-between gap-3 shadow-xs hover:border-slate-400 dark:hover:border-slate-600 transition-all"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${visual.bgColor} ${visual.borderColor}`}>
                          {renderCapabilityIcon(cap.key, cap.category, "w-4 h-4")}
                        </div>
                        <div className="min-w-0">
                          <h6 className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {cap.name || cap.key}
                          </h6>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-xs font-semibold text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/60 px-1.5 py-0.2 rounded border border-brand-200/60 dark:border-brand-800/60">
                              {cap.key}
                            </span>
                            {cap.category && (
                              <span className="text-xs font-bold text-slate-400">
                                {formatCapabilityCategory(cap.category)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${
                          isApproved
                            ? "bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                            : "bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                        }`}
                      >
                        {cap.status || "Active"}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {cap.description}
                    </p>
                  </div>

                  {/* Bridge method signature & permissions */}
                  {activeMethodTab === "deeplink" ? (
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        OS Native Permission
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/70 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        No Bridge Required
                      </span>
                    </div>
                  ) : (
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-700/60 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Invocation ({syntax.lang})
                          </span>
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-700/70 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {syntax.returnType}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyCode(syntax.code, cap.key)}
                          className="text-xs text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 font-mono flex items-center gap-1 transition cursor-pointer"
                          title="Copy method invocation"
                        >
                          <span>{copiedKey === cap.key ? "Copied ✓" : "📋 Copy"}</span>
                        </button>
                      </div>
                      <div className="p-2 bg-slate-950 text-slate-200 font-mono text-xs rounded-lg overflow-x-auto no-scrollbar border border-slate-800">
                        <code>{syntax.code}</code>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="p-3.5 bg-brand-50/60 dark:bg-brand-950/30 border border-brand-200/80 dark:border-brand-900/50 rounded-xl text-xs text-brand-900 dark:text-brand-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SparklesIcon className="w-4 h-4 text-brand-500 shrink-0" />
            <span>Need a device feature not listed here? Submit a proposal through the Capabilities Wizard.</span>
          </div>
          <Link
            href="/capabilities?tab=proposals"
            className="font-bold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1 shrink-0"
          >
            <span>Propose Extension</span>
            <ArrowRightIcon className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
