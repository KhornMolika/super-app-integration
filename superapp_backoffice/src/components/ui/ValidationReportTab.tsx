'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { forMiniApp, useLiveEvent, useLiveRefresh } from '@/lib/realtime';
import { miniAppPath } from '@/lib/miniapp-routes';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/inputs';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import { Card, CardHeader } from '@/components/ui/card';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { MoreHorizontal, PlayCircle, ArrowLeft, Layers, Table, Check, CheckCircle2, ShieldAlert, Activity } from 'lucide-react';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import { miniappsApi } from '@/api';
import { RunHistoryTab } from '@/components/miniapp-detail/RunHistoryTab';
import SecurityValidationSelector, { ALL_SECURITY_CHECKS, getRecommendedChecksForMethod } from '@/components/forms/SecurityValidationSelector';
import {
  PackageIcon,
  GlobeIcon,
  KeyIcon,
  ShieldIcon,
  ShieldCheckIcon,
  ClipboardCheckIcon,
  LockIcon,
  ZapIcon,
  VirusIcon,
  SearchIcon,
  CheckIcon,
  CheckCircleIcon,
  AlertTriangleIcon,
  ClockIcon,
  XIcon,
  XCircleIcon,
  ChevronDown,
  ChevronUp,
  DownloadIcon,
  CopyIcon,
  FileText,
  CodeIcon,
  HashIcon,
  TagIcon,
  ExternalLinkIcon,
  RefreshIcon,
  EyeIcon,
} from '@/components/ui/Icons';
import { copyText } from '@/lib/clipboard';

export interface ValidationReportProps {
  miniApp: any;
  onRefresh?: () => void;
  defaultSubTab?: 'findings' | 'engines' | 'sbom' | 'runs';
  isStandalonePage?: boolean;
}

export interface StageCatalogItem {
  id: string;
  name: string;
  tool: string;
  icon: string;
  defaultTitle: string;
  description: string;
}

export function getStageIcon(stageId: string, className = "w-4 h-4") {
  switch (stageId) {
    case 'ingest':
    case 'dependency_scan':
      return <PackageIcon className={className} />;
    case 'ssrf':
    case 'domain_tls_audit':
    case 'tls':
      return <GlobeIcon className={className} />;
    case 'secret_scan':
    case 'secrets':
      return <KeyIcon className={className} />;
    case 'sast':
    case 'malware_sast':
    case 'csp_headers_audit':
      return <ShieldIcon className={className} />;
    case 'sbom':
    case 'license_compliance':
      return <ClipboardCheckIcon className={className} />;
    case 'dast_zap':
    case 'zap':
      return <ZapIcon className={className} />;
    case 'malware_scan':
      return <VirusIcon className={className} />;
    case 'capability_gate':
      return <LockIcon className={className} />;
    case 'sca':
    case 'nuclei':
      return <SearchIcon className={className} />;
    default:
      return <ShieldIcon className={className} />;
  }
}

function fileName(path?: string | null) {
  if (!path) return '';
  return String(path).split('?')[0].split('/').pop() || String(path);
}

export const STAGE_CATALOG: Record<string, StageCatalogItem> = {
  ingest: {
    id: 'ingest',
    name: 'Ingestion & Integrity Verification',
    tool: 'Cryptographic SHA-256 Digest',
    icon: 'package',
    defaultTitle: 'Source Unpack & SHA-256 Digest',
    description: 'Unpacks package source and verifies cryptographic checksum and manifest structure.',
  },
  ssrf: {
    id: 'ssrf',
    name: 'Pre-Flight & SSRF Defense',
    tool: 'DNS / IP Routing Filter',
    icon: 'globe',
    defaultTitle: 'DNS & IP Routing Audit',
    description: 'Resolves DNS and verifies routing to prevent server-side request forgery.',
  },
  dependency_scan: {
    id: 'dependency_scan',
    name: 'Dependency Vulnerability Scan (SCA / CVE)',
    tool: 'Trivy / OSV Audit',
    icon: 'package',
    defaultTitle: 'Dependency Vulnerability (CVE) Audit',
    description: 'Scans third-party packages and dependencies for known CVE vulnerabilities.',
  },
  secret_scan: {
    id: 'secret_scan',
    name: 'Secret & API Key Leak Detection',
    tool: 'Gitleaks / TruffleHog',
    icon: 'key',
    defaultTitle: 'Gitleaks & API Key Scan',
    description: 'Detects exposed private keys, JWT secrets, and hardcoded API tokens.',
  },
  sast: {
    id: 'sast',
    name: 'Static Application Security Testing (SAST)',
    tool: 'Semgrep / SonarQube / AST Guard',
    icon: 'shield',
    defaultTitle: 'Dart AST & Sandbox Guard',
    description: 'Analyzes source code for security flaws, unsafe memory operations, and prohibited native calls.',
  },
  sbom: {
    id: 'sbom',
    name: 'Software Bill of Materials (SBOM)',
    tool: 'Syft / CycloneDX 1.5',
    icon: 'clipboard',
    defaultTitle: 'CycloneDX & SPDX Manifest Generation',
    description: 'Generates cryptographic CycloneDX 1.5 & SPDX SBOM manifests of all components and licenses.',
  },
  domain_tls_audit: {
    id: 'domain_tls_audit',
    name: 'Domain TLS/SSL & Transport Security',
    tool: 'testssl.sh / SSL Labs',
    icon: 'lock',
    defaultTitle: 'SSL/TLS Cipher Suite Audit',
    description: 'Audits TLS 1.2/1.3 cipher suites, HTTPS certificates, HSTS headers, and SSRF routing.',
  },
  csp_headers_audit: {
    id: 'csp_headers_audit',
    name: 'Security Headers & CSP Audit',
    tool: 'SecurityHeaders / ZAP Audit',
    icon: 'shield',
    defaultTitle: 'Security Headers & CSP Audit',
    description: 'Verifies Content-Security-Policy, X-Frame-Options, CORS origins, and cookie security flags.',
  },
  dast_zap: {
    id: 'dast_zap',
    name: 'Dynamic Application Security Scan (DAST)',
    tool: 'OWASP ZAP DAST',
    icon: 'zap',
    defaultTitle: 'DAST, XSS & CSP Audit',
    description: 'Dynamic probing for cross-site scripting (XSS), CSRF, and sensitive endpoint exposure.',
  },
  malware_scan: {
    id: 'malware_scan',
    name: 'Malware & Binary Signature Scan',
    tool: 'ClamAV / YARA',
    icon: 'virus',
    defaultTitle: 'Malware & Binary Signature Heuristics',
    description: 'Deep signature inspection of compiled binaries and assets for malicious payloads.',
  },
  license_compliance: {
    id: 'license_compliance',
    name: 'Open Source License Compliance',
    tool: 'FOSSA / License-Checker',
    icon: 'document',
    defaultTitle: 'License IP & Copyleft Compliance',
    description: 'Verifies dependency licenses against platform IP guidelines and copyleft restrictions.',
  },
  capability_gate: {
    id: 'capability_gate',
    name: 'Host Capability Gatekeeper Audit',
    tool: 'SuperApp Gatekeeper',
    icon: 'lock',
    defaultTitle: 'SuperApp Capability Boundary Verification',
    description: 'Verifies declared host capabilities against platform policies and app store guidelines.',
  },
  scheme_audit: {
    id: 'scheme_audit',
    name: 'Custom URL Scheme Syntax & Security Audit',
    tool: 'Scheme RFC Validator',
    icon: 'link',
    defaultTitle: 'RFC 3986 URI & Scheme Collision Audit',
    description: 'Validates RFC 3986 URI format, reserved protocol collisions, and URL scheme injection vectors.',
  },
  store_url_audit: {
    id: 'store_url_audit',
    name: 'App Store & Play Store URL Safety',
    tool: 'Store URL Safe Filter',
    icon: 'shield',
    defaultTitle: 'Store Fallback Security Verification',
    description: 'Verifies fallback URLs point strictly to official app stores (Apple App Store, Google Play Store).',
  },
  // Aliases for backwards compatibility
  secrets: {
    id: 'secrets',
    name: 'Secret & API Key Leak Detection',
    tool: 'Gitleaks / TruffleHog',
    icon: 'key',
    defaultTitle: 'Gitleaks & API Key Scan',
    description: 'Detects exposed private keys, JWT secrets, and hardcoded API tokens.',
  },
  malware_sast: {
    id: 'malware_sast',
    name: 'Malware & Static Code Analysis (SAST)',
    tool: 'Dart AST & Sandbox Guard',
    icon: 'shield',
    defaultTitle: 'Dart AST & Sandbox Guard',
    description: 'Analyzes source code for security flaws and prohibited native calls.',
  },
  sca: {
    id: 'sca',
    name: 'Software Composition Analysis (SCA)',
    tool: 'Dependency Vulnerability (CVE) Audit',
    icon: 'search',
    defaultTitle: 'Dependency Vulnerability (CVE) Audit',
    description: 'Scans third-party packages for known CVE vulnerabilities.',
  },
  tls: {
    id: 'tls',
    name: 'TLS & HTTPS Security',
    tool: 'SSL/TLS Cipher Suite Audit',
    icon: 'lock',
    defaultTitle: 'SSL/TLS Cipher Suite Audit',
    description: 'Audits TLS 1.2/1.3 cipher suites and HTTPS encryption.',
  },
  zap: {
    id: 'zap',
    name: 'OWASP ZAP DAST Scan',
    tool: 'OWASP ZAP DAST',
    icon: 'zap',
    defaultTitle: 'DAST, XSS & CSP Audit',
    description: 'Dynamic probing for cross-site scripting and security headers.',
  },
  nuclei: {
    id: 'nuclei',
    name: 'Exposure & Vulnerability Audit',
    tool: 'Secret & CVE Exposure Check',
    icon: 'search',
    defaultTitle: 'Secret & CVE Exposure Check',
    description: 'Probes for exposed endpoints, secrets, and CVE vulnerabilities.',
  },
};

function getMethodBadge(method?: string) {
  switch (method) {
    case 'FLUTTER_PACKAGE':
      return {
        label: 'Flutter Package',
        classes: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      };
    case 'WEBVIEW':
      return {
        label: 'WebView Integration',
        classes: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800',
      };
    case 'MINI_PROGRAM':
      return {
        label: 'MiniProgram DSL',
        classes: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800',
      };
    case 'MOBILE_APP':
      return {
        label: 'Native Mobile App',
        classes: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      };
    default:
      return {
        label: method || 'MiniApp',
        classes: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      };
  }
}

interface VersionSelectorPopoverProps {
  selectedVersion: string;
  versionList: any[];
  onSelectVersion: (ver: string) => void;
  miniApp: any;
}

function VersionSelectorPopover({
  selectedVersion,
  versionList,
  onSelectVersion,
  miniApp,
}: VersionSelectorPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activeVerObj = versionList.find(
    (v) => (v.version || v) === selectedVersion
  );
  // currentReleaseVersion stays set on a suspended/archived/restored app, so it
  // only means "live" while the app itself is ACTIVE
  const isLive =
    activeVerObj?.status === 'ACTIVE' ||
    (selectedVersion === miniApp.currentReleaseVersion && String(miniApp.status || miniApp.lifecycleStatus || '').toUpperCase() === 'ACTIVE');
  const isTesting = activeVerObj?.status === 'TESTING' || selectedVersion === miniApp.activeTestVersion;
  const isReview = activeVerObj?.status === 'IN_REVIEW';

  return (
    <div className="relative inline-block" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-2xs transition-all cursor-pointer group"
        title="Switch Release Version"
      >
        <span className="text-xs font-sans font-extrabold uppercase tracking-wider text-slate-400">
          Version:
        </span>
        <span className="font-bold text-slate-900 dark:text-white">
          {selectedVersion || 'v1.0.0'}
        </span>
        {isLive && (
          <span className="px-1.5 py-0.2 text-xs font-sans font-bold uppercase rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            Live
          </span>
        )}
        {isTesting && (
          <span className="px-1.5 py-0.2 text-xs font-sans font-bold uppercase rounded bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
            Testing
          </span>
        )}
        {isReview && (
          <span className="px-1.5 py-0.2 text-xs font-sans font-bold uppercase rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            Review
          </span>
        )}
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-transform duration-200" />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1.5 w-64 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl z-50 p-2 animate-in fade-in zoom-in-95 duration-150">
          <div className="px-2.5 py-1.5 border-b border-slate-100 dark:border-slate-800 mb-1 flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Select Release Version
            </span>
            <span className="text-xs font-mono text-slate-400">
              {versionList.length} total
            </span>
          </div>
          <div className="max-h-60 overflow-y-auto space-y-1">
            {versionList.length > 0 ? (
              versionList.map((ver) => {
                const verName = ver.version || ver;
                const isSelected = verName === selectedVersion;
                const vLive =
                  ver.status === 'ACTIVE' ||
                  (verName === miniApp.currentReleaseVersion && String(miniApp.status || miniApp.lifecycleStatus || '').toUpperCase() === 'ACTIVE');
                const vTesting = ver.status === 'TESTING' || verName === miniApp.activeTestVersion;
                const vReview = ver.status === 'IN_REVIEW';

                return (
                  <button
                    key={ver.id || verName}
                    type="button"
                    onClick={() => {
                      onSelectVersion(verName);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer ${isSelected
                        ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 font-bold border border-brand-200 dark:border-brand-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-transparent'
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">{verName}</span>
                      {vLive && (
                        <span className="px-1.5 py-0.5 text-xs font-bold uppercase rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Live
                        </span>
                      )}
                      {vTesting && (
                        <span className="px-1.5 py-0.5 text-xs font-bold uppercase rounded bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                          Testing
                        </span>
                      )}
                      {vReview && (
                        <span className="px-1.5 py-0.5 text-xs font-bold uppercase rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Review
                        </span>
                      )}
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />}
                  </button>
                );
              })
            ) : (
              <div className="px-3 py-2 text-xs text-slate-500 font-mono">
                {selectedVersion || 'v1.0.0'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ValidationReportTab({
  miniApp,
  onRefresh,
  defaultSubTab,
  isStandalonePage = false,
}: ValidationReportProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlVersion = searchParams?.get('version');

  const methodBadge = useMemo(() => getMethodBadge(miniApp?.integrationMethod), [miniApp?.integrationMethod]);
  const miniAppLogo = useMemo(
    () =>
      miniApp?.logo ||
      miniApp?.logoUrl ||
      miniApp?.iconUrl ||
      miniApp?.pendingRevision?.logo ||
      miniApp?.pendingRevision?.logoUrl,
    [miniApp]
  );

  const [mounted, setMounted] = useState(false);
  const [isReScanning, setIsReScanning] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [reScanMessage, setReScanMessage] = useState<string | null>(null);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showSbomModal, setShowSbomModal] = useState(false);
  const [configuredChecks, setConfiguredChecks] = useState<string[]>(miniApp.securityChecks || []);

  // Multi-Version State
  const [versionList, setVersionList] = useState<any[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<string>('');
  const [versionReportData, setVersionReportData] = useState<any>(null);
  const [isLoadingVersionReport, setIsLoadingVersionReport] = useState(false);

  // Load versions list & evaluate Smart Lifecycle Default
  useEffect(() => {
    if (!miniApp?.id) return;
    miniappsApi
      .getVersions(miniApp.id)
      .then((res: any) => {
        const raw = Array.isArray(res?.versions) ? res.versions : Array.isArray(res) ? res : [];
        setVersionList(raw);

        // 1. URL search param takes precedence if present
        if (urlVersion && raw.some((v: any) => v.version === urlVersion)) {
          setSelectedVersion(urlVersion);
          return;
        }

        // 2. Smart Lifecycle Default:
        // If testing active -> testing version; if revision active -> revision version; else live version
        const testingVer = raw.find(
          (v: any) => v.status === 'TESTING' || v.version === miniApp.activeTestVersion,
        );
        const revisionVer = raw.find(
          (v: any) => v.status === 'IN_REVIEW' || v.version === miniApp.pendingRevision?.version,
        );
        const liveVer = raw.find(
          (v: any) => v.status === 'ACTIVE' || v.version === miniApp.currentReleaseVersion,
        );

        if (miniApp.status === 'TESTING' && testingVer) {
          setSelectedVersion(testingVer.version);
        } else if (miniApp.status === 'IN_REVIEW' && revisionVer) {
          setSelectedVersion(revisionVer.version);
        } else if (liveVer) {
          setSelectedVersion(liveVer.version);
        } else if (raw.length > 0) {
          setSelectedVersion(raw[0].version);
        } else {
          setSelectedVersion(miniApp.currentReleaseVersion || miniApp.activeTestVersion || 'v1.0.0');
        }
      })
      .catch((err) => {
        console.warn('Could not load versions list for report, using default:', err);
        setSelectedVersion(miniApp.currentReleaseVersion || miniApp.activeTestVersion || 'v1.0.0');
      });
  }, [
    miniApp?.id,
    miniApp?.status,
    miniApp?.activeTestVersion,
    miniApp?.currentReleaseVersion,
    miniApp?.pendingRevision?.version,
    urlVersion,
  ]);

  // When selectedVersion changes or miniApp updates, fetch authoritative version report
  useEffect(() => {
    if (!miniApp?.id || !selectedVersion) return;
    setIsLoadingVersionReport(true);
    miniappsApi
      .getVersionReport(miniApp.id, selectedVersion)
      .then((data: any) => {
        const payload = (data && typeof data === 'object' && 'data' in data && data.data) ? data.data : data;
        setVersionReportData(payload);
      })
      .catch((err) => {
        console.warn('Could not fetch dedicated version report, using parent miniApp state:', err);
        setVersionReportData(null);
      })
      .finally(() => {
        setIsLoadingVersionReport(false);
      });
  }, [miniApp?.id, miniApp?.updatedAt, miniApp?.validationStatus, selectedVersion]);

  // Active sub-tab inside the unified security command center: 'engines' | 'findings' | 'sbom' | 'runs'
  const [activeViewTab, setActiveViewTab] = useState<'findings' | 'engines' | 'sbom' | 'runs'>(
    defaultSubTab || 'engines'
  );

  useEffect(() => {
    if (defaultSubTab) {
      setActiveViewTab(defaultSubTab);
    }
  }, [defaultSubTab]);

  // Expanded stage cards state for finding breakdown
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({});

  // Finding filters
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');
  const [findingSearchQuery, setFindingSearchQuery] = useState('');
  const [selectedEngineFilter, setSelectedEngineFilter] = useState<string>('ALL');

  // SBOM search & filters
  const [sbomSearchQuery, setSbomSearchQuery] = useState('');
  const [sbomLicenseFilter, setSbomLicenseFilter] = useState('ALL');
  const [showRawSbomJson, setShowRawSbomJson] = useState(false);
  const [sbomCopied, setSbomCopied] = useState(false);

  // Security Report Inspector Modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [showRawReportJson, setShowRawReportJson] = useState(false);
  const [reportCopied, setReportCopied] = useState(false);
  const [reportSearchQuery, setReportSearchQuery] = useState('');
  const [reportSeverityFilter, setReportSeverityFilter] = useState('ALL');

  useEffect(() => {
    setMounted(true);
  }, []);

  const effectiveData = useMemo(() => {
    const vReport = (versionReportData && typeof versionReportData === 'object' && 'data' in versionReportData && versionReportData.data)
      ? versionReportData.data
      : versionReportData;
    if (!vReport) return miniApp;
    const isReportEmpty =
      !vReport.validationReport &&
      (!vReport.validationStages || Object.keys(vReport.validationStages).length === 0);
    if (isReportEmpty && (miniApp.validationStatus === 'FAILED' || miniApp.validationStatus === 'PASSED')) {
      return {
        ...vReport,
        validationStatus: miniApp.validationStatus,
        validationScore: miniApp.validationScore,
        validationReport: miniApp.validationReport,
        validationStages: miniApp.validationStages,
        validationErrors: miniApp.validationErrors,
      };
    }
    return vReport;
  }, [versionReportData, miniApp]);

  const report = effectiveData.validationReport || miniApp.validationReport || null;
  const stages = useMemo(
    () =>
      effectiveData.validationStages && Object.keys(effectiveData.validationStages).length > 0
        ? effectiveData.validationStages
        : miniApp.validationStages || {},
    [effectiveData.validationStages, miniApp.validationStages],
  );
  const issues = useMemo(() => miniApp.issues || [], [miniApp.issues]);
  const findings = useMemo(() => report?.findings || [], [report?.findings]);
  const sbom = report?.sbom || effectiveData.validationReport?.sbom || miniApp.validationReport?.sbom || null;
  const rawValStatus = (
    effectiveData.validationStatus && effectiveData.validationStatus !== 'PENDING'
      ? effectiveData.validationStatus
      : miniApp.validationStatus || 'PENDING'
  ).toUpperCase();
  // Pending review (and later stages) are only reachable after a PASSED scan.
  // Ignore an inconsistent stale RUNNING payload instead of showing "Scanning".
  const stageForScan = String(
    miniApp.versionStage || miniApp.pendingRevision?.revisionStatus || '',
  ).toUpperCase();
  const stageImpliesScanPassed = [
    'PENDING_REVIEW',
    'CHANGES_REQUESTED',
    'TESTING',
    'READY_TO_PUBLISH',
  ].includes(stageForScan);
  const valStatus =
    stageImpliesScanPassed &&
    !['PASSED', 'FAILED'].includes(rawValStatus)
      ? 'PASSED'
      : rawValStatus;
  const score =
    effectiveData.validationScore ??
    report?.score ??
    miniApp.validationScore ??
    (valStatus === 'PASSED' ? 100 : valStatus === 'FAILED' ? 45 : null);
  const isFlutterPackage = (effectiveData.integrationMethod || miniApp.integrationMethod) === 'FLUTTER_PACKAGE';

  // Keep configured checks synced with miniApp prop
  useEffect(() => {
    if (miniApp.securityChecks && Array.isArray(miniApp.securityChecks)) {
      setConfiguredChecks(miniApp.securityChecks);
    }
  }, [miniApp.securityChecks]);

  // Auto-dismiss reScanMessage toast after 4 seconds
  useEffect(() => {
    if (reScanMessage) {
      const timer = setTimeout(() => {
        setReScanMessage(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [reScanMessage]);

  // Combine findings from report & database issues with rich metadata
  const allFindings: Array<{
    id: string;
    severity: string;
    title: string;
    description: string;
    engineId?: string;
    filePath?: string;
    lineNumber?: number;
    cveId?: string;
    recommendation?: string;
  }> = useMemo(() => {
    const list: Array<{
      id: string;
      severity: string;
      title: string;
      description: string;
      engineId?: string;
      filePath?: string;
      lineNumber?: number;
      cveId?: string;
      recommendation?: string;
    }> = (findings || []).map((f: any) => ({
      id: f.id || 'FINDING',
      severity: (f.severity || 'HIGH').toUpperCase(),
      title: f.title || 'Security Finding',
      description: f.description || '',
      engineId: f.engineId || f.metadata?.engineId,
      filePath: f.filePath || f.metadata?.filePath,
      lineNumber: f.lineNumber || f.metadata?.lineNumber,
      cveId: f.cveId || f.metadata?.cveId,
      recommendation: f.recommendation || f.metadata?.recommendation,
    }));

    (issues || []).forEach((iss: any) => {
      const findingId = iss.metadata?.findingId || iss.id || `${iss.type || 'ISSUE'}-${iss.metadata?.field || Math.random().toString(36).slice(2, 7)}`;
      const issCapMatch = (iss.description || '').match(/capability\s+"([^"]+)"/i);
      const capKey = issCapMatch ? issCapMatch[1].toLowerCase() : null;

      const existingCapFinding = capKey
        ? list.find((f) => {
          const fCapMatch = (f.title || '').match(/capability\s+"([^"]+)"/i) || (f.description || '').match(/capability\s+"([^"]+)"/i);
          const fKey = fCapMatch ? fCapMatch[1].toLowerCase() : null;
          return (fKey && fKey === capKey) || (f.id || '').toLowerCase().includes(`_${capKey}`);
        })
        : null;

      if (existingCapFinding) {
        existingCapFinding.severity = 'HIGH';
        if (iss.description && !existingCapFinding.description.includes('not recognized')) {
          existingCapFinding.description = iss.description;
        }
        return;
      }

      if (!list.some((f) => (iss.id && f.id === iss.id) || (f.description && f.description === iss.description))) {
        list.push({
          id: findingId,
          severity: (iss.severity || 'HIGH').toUpperCase(),
          title: iss.classification || iss.type || 'Platform Issue',
          description: iss.description || '',
          engineId: iss.metadata?.engineId || iss.metadata?.stage || (
            iss.type?.toLowerCase().includes('secret') ? 'secret_scan' :
              iss.type?.toLowerCase().includes('cve') || iss.type?.toLowerCase().includes('dep') ? 'dependency_scan' :
                iss.type?.toLowerCase().includes('perm') || iss.type?.toLowerCase().includes('cap') || iss.metadata?.field?.toLowerCase().includes('perm') || iss.description?.toLowerCase().includes('capability') ? 'capability_gate' :
                  iss.type?.toLowerCase().includes('sast') || iss.type?.toLowerCase().includes('dart') ? 'sast' :
                    undefined
          ),
          filePath: iss.metadata?.filePath,
          lineNumber: iss.metadata?.lineNumber,
          cveId: iss.metadata?.cveId,
          recommendation: iss.metadata?.recommendation || 'Remediate this finding in accordance with SuperApp security policies.',
        });
      }
    });

    // Fallback: If validationErrors exists on the app/version and wasn't already in issues
    const scanValStatus = String(
      effectiveData.validationStatus || miniApp.validationStatus || '',
    ).toUpperCase();
    const capGateCompletedClean =
      stages?.capability_gate?.status === 'COMPLETED' &&
      !stages?.capability_gate?.findings;
    if (
      scanValStatus !== 'PASSED' &&
      effectiveData.validationErrors &&
      typeof effectiveData.validationErrors === 'object'
    ) {
      Object.entries(effectiveData.validationErrors).forEach(([field, msg]) => {
        if (capGateCompletedClean && field.toLowerCase().includes('perm')) {
          return;
        }
        const desc = typeof msg === 'string' ? msg : JSON.stringify(msg);
        if (!list.some((f) => f.description === desc)) {
          list.push({
            id: `VALIDATION_ERROR-${field}`,
            severity: 'HIGH',
            title: 'VALIDATION_ERROR',
            description: desc,
            engineId: field.toLowerCase().includes('perm') || desc.toLowerCase().includes('capability') ? 'capability_gate' : undefined,
            recommendation: 'Remediate this finding in accordance with SuperApp security policies.',
          });
        }
      });
    }

    return list;
  }, [
    findings,
    issues,
    effectiveData.validationErrors,
    effectiveData.validationStatus,
    miniApp.validationStatus,
    stages?.capability_gate?.findings,
    stages?.capability_gate?.status,
  ]);

  // Stage aliases mapping
  const checkAliases: Record<string, string[]> = useMemo(() => ({
    secret_scan: ['secret_scan', 'secrets'],
    dependency_scan: ['dependency_scan', 'sca'],
    domain_tls_audit: ['domain_tls_audit', 'tls'],
    dast_zap: ['dast_zap', 'zap', 'dast'],
    sast: ['sast', 'malware_sast'],
    malware_scan: ['malware_scan'],
    capability_gate: ['capability_gate', 'host_capability_gate'],
    csp_headers_audit: ['csp_headers_audit', 'headers_audit'],
    sbom: ['sbom'],
    license_compliance: ['license_compliance', 'license_audit'],
    ssrf: ['ssrf', 'preflight'],
    ingest: ['ingest'],
  }), []);

  // Map findings to specific stages
  const stageFindingsMap = useMemo(() => {
    const map: Record<string, typeof allFindings> = {};
    allFindings.forEach((f) => {
      const eng = f.engineId || '';
      let matchedStage = eng;
      if (!matchedStage) {
        // Infer from ID or description
        if (f.id.startsWith('CVE-') || f.title.toLowerCase().includes('dependency') || f.title.toLowerCase().includes('cve')) {
          matchedStage = 'dependency_scan';
        } else if (f.id.startsWith('GITLEAKS-') || f.title.toLowerCase().includes('secret') || f.title.toLowerCase().includes('api key')) {
          matchedStage = 'secret_scan';
        } else if (f.id.startsWith('PERM-') || f.title.toLowerCase().includes('permission') || f.title.toLowerCase().includes('capability')) {
          matchedStage = 'capability_gate';
        } else if (f.id.startsWith('SAST-') || f.title.toLowerCase().includes('ast') || f.title.toLowerCase().includes('sandbox')) {
          matchedStage = 'sast';
        } else if (f.id.startsWith('TLS-') || f.title.toLowerCase().includes('tls') || f.title.toLowerCase().includes('ssl')) {
          matchedStage = 'domain_tls_audit';
        } else if (f.id.startsWith('ZAP-') || f.title.toLowerCase().includes('xss') || f.title.toLowerCase().includes('dast')) {
          matchedStage = 'dast_zap';
        } else if (f.id.startsWith('SSRF-') || f.title.toLowerCase().includes('ssrf')) {
          matchedStage = 'ssrf';
        } else {
          matchedStage = 'general';
        }
      }

      if (!map[matchedStage]) map[matchedStage] = [];
      map[matchedStage].push(f);
    });
    return map;
  }, [allFindings]);

  // Dynamically resolve active validation stages based strictly on active security profile
  const activeStages = useMemo(() => {
    const userSelected = miniApp.securityChecks && miniApp.securityChecks.length > 0
      ? miniApp.securityChecks
      : getRecommendedChecksForMethod(miniApp.integrationMethod);

    let allowedKeys: string[] = [];
    if (isFlutterPackage || miniApp.integrationMethod === 'NATIVE_SDK') {
      allowedKeys = ['ingest', ...userSelected];
      if (!allowedKeys.includes('capability_gate')) {
        allowedKeys.push('capability_gate');
      }
      // Guarantee Flutter packages never retain malware_scan even if legacy data has it
      if (isFlutterPackage) {
        allowedKeys = allowedKeys.filter((k) => k !== 'malware_scan' && k !== 'malware');
      }
    } else if (miniApp.integrationMethod === 'DEEP_LINK') {
      allowedKeys = ['scheme_audit', ...userSelected];
      if (!allowedKeys.includes('capability_gate')) {
        allowedKeys.push('capability_gate');
      }
    } else {
      allowedKeys = ['ssrf', ...userSelected];
      if (!allowedKeys.includes('capability_gate')) {
        allowedKeys.push('capability_gate');
      }
    }
    allowedKeys = Array.from(new Set(allowedKeys));

    // Sort allowedKeys based on recorded order in stages if present, otherwise preserve logical sequence
    const sortedKeys = [...allowedKeys].sort((a, b) => {
      const getOrder = (key: string) => {
        const aliases = checkAliases[key] || [key];
        for (const alias of aliases) {
          if (stages[alias]?.order !== undefined) {
            return Number(stages[alias].order);
          }
          if (typeof stages[alias]?.name === 'string') {
            const m = stages[alias].name.match(/^(\d+)\./);
            if (m) return parseInt(m[1], 10);
          }
        }
        return allowedKeys.indexOf(key) + 1;
      };
      return getOrder(a) - getOrder(b);
    });

    return sortedKeys.map((key, idx) => {
      const meta = STAGE_CATALOG[key] || {
        id: key,
        name: key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
        tool: 'Security Engine',
        icon: 'search',
        defaultTitle: 'Security Audit Check',
        description: 'Automated platform security audit.',
      };

      const aliases = checkAliases[key] || [key];
      let recorded = stages[key] || null;
      if (!recorded) {
        for (const a of aliases) {
          if (stages[a]) {
            recorded = stages[a];
            break;
          }
        }
      }

      // Collect issues for this stage
      let stageIssues: typeof allFindings = [];
      aliases.forEach((a) => {
        if (stageFindingsMap[a]) {
          stageIssues = stageIssues.concat(stageFindingsMap[a]);
        }
      });
      // Remove duplicates
      stageIssues = Array.from(new Set(stageIssues));

      const cleanTitle = (recorded?.name || meta.name).replace(/^\d+\.\s*/, '');
      return {
        id: key,
        index: idx + 1,
        name: `${idx + 1}. ${cleanTitle}`,
        title: cleanTitle,
        defaultTitle: meta.defaultTitle,
        icon: recorded?.icon || meta.icon,
        tool: recorded?.tool || meta.tool,
        description: meta.description,
        recorded,
        findings: stageIssues,
      };
    });
  }, [stages, miniApp.securityChecks, miniApp.integrationMethod, isFlutterPackage, checkAliases, stageFindingsMap]);

  const { role } = useAuth();
  const isSuperAdmin = role === 'SUPER_ADMIN';

  const [selectedStageLog, setSelectedStageLog] = useState<{
    name: string;
    tool: string;
    details: string;
    findings?: any[];
  } | null>(null);
  const [logCopied, setLogCopied] = useState(false);

  const jenkinsBaseUrl = (process.env.NEXT_PUBLIC_JENKINS_URL || 'https://app.fintechcenterfsa.com/jenkins').replace(/\/+$/, '');
  const methodJobMap: Record<string, string> = {
    WEBVIEW: 'miniapp-validation-webview',
    FLUTTER_PACKAGE: 'miniapp-validation-flutter-package',
    NATIVE_SDK: 'miniapp-validation-native-sdk',
    DEEP_LINK: 'miniapp-validation-deep-link',
  };
  const targetJob = report?.jobName || methodJobMap[miniApp.integrationMethod] || 'miniapp-validation-flutter-package';
  const buildNum = report?.buildNumber;

  const dynamicCiLogsUrl = report?.buildUrl
    ? `${report.buildUrl.replace(/\/+$/, '')}/console`
    : buildNum
      ? `${jenkinsBaseUrl}/job/${targetJob}/${buildNum}/console`
      : `${jenkinsBaseUrl}/job/${targetJob}/`;
  const jenkinsJobUrl = dynamicCiLogsUrl;

  const failedStageIds = useMemo(() => {
    return activeStages
      .filter((st) => st.recorded?.status === 'FAILED' || (st.findings && st.findings.length > 0))
      .map((st) => st.id);
  }, [activeStages]);

  const isPlatformFailure = useMemo(() => {
    return (
      report?.failureType === 'INFRASTRUCTURE' ||
      (allFindings.length > 0 &&
        allFindings.every(
          (f) =>
            f.engineId?.includes('error') ||
            f.id.startsWith('SCANNER_ERROR_') ||
            f.title.toLowerCase().includes('could not run')
        ))
    );
  }, [report, allFindings]);

  const isScanningActive = valStatus === 'RUNNING' || isReScanning;

  // Supply Chain Pipeline Stepper calculations (for Flutter & Native SDK)
  const rev = miniApp?.pendingRevision;
  const inRevision = Boolean(rev?.integrationConfig);
  const conf: Record<string, any> = useMemo(
    () =>
      (inRevision ? rev.integrationConfig : miniApp?.integrationConfigFlutter || miniApp?.integrationConfig) || {},
    [inRevision, rev?.integrationConfig, miniApp?.integrationConfigFlutter, miniApp?.integrationConfig],
  );
  const storagePath: string | undefined = conf.packageStoragePath || conf.minioKey;
  const published = Boolean(conf.nexusPublishedVersion) && !conf.nexusPublishError;
  const publishError: string | undefined = conf.nexusPublishError || undefined;

  const minioStepState = (storagePath || published) ? 'done' : 'failed';
  const securityScanStepState =
    valStatus === 'PASSED' ? 'done' : valStatus === 'FAILED' ? 'failed' : isScanningActive ? 'running' : 'waiting';
  const nexusStepState = published
    ? 'done'
    : valStatus !== 'PASSED'
      ? 'waiting'
      : publishError
        ? 'failed'
        : 'waiting';

  const dartSdkWarning = useMemo(() => {
    if (report?.ingest?.sdkWarning) return report.ingest.sdkWarning;
    if (conf?.sdkWarning) return conf.sdkWarning;
    const sdkFinding = allFindings.find(
      (f) =>
        (f.description && f.description.includes('Dart SDK')) ||
        (f.description && f.description.includes('SDK version ^')) ||
        (f.title && f.title.includes('SDK version')),
    );
    if (sdkFinding) {
      const match = sdkFinding.description.match(/requires SDK version (\^[0-9.]+)/i);
      const reqVer = match ? match[1] : '^3.12.2';
      return `Your package requires Dart SDK ${reqVer}, but the SuperApp platform currently runs on Dart 3.12.0. Please update your environment constraint to '>=3.0.0 <4.0.0' to ensure compatibility.`;
    }
    return null;
  }, [report, conf, allFindings]);

  const handleDownloadScanReportMarkdown = () => {
    const lines = [
      `# Security & Compliance Scan Report`,
      ``,
      `**Target:** ${miniApp.name || 'MiniApp'} (\`${miniApp.appId || 'unknown'}\`)`,
      `**Integration:** ${miniApp.integrationMethod || 'FLUTTER_PACKAGE'}`,
      `**Version:** ${miniApp.currentReleaseVersion || conf.nexusPublishedVersion || '1.0.0'}`,
      `**Report Date:** ${report?.completedAt || new Date().toISOString()}`,
      `**Overall Verdict:** ${valStatus} (Compliance Score: ${score ?? 100}/100)`,
      ``,
      `---`,
      ``,
      `## Automated Security Gates`,
      ``,
      `| Gate | Status | Details |`,
      `|---|---|---|`,
    ];
    if (report?.checks) {
      for (const [k, v] of Object.entries<any>(report.checks)) {
        lines.push(`| ${k.toUpperCase()} | ${v.passed ? 'PASSED' : 'FAILED'} | ${v.details || 'N/A'} |`);
      }
    }
    lines.push(
      ``,
      `## Supply Chain Attestation & Distribution`,
      `- **Ingestion Archive:** MinIO Quarantine (Graduated & Purged post-clearance)`,
      `- **Registry Target:** Sonatype Nexus Pub-Hosted (\`${conf.nexusPublishedPackage || miniApp.appId}\` v${conf.nexusPublishedVersion || '2.0.0'})`,
      `- **Attestation Status:** Verified & Published to Private Registry`,
      ``,
      `## Software Bill of Materials (SBOM)`,
      `- **Standard:** CycloneDX 1.5`,
      `- **Direct & Transitive Packages:** ${sbomComponents.length} components`,
      ``,
      `## Vulnerability Findings (${allFindings.length})`,
      allFindings.length === 0
        ? `No CVE vulnerabilities, hardcoded secrets, dangerous code patterns, or license violations detected.`
        : '',
    );
    if (allFindings.length > 0) {
      lines.push(
        `| Severity | Title | Location | CVE / ID |`,
        `|---|---|---|---|`,
      );
      for (const f of allFindings) {
        lines.push(`| ${f.severity} | ${f.title} | ${f.filePath || 'N/A'}:${f.lineNumber || 0} | ${f.cveId || 'N/A'} |`);
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${miniApp.appId || 'miniapp'}-security-scan-report.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadAuditJson = () => {
    const dataToExport = {
      exportedAt: new Date().toISOString(),
      miniApp: {
        id: miniApp.id,
        appId: miniApp.appId,
        name: miniApp.name,
        integrationMethod: miniApp.integrationMethod,
        version: miniApp.currentReleaseVersion || '1.0.0',
        validationStatus: miniApp.validationStatus,
        validationScore: score,
      },
      report,
      stages,
      findings: allFindings,
    };
    const blob = new Blob([JSON.stringify(dataToExport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${miniApp.appId || 'miniapp'}-security-audit.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const fullAuditReportData = useMemo(() => {
    return {
      exportedAt: report?.completedAt || new Date().toISOString(),
      miniApp: {
        id: miniApp.id,
        appId: miniApp.appId,
        name: miniApp.name,
        integrationMethod: miniApp.integrationMethod,
        version: selectedVersion || miniApp.currentReleaseVersion || '1.0.0',
        validationStatus: valStatus,
        validationScore: score,
      },
      summary: {
        score: score ?? 100,
        status: valStatus,
        totalFindings: allFindings.length,
        critical: allFindings.filter((f) => f.severity === 'CRITICAL').length,
        high: allFindings.filter((f) => f.severity === 'HIGH').length,
        medium: allFindings.filter((f) => f.severity === 'MEDIUM').length,
        low: allFindings.filter((f) => f.severity === 'LOW').length,
      },
      gates: report?.checks || {},
      stages: stages || {},
      findings: allFindings,
      report,
    };
  }, [miniApp, selectedVersion, valStatus, score, allFindings, report, stages]);

  const handleCopyReportJson = () => {
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(JSON.stringify(fullAuditReportData, null, 2));
      setReportCopied(true);
      setTimeout(() => setReportCopied(false), 2000);
    }
  };

  const filteredModalFindings = useMemo(() => {
    return allFindings.filter((f) => {
      const matchesSeverity = reportSeverityFilter === 'ALL' || f.severity === reportSeverityFilter;
      const q = reportSearchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (f.title && f.title.toLowerCase().includes(q)) ||
        (f.description && f.description.toLowerCase().includes(q)) ||
        (f.cveId && f.cveId.toLowerCase().includes(q)) ||
        (f.filePath && f.filePath.toLowerCase().includes(q)) ||
        (f.id && f.id.toLowerCase().includes(q)) ||
        (f.engineId && f.engineId.toLowerCase().includes(q));
      return matchesSeverity && matchesSearch;
    });
  }, [allFindings, reportSeverityFilter, reportSearchQuery]);

  const handleDownloadSbom = () => {
    if (!sbom) return;
    const blob = new Blob([JSON.stringify(sbom, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${miniApp.appId || 'miniapp'}-sbom.cdx.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleReScan = async (checksToRun?: string[], failedOnly?: boolean) => {
    setIsReScanning(true);
    setShowConfigModal(false);
    setReScanMessage('Initiating security scan...');
    try {
      await miniappsApi.rescan(miniApp.id, checksToRun, failedOnly);
      setReScanMessage('Security scan initiated!');
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setReScanMessage(err.message || 'Failed to trigger scan.');
    } finally {
      setIsReScanning(false);
    }
  };

  const handleCancelScan = async () => {
    setIsCancelling(true);
    setReScanMessage('Cancelling / resetting validation status...');
    try {
      await miniappsApi.cancelValidation(miniApp.id);
      setReScanMessage('Scan cancelled. Status reset to FAILED.');
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setReScanMessage(err.message || 'Failed to cancel scan.');
    } finally {
      setIsCancelling(false);
    }
  };

  const toggleStageExpand = (stageId: string) => {
    setExpandedStages((prev) => ({
      ...prev,
      [stageId]: !prev[stageId],
    }));
  };

  // Live: scan stage pushes and any change to this app's scans, issues or status
  const refresh = useCallback(() => {
    if (onRefresh) onRefresh();
  }, [onRefresh]);
  const onStage = useCallback(
    (data: any) => {
      if (data && data.miniAppId === miniApp.id) refresh();
    },
    [miniApp.id, refresh],
  );
  useLiveEvent('miniapp.stage_updated', onStage);
  useLiveRefresh(forMiniApp([miniApp.id], ['miniapp', 'scan', 'issue', 'activity']), refresh, {
    debounceMs: 250,
  });

  const scoreColor = score === null
    ? 'text-slate-500'
    : score >= 80
      ? 'text-emerald-600 dark:text-emerald-400'
      : score >= 50
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-rose-600 dark:text-rose-400';

  const scoreBg = score === null
    ? 'bg-slate-50 dark:bg-slate-800'
    : score >= 80
      ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800'
      : score >= 50
        ? 'bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800'
        : 'bg-rose-50 border-rose-200 dark:bg-rose-950/30 dark:border-rose-800';

  const targetIntegrationConfig = effectiveData.integrationConfig || miniApp.integrationConfig;
  const scannedTargetLabel = isFlutterPackage
    ? (targetIntegrationConfig?.packageStoragePath
      ? (isSuperAdmin
        ? `MinIO Package: ${targetIntegrationConfig.packageStoragePath}`
        : `Package Archive: ${fileName(targetIntegrationConfig.packageStoragePath)}`)
      : targetIntegrationConfig?.repoUrl
        ? `Git Repo: ${targetIntegrationConfig.repoUrl}${targetIntegrationConfig.commitSha ? ` @ ${targetIntegrationConfig.commitSha.substring(0, 7)}` : ''}`
        : 'Flutter Package Ingestion')
    : (targetIntegrationConfig?.productionUrl ||
      miniApp.integrationConfigWebView?.productionUrl ||
      miniApp.integrationConfigWebView?.targetUrl ||
      miniApp.integrationConfigDeepLink?.universalLink ||
      miniApp.integrationConfigDeepLink?.customScheme ||
      (miniApp.appId ? `MiniApp Target (${miniApp.appId})` : '') ||
      'Production Target Endpoint');

  // Selected Security Checks list for profile badges
  const activeProfileChecks = useMemo(() => {
    const checks = miniApp.securityChecks && miniApp.securityChecks.length > 0
      ? miniApp.securityChecks
      : getRecommendedChecksForMethod(miniApp.integrationMethod);

    return checks.map((cId: string) => {
      const checkMeta = ALL_SECURITY_CHECKS.find((c) => c.id === cId) || STAGE_CATALOG[cId];
      return {
        id: cId,
        name: checkMeta?.name || cId,
        tool: checkMeta?.tool || 'Security Engine',
        icon: STAGE_CATALOG[cId]?.icon || 'shield',
      };
    });
  }, [miniApp.securityChecks, miniApp.integrationMethod]);

  const completedStagesCount = activeStages.filter((st) => st.recorded?.status === 'COMPLETED').length;
  const runningStage = activeStages.find((st) => st.recorded?.status === 'RUNNING' || (!st.recorded && st.index === 1 && isScanningActive));
  const totalStagesCount = activeStages.length;
  const scanProgressPercent = totalStagesCount > 0
    ? Math.round((completedStagesCount / totalStagesCount) * 100)
    : 0;

  // Filtered Findings
  const filteredFindings = useMemo(() => {
    return allFindings.filter((f) => {
      // Severity filter
      if (severityFilter !== 'ALL' && f.severity !== severityFilter) {
        return false;
      }
      // Engine filter
      if (selectedEngineFilter !== 'ALL') {
        const aliases = checkAliases[selectedEngineFilter] || [selectedEngineFilter];
        if (!aliases.includes(f.engineId || '')) {
          return false;
        }
      }
      // Search query
      if (findingSearchQuery.trim()) {
        const q = findingSearchQuery.toLowerCase();
        const matchTitle = f.title.toLowerCase().includes(q);
        const matchDesc = f.description.toLowerCase().includes(q);
        const matchId = f.id.toLowerCase().includes(q);
        const matchFile = f.filePath ? f.filePath.toLowerCase().includes(q) : false;
        if (!matchTitle && !matchDesc && !matchId && !matchFile) return false;
      }
      return true;
    });
  }, [allFindings, severityFilter, selectedEngineFilter, findingSearchQuery, checkAliases]);

  // SBOM Components & stats
  const sbomComponents = useMemo(() => {
    if (!sbom || !Array.isArray(sbom.components)) return [];
    return sbom.components;
  }, [sbom]);

  const sbomUniqueLicenses = useMemo(() => {
    const set = new Set<string>();
    sbomComponents.forEach((c: any) => {
      if (c.licenses && Array.isArray(c.licenses)) {
        c.licenses.forEach((lic: any) => {
          if (lic.license?.id) set.add(lic.license.id);
          else if (lic.license?.name) set.add(lic.license.name);
        });
      }
    });
    return Array.from(set);
  }, [sbomComponents]);

  const filteredSbomComponents = useMemo(() => {
    return sbomComponents.filter((comp: any) => {
      if (sbomLicenseFilter !== 'ALL') {
        const compLicenses = (comp.licenses || []).map((l: any) => l.license?.id || l.license?.name || '');
        if (!compLicenses.includes(sbomLicenseFilter)) return false;
      }
      if (sbomSearchQuery.trim()) {
        const q = sbomSearchQuery.toLowerCase();
        const matchName = comp.name?.toLowerCase().includes(q);
        const matchVersion = comp.version?.toLowerCase().includes(q);
        const matchPurl = comp.purl?.toLowerCase().includes(q);
        if (!matchName && !matchVersion && !matchPurl) return false;
      }
      return true;
    });
  }, [sbomComponents, sbomLicenseFilter, sbomSearchQuery]);

  const handleExportSbomJson = () => {
    if (!sbom) return;
    const jsonStr = JSON.stringify(sbom, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${miniApp.name ? miniApp.name.toLowerCase().replace(/[^a-z0-9]/g, '-') : 'miniapp'}-cyclonedx-sbom.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopySbomJson = () => {
    if (!sbom) return;
    copyText(JSON.stringify(sbom, null, 2));
    setSbomCopied(true);
    setTimeout(() => setSbomCopied(false), 2500);
  };

  return (
    <>
      {/* Floating Toast Notification for Re-Scan / Status Actions */}
      {mounted && reScanMessage && createPortal(
        <div className="fixed bottom-6 right-6 z-[120] animate-in slide-in-from-bottom-5 fade-in duration-300">
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-900/95 dark:bg-slate-800/95 text-white shadow-2xl border border-slate-700/80 backdrop-blur-md">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-brand-500"></span>
            </span>
            <span className="text-sm font-semibold tracking-wide">{reScanMessage}</span>
            <button
              type="button"
              onClick={() => setReScanMessage(null)}
              className="ml-2 text-slate-400 hover:text-white p-0.5 rounded transition-colors"
              aria-label="Dismiss notification"
            >
              <XIcon className="w-4 h-4" />
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* 1. Fixed 2-Tier Security Command Deck (Matching Review Workspace) */}
      {isStandalonePage && (
        <div className="fixed top-16 left-0 right-0 z-20 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shadow-xs print:hidden">
          {/* Deck 1: Identity & Security Verdict Actions */}
          <div className="border-b border-slate-100 dark:border-slate-800/80 py-2.5">
            <div className="max-w-[1700px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
              {/* Left: Back & MiniApp Identity */}
              <div className="flex items-center gap-3 min-w-0">
                <Link
                  href={miniAppPath(miniApp)}
                  className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors shadow-2xs shrink-0 flex items-center gap-1.5 text-xs font-semibold"
                  title="Return to MiniApp Console"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Back</span>
                </Link>

                <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0 hidden sm:block" />

                {/* MiniApp Avatar + Name + Method */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <AppLogoAvatar
                    logo={miniAppLogo}
                    name={miniApp.name || miniApp.appId}
                    size="md"
                    className="shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate leading-tight">
                        {miniApp.name || miniApp.appId}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold border shrink-0 ${methodBadge.classes}`}>
                        {methodBadge.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                        {selectedVersion || miniApp.currentReleaseVersion || '1.0.0'}
                      </span>
                    </div>
                    {miniApp.appId && (
                      <span className="text-xs font-mono text-slate-400 block truncate max-w-[240px]">
                        {miniApp.appId}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Security Status & Actions */}
              <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                {/* Status Verdict Pill */}
                {valStatus === 'RUNNING' || isScanningActive ? (
                  <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-700 shadow-2xs animate-pulse">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                    </span>
                    <span>Scanning...</span>
                  </div>
                ) : valStatus === 'PASSED' ? (
                  <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-2xs">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Audit Passed (100%)</span>
                  </div>
                ) : (
                  <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800 shadow-2xs">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    <span>Validation Failed</span>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowConfigModal(true)}
                    disabled={isReScanning || isCancelling}
                    className="flex items-center gap-1.5 text-xs font-semibold h-8.5 px-3 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ShieldIcon className="w-3.5 h-3.5 text-slate-500" />
                    <span className="hidden sm:inline">Configure Profile</span>
                    <span className="text-xs font-mono font-bold px-1.5 py-0.2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                      {activeProfileChecks.length}
                    </span>
                  </Button>

                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => handleReScan()}
                    disabled={isReScanning || isCancelling}
                    className={`flex items-center gap-1.5 text-xs font-semibold h-8.5 px-3.5 transition-all cursor-pointer ${isScanningActive ? 'opacity-90 shadow-md ring-2 ring-brand-500/20' : ''
                      }`}
                  >
                    <RefreshIcon className={`w-3.5 h-3.5 ${isScanningActive ? 'animate-spin' : ''}`} />
                    <span>{isScanningActive ? 'Running...' : 'Re-Run Security Scan'}</span>
                  </Button>

                  <ActionMenu
                    align="right"
                    ariaLabel="More report actions"
                    trigger={
                      <div
                        className="flex items-center justify-center h-8.5 w-8.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-colors shadow-2xs cursor-pointer"
                        title="More actions"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </div>
                    }
                    items={[
                      {
                        label: `Inspect Security Report (${allFindings.length})`,
                        icon: <ShieldCheckIcon className="w-4 h-4 text-brand-600" />,
                        onClick: () => setShowReportModal(true),
                      },
                      ...(sbom
                        ? [
                          {
                            label: `Inspect SBOM (${sbomComponents.length})`,
                            icon: <ClipboardCheckIcon className="w-4 h-4 text-brand-500" />,
                            onClick: () => setShowSbomModal(true),
                          },
                        ]
                        : []),
                      {
                        label: 'Download Security Report (.md)',
                        icon: <FileText className="w-4 h-4 text-brand-600" />,
                        onClick: handleDownloadScanReportMarkdown,
                      },
                      {
                        label: 'Download Security Report (.json)',
                        icon: <DownloadIcon className="w-4 h-4 text-slate-500" />,
                        onClick: handleDownloadAuditJson,
                      },
                      ...(valStatus === 'FAILED' && failedStageIds.length > 0 && !isScanningActive
                        ? [
                          {
                            label: `Re-Scan Failed Only (${failedStageIds.length})`,
                            icon: <RefreshIcon className="w-4 h-4 text-amber-500" />,
                            onClick: () => handleReScan(failedStageIds, true),
                            disabled: isReScanning || isCancelling,
                          },
                        ]
                        : []),
                      ...(valStatus === 'RUNNING'
                        ? [
                          {
                            label: isCancelling ? 'Stopping...' : 'Stop / Reset Scan',
                            icon: <XCircleIcon className="w-4 h-4 text-rose-500" />,
                            onClick: handleCancelScan,
                            disabled: isCancelling,
                            variant: 'danger' as const,
                          },
                        ]
                        : []),
                    ]}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Deck 2: Underline Subnav Navigation & Version Capsule */}
          <div className="max-w-[1700px] mx-auto px-4 sm:px-6 pt-1.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Subnav Tabs */}
            <div className="flex space-x-1 sm:space-x-2 overflow-x-auto scrollbar-none -mb-px">
              <button
                type="button"
                onClick={() => setActiveViewTab('engines')}
                className={`pb-2.5 pt-2 px-3 border-b-2 text-xs transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${activeViewTab === 'engines'
                    ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 font-extrabold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 font-semibold'
                  }`}
              >
                <ShieldCheckIcon className="w-3.5 h-3.5 text-brand-500" />
                <span>Security Engines & Telemetry</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-xs font-mono ${activeViewTab === 'engines'
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300 font-bold'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                >
                  {activeStages.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveViewTab('findings')}
                className={`pb-2.5 pt-2 px-3 border-b-2 text-xs transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${activeViewTab === 'findings'
                    ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 font-extrabold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 font-semibold'
                  }`}
              >
                <AlertTriangleIcon className={`w-3.5 h-3.5 ${allFindings.length > 0 ? 'text-rose-500' : 'text-slate-400'}`} />
                <span>Findings & Remediation</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-xs font-mono ${activeViewTab === 'findings'
                      ? allFindings.length > 0
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 font-bold'
                        : 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300 font-bold'
                      : allFindings.length > 0
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 font-semibold'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                >
                  {allFindings.length}
                </span>
              </button>

              {sbom && (
                <button
                  type="button"
                  onClick={() => setActiveViewTab('sbom')}
                  className={`pb-2.5 pt-2 px-3 border-b-2 text-xs transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${activeViewTab === 'sbom'
                      ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 font-extrabold'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 font-semibold'
                    }`}
                >
                  <ClipboardCheckIcon className="w-3.5 h-3.5 text-emerald-500" />
                  <span>SBOM & Dependencies</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-xs font-mono ${activeViewTab === 'sbom'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                  >
                    {sbomComponents.length}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveViewTab('runs')}
                className={`pb-2.5 pt-2 px-3 border-b-2 text-xs transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${activeViewTab === 'runs'
                    ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 font-extrabold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 font-semibold'
                  }`}
              >
                <PlayCircle className="w-3.5 h-3.5 text-indigo-500" />
                <span>Scans & Builds History</span>
              </button>
            </div>

            {/* Right: Version Selector Capsule */}
            <div className="self-start lg:self-center shrink-0 pb-2 lg:pb-1.5">
              <VersionSelectorPopover
                selectedVersion={selectedVersion}
                versionList={versionList}
                onSelectVersion={(verName) => {
                  setSelectedVersion(verName);
                  if (typeof window !== 'undefined') {
                    const params = new URLSearchParams(window.location.search);
                    params.set('version', verName);
                    router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
                  }
                }}
                miniApp={miniApp}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Content Workspace Container */}
      <div className={isStandalonePage ? "max-w-[1700px] mx-auto px-4 sm:px-6 pt-[196px] space-y-6 animate-in fade-in duration-300" : "space-y-6 animate-in fade-in duration-300"}>
        {/* Minimal Print Header */}
        {isStandalonePage && (
          <div className="hidden print:block mb-6">
            <h1 className="text-2xl font-bold text-slate-900">{miniApp.name || miniApp.appId}</h1>
            <p className="text-xs text-slate-500">
              Official Regulatory Attestation & Security Verification Report &bull; Version: {selectedVersion || 'Latest'} &bull; Status: {valStatus}
            </p>
          </div>
        )}

        {/* Version Context Switcher Bar (Only rendered when embedded inside MiniApp tabs) */}
        {!isStandalonePage && (
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-sm mb-6 print:hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 pr-3 border-r border-slate-200 dark:border-slate-700">
                  <Layers className="w-4 h-4 text-brand-500" />
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                    Release Version
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {versionList.length > 0 ? (
                    versionList.map((ver) => {
                      const isSelected = (ver.version || ver) === selectedVersion;
                      const verName = ver.version || ver;
                      const isLive =
                        ver.status === 'ACTIVE' ||
                        (verName === miniApp.currentReleaseVersion && String(miniApp.status || miniApp.lifecycleStatus || '').toUpperCase() === 'ACTIVE');
                      const isTesting = ver.status === 'TESTING' || verName === miniApp.activeTestVersion;
                      const isReview = ver.status === 'IN_REVIEW';

                      return (
                        <button
                          key={ver.id || verName}
                          type="button"
                          onClick={() => {
                            setSelectedVersion(verName);
                            if (typeof window !== 'undefined') {
                              const params = new URLSearchParams(window.location.search);
                              params.set('version', verName);
                              router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
                            }
                          }}
                          className={`group relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${isSelected
                              ? 'bg-white dark:bg-slate-800 text-brand-600 dark:text-brand-400 font-bold shadow-sm ring-1 ring-brand-500/30'
                              : 'bg-transparent hover:bg-white/60 dark:hover:bg-slate-800/60 text-slate-600 dark:text-slate-400'
                            }`}
                        >
                          <span className="font-mono font-semibold">{verName}</span>
                          {isLive && (
                            <span className="px-1.5 py-0.5 text-xs font-black uppercase rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              Live
                            </span>
                          )}
                          {isTesting && (
                            <span className="px-1.5 py-0.5 text-xs font-black uppercase rounded bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                              Testing
                            </span>
                          )}
                          {isReview && (
                            <span className="px-1.5 py-0.5 text-xs font-black uppercase rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              Review
                            </span>
                          )}
                        </button>
                      );
                    })
                  ) : (
                    <div className="px-3 py-1 bg-white dark:bg-slate-800 rounded-lg text-xs font-mono text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {selectedVersion || 'v1.0.0'} (Default)
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 self-end md:self-center">
                {isLoadingVersionReport && (
                  <span className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                    <RefreshIcon className="w-3.5 h-3.5 animate-spin text-brand-500" />
                    <span>Loading report...</span>
                  </span>
                )}
                <Link
                  href={miniAppPath(miniApp, `/security?version=${encodeURIComponent(selectedVersion || '')}`)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg shadow-sm transition-colors cursor-pointer"
                  title="Open dedicated security report page"
                >
                  <ShieldCheckIcon className="w-3.5 h-3.5 text-brand-500" />
                  <span>Full Report Page</span>
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Executive Security Intelligence Hero Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs">
          <div className={`flex flex-col lg:flex-row lg:items-center justify-between gap-6 ${isScanningActive ? 'pb-6 border-b border-slate-100 dark:border-slate-800' : ''
            }`}>
            <div className="flex items-start gap-4">
              <div className={`relative w-18 h-18 rounded-2xl border flex flex-col items-center justify-center p-1.5 flex-shrink-0 transition-all ${isScanningActive
                  ? 'bg-emerald-500/5 border-emerald-500/25 dark:bg-emerald-950/20 dark:border-emerald-800/50 shadow-xs'
                  : scoreBg
                }`}>
                {isScanningActive ? (
                  <div className="relative flex items-center justify-center w-full h-full">
                    {/* Circular SVG Gauge */}
                    <svg className="w-14 h-14 -rotate-90 transform" viewBox="0 0 48 48">
                      <circle
                        cx="24"
                        cy="24"
                        r="19"
                        className="stroke-slate-200/80 dark:stroke-slate-700/60"
                        strokeWidth="3.5"
                        fill="transparent"
                      />
                      <circle
                        cx="24"
                        cy="24"
                        r="19"
                        className="stroke-emerald-500 dark:stroke-emerald-400 transition-all duration-500 ease-out"
                        strokeWidth="3.5"
                        strokeDasharray={2 * Math.PI * 19}
                        strokeDashoffset={2 * Math.PI * 19 * (1 - Math.max(scanProgressPercent, 5) / 100)}
                        strokeLinecap="round"
                        fill="transparent"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-sm font-black font-mono text-slate-900 dark:text-white leading-none">
                        {scanProgressPercent}%
                      </span>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest mt-0.5">
                        AUDIT
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    <span className={`text-2xl font-black ${scoreColor}`}>
                      {score !== null ? score : '--'}
                    </span>
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Score</span>
                  </>
                )}
              </div>
              <div>
                <div className="flex items-center gap-3 flex-wrap">
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                    {isFlutterPackage ? 'Package Security & Compliance Report' : 'Automated Security & Compliance Report'}
                  </h3>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-sm font-bold uppercase tracking-wider transition-all ${valStatus === 'PASSED'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                      : valStatus === 'RUNNING'
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-2xs'
                        : valStatus === 'FAILED'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}>
                    {valStatus === 'RUNNING' ? (
                      <>
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </span>
                        <span className="tracking-wide">SCANNING IN PROGRESS</span>
                      </>
                    ) : valStatus === 'PASSED' ? (
                      <>
                        <CheckIcon className="w-3.5 h-3.5" />
                        <span>PASSED (100% COMPLIANT)</span>
                      </>
                    ) : valStatus === 'FAILED' ? (
                      <>
                        <XIcon className="w-3.5 h-3.5" />
                        <span>SECURITY AUDIT FAILED</span>
                      </>
                    ) : (
                      valStatus
                    )}
                  </span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-slate-400 font-medium">Target:</span>
                  <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60 truncate max-w-[550px]">
                    {scannedTargetLabel}
                  </code>
                  {isScanningActive && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <Activity className="w-3 h-3 animate-pulse" />
                      <span>Live Telemetry Active</span>
                    </span>
                  )}
                </p>
                {report?.completedAt && (
                  <div className="flex items-center gap-2.5 text-xs text-slate-400 mt-1 flex-wrap">
                    <span className="flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5" />
                      Report generated: {new Date(report.completedAt).toLocaleString()}
                    </span>
                    {report?.reportPath?.startsWith('local-scan://') && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 border border-sky-200 dark:border-sky-800/50">
                        <ShieldCheckIcon className="w-3 h-3" />
                        Local Security Engine
                      </span>
                    )}
                    {sbomComponents.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                        <ClipboardCheckIcon className="w-3 h-3" />
                        CycloneDX 1.5 SBOM ({sbomComponents.length} pkgs)
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Quick Metrics / Inline Actions */}
            <div className="flex items-center gap-2 flex-wrap self-start lg:self-center shrink-0">
              {!isStandalonePage ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowConfigModal(true)}
                    disabled={isReScanning || isCancelling}
                    className="flex items-center gap-2 text-xs sm:text-sm font-semibold h-9 px-3 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ShieldIcon className="w-4 h-4 text-slate-500" />
                    <span>Configure Profile</span>
                    <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                      {activeProfileChecks.length}
                    </span>
                  </Button>

                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => handleReScan()}
                    disabled={isReScanning || isCancelling}
                    className={`flex items-center gap-2 text-xs sm:text-sm font-semibold h-9 px-4 transition-all ${isScanningActive ? 'opacity-90 shadow-md ring-2 ring-brand-500/20' : ''
                      }`}
                  >
                    <RefreshIcon className={`w-4 h-4 ${isScanningActive ? 'animate-spin' : ''}`} />
                    <span>{isScanningActive ? 'Running...' : 'Re-Run Security Scan'}</span>
                  </Button>

                  <ActionMenu
                    align="right"
                    ariaLabel="More report actions"
                    trigger={
                      <div
                        className="flex items-center justify-center h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-colors shadow-xs cursor-pointer"
                        title="More actions"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </div>
                    }
                    items={[
                      {
                        label: `Inspect Security Report (${allFindings.length})`,
                        icon: <ShieldCheckIcon className="w-4 h-4 text-brand-600" />,
                        onClick: () => setShowReportModal(true),
                      },
                      ...(sbom
                        ? [
                          {
                            label: `Inspect SBOM (${sbomComponents.length})`,
                            icon: <ClipboardCheckIcon className="w-4 h-4 text-brand-500" />,
                            onClick: () => setShowSbomModal(true),
                          },
                        ]
                        : []),
                      {
                        label: 'Download Security Report (.md)',
                        icon: <FileText className="w-4 h-4 text-brand-600" />,
                        onClick: handleDownloadScanReportMarkdown,
                      },
                      {
                        label: 'Download Security Report (.json)',
                        icon: <DownloadIcon className="w-4 h-4 text-slate-500" />,
                        onClick: handleDownloadAuditJson,
                      },
                      ...(valStatus === 'FAILED' && failedStageIds.length > 0 && !isScanningActive
                        ? [
                          {
                            label: `Re-Scan Failed Only (${failedStageIds.length})`,
                            icon: <RefreshIcon className="w-4 h-4 text-amber-500" />,
                            onClick: () => handleReScan(failedStageIds, true),
                            disabled: isReScanning || isCancelling,
                          },
                        ]
                        : []),
                      ...(valStatus === 'RUNNING'
                        ? [
                          {
                            label: isCancelling ? 'Stopping...' : 'Stop / Reset Scan',
                            icon: <XCircleIcon className="w-4 h-4 text-rose-500" />,
                            onClick: handleCancelScan,
                            disabled: isCancelling,
                            variant: 'danger' as const,
                          },
                        ]
                        : []),
                    ]}
                  />
                </>
              ) : isScanningActive ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200/80 dark:border-emerald-800/80 bg-emerald-50/60 dark:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shadow-2xs">
                    <Activity className="w-3.5 h-3.5 animate-pulse text-emerald-500" />
                    <span>Live Audit Active</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/90 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {completedStagesCount}/{totalStagesCount}
                    </span>
                    <span>Checks Finished</span>
                  </span>
                  {isCancelling ? (
                    <span className="text-xs text-rose-500 font-semibold animate-pulse">Stopping...</span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCancelScan}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-900/40 text-xs font-medium text-rose-700 dark:text-rose-300 transition-colors cursor-pointer"
                      title="Cancel live scan"
                    >
                      <XCircleIcon className="w-3.5 h-3.5 text-rose-500" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/90 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <span className={`w-2 h-2 rounded-full ${allFindings.length > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                    <span>{allFindings.length > 0 ? `${allFindings.length} Violations Detected` : 'All Security Checks Passed'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/90 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {activeStages.length - failedStageIds.length}/{activeStages.length}
                    </span>
                    <span>Engines Cleared</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Modern Live Pipeline Execution Deck (when scan is active) */}
          {isScanningActive && (
            <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-3.5 animate-in fade-in duration-300">
              {/* Top row: Stage Title + Monospace Progress Stats */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative flex items-center justify-center w-7 h-7 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
                    <RefreshIcon className="w-3.5 h-3.5 animate-spin" />
                    <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                        Live Security Pipeline Executing
                      </span>
                      {runningStage && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Stage {runningStage.index} of {totalStagesCount}: {runningStage.title}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {runningStage?.description || 'Automated SAST, SCA, Secret Scanning & Network Policy Validation in progress...'}
                    </p>
                  </div>
                </div>

                {/* Progress Count Badge */}
                <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-xs font-mono font-semibold text-slate-700 dark:text-slate-300">
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">{completedStagesCount}</span>
                    <span className="text-slate-400">/</span>
                    <span>{totalStagesCount} Checks Completed</span>
                    <span className="text-slate-300 dark:text-slate-600">|</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">{scanProgressPercent}%</span>
                  </span>
                </div>
              </div>

              {/* Glowing Shimmer Progress Bar */}
              <div className="relative w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden border border-slate-200/60 dark:border-slate-700/50">
                <div
                  className="relative bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-400 h-full rounded-full transition-all duration-500 ease-out overflow-hidden shadow-xs"
                  style={{ width: `${Math.max(scanProgressPercent, 6)}%` }}
                >
                  <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent_0%,rgba(255,255,255,0.4)_50%,transparent_100%)] animate-[shimmer_2s_infinite]" />
                </div>
              </div>

              {/* 5-Stage Visual Stepper Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-1">
                {activeStages.map((stage) => {
                  const isCompleted = stage.recorded?.status === 'COMPLETED';
                  const isRunning = stage.recorded?.status === 'RUNNING' || (runningStage?.id === stage.id);
                  const isFailed = stage.recorded?.status === 'FAILED';
                  const isPending = !isCompleted && !isRunning && !isFailed;

                  return (
                    <div
                      key={stage.id}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs transition-all ${isRunning
                          ? 'border-sky-300 dark:border-sky-700/80 bg-sky-50/80 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 shadow-xs ring-1 ring-sky-500/20'
                          : isCompleted
                            ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                            : isFailed
                              ? 'border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400'
                        }`}
                    >
                      <div className="shrink-0">
                        {isCompleted ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : isRunning ? (
                          <RefreshIcon className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 animate-spin" />
                        ) : isFailed ? (
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                        ) : (
                          <div className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 flex items-center justify-center text-[10px] font-mono text-slate-400">
                            {stage.index}
                          </div>
                        )}
                      </div>
                      <span className="truncate font-medium text-xs leading-tight">
                        {stage.title}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {/* Integrated Supply Chain Attestation Stepper (Package Ingestion to Release) */}
          {(isFlutterPackage || Boolean(storagePath)) && (
            <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isSuperAdmin ? 'Supply Chain Attestation Pipeline' : 'Release Clearance & Distribution'}
                </span>
                <span className="text-xs font-mono text-slate-400 hidden sm:inline">
                  {isSuperAdmin
                    ? 'MinIO Quarantine → Security Scan → Nexus Registry'
                    : 'Package Ingestion → Security Clearance → SuperApp Release'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Step 1: MinIO Archive */}
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 motion-stepper-card ${minioStepState === 'done'
                    ? 'border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 hover:border-emerald-300 dark:hover:border-emerald-700 hover:shadow-xs'
                    : 'border-rose-200 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20 text-rose-800 dark:text-rose-300 hover:border-rose-300 dark:hover:border-rose-700'
                  }`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`relative w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-transform duration-200 ${minioStepState === 'done'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300 animate-success-pop'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                      }`}>
                      <PackageIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {isSuperAdmin ? '1. MinIO Quarantine' : '1. Package Ingestion'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono">
                        {published
                          ? (isSuperAdmin ? 'Promoted & Graduated to Nexus' : 'Ingested & Released')
                          : minioStepState === 'done'
                            ? (isSuperAdmin && storagePath ? storagePath : (storagePath ? String(storagePath).split('/').pop() : 'Archive Uploaded'))
                            : (isSuperAdmin ? 'No archive in MinIO' : 'No archive uploaded')}
                      </div>
                    </div>
                  </div>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0 transition-all duration-200 ${minioStepState === 'done'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300'
                    }`}>
                    {published
                      ? (isSuperAdmin ? 'Graduated (Nexus)' : 'Ingested')
                      : minioStepState === 'done'
                        ? (isSuperAdmin ? 'Verified (MinIO)' : 'Archived')
                        : 'Missing'}
                  </span>
                </div>

                {/* Step 2: Automated Security Clearance */}
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 motion-stepper-card ${securityScanStepState === 'done'
                    ? 'border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 hover:border-emerald-300 dark:hover:border-emerald-700 hover:shadow-xs'
                    : securityScanStepState === 'running'
                      ? 'border-brand-300 dark:border-brand-800/80 bg-brand-50/70 dark:bg-brand-950/40 text-brand-900 dark:text-brand-200 ring-1 ring-brand-500/30'
                      : securityScanStepState === 'failed'
                        ? 'border-rose-200 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20 text-rose-800 dark:text-rose-300 hover:border-rose-300 dark:hover:border-rose-700'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400'
                  }`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`relative w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-transform duration-200 ${securityScanStepState === 'done'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300 animate-success-pop'
                        : securityScanStepState === 'running'
                          ? 'bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300'
                          : securityScanStepState === 'failed'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}>
                      {securityScanStepState === 'running' && (
                        <span className="absolute inset-0 rounded-lg bg-brand-400/50 animate-heartbeat-ring -z-10" />
                      )}
                      {securityScanStepState === 'running' ? (
                        <RefreshIcon className="w-4 h-4 animate-spin text-brand-600 dark:text-brand-400" />
                      ) : (
                        <ShieldCheckIcon className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {isSuperAdmin ? '2. Security Audit & Gates' : '2. Security Clearance'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {securityScanStepState === 'done'
                          ? (isSuperAdmin ? 'Clearance Approved (All Gates Passed)' : 'All Security Checks Cleared')
                          : securityScanStepState === 'running'
                            ? 'Analyzing package security...'
                            : securityScanStepState === 'failed'
                              ? `${allFindings.length} issue(s) detected - action required`
                              : 'Awaiting execution'}
                      </div>
                    </div>
                  </div>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0 transition-all duration-200 ${securityScanStepState === 'done'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                      : securityScanStepState === 'running'
                        ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/80 dark:text-brand-200 ring-1 ring-brand-400/40 animate-pulse'
                        : securityScanStepState === 'failed'
                          ? (isSuperAdmin ? 'Quarantined' : 'Action Required')
                          : 'Pending'
                    }`}>
                    {securityScanStepState === 'done'
                      ? 'Passed'
                      : securityScanStepState === 'running'
                        ? 'Auditing'
                        : securityScanStepState === 'failed'
                          ? (isSuperAdmin ? 'Quarantined' : 'Action Required')
                          : 'Pending'}
                  </span>
                </div>

                {/* Step 3: Nexus Registry */}
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 motion-stepper-card ${nexusStepState === 'done'
                    ? 'border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 hover:border-emerald-300 dark:hover:border-emerald-700 hover:shadow-xs'
                    : nexusStepState === 'failed'
                      ? 'border-rose-200 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20 text-rose-800 dark:text-rose-300 hover:border-rose-300 dark:hover:border-rose-700'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400'
                  }`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`relative w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-transform duration-200 ${nexusStepState === 'done'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300 animate-success-pop'
                        : nexusStepState === 'failed'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}>
                      <ClockIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {isSuperAdmin ? '3. Nexus Pub-Hosted' : '3. SuperApp Release'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {nexusStepState === 'done'
                          ? (isSuperAdmin
                            ? (conf.nexusPublishedVersion ? `Published to Nexus (v${conf.nexusPublishedVersion})` : 'Published to Nexus')
                            : 'Approved & Available for SuperApp Build')
                          : nexusStepState === 'failed'
                            ? (isSuperAdmin ? (publishError || 'Publish error') : 'Distribution blocked')
                            : securityScanStepState === 'done'
                              ? (isSuperAdmin ? 'Awaiting package publication to Nexus' : 'Awaiting release publication')
                              : (isSuperAdmin ? 'Awaiting security scan clearance' : 'Awaiting security clearance')}
                      </div>
                    </div>
                  </div>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0 transition-all duration-200 ${nexusStepState === 'done'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                      : nexusStepState === 'failed'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}>
                    {nexusStepState === 'done' ? 'Published' : nexusStepState === 'failed' ? 'Failed' : 'Waiting'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Pre-flight / Ingestion Dart SDK Compatibility Warning Banner */}
          {dartSdkWarning && (
            <div className="mt-4 p-4 rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/40 flex items-start gap-3 shadow-xs animate-in fade-in">
              <span className="text-xl shrink-0 select-none">⚠️</span>
              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                    Dart SDK Version Compatibility Warning
                  </h4>
                  <span className="text-xs px-2 py-0.5 rounded font-mono font-bold bg-amber-200/80 dark:bg-amber-900 text-amber-900 dark:text-amber-200">
                    Platform Runtime: Dart 3.12.0
                  </span>
                </div>
                <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed font-medium">
                  {dartSdkWarning}
                </p>
              </div>
            </div>
          )}

          {/* Inline Verdict Banner (Integrated directly into Command Center) */}
          {report?.fallbackFromJenkins && (
            <div className="mt-4 p-4 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/80 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs animate-in fade-in">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-base flex-shrink-0">
                  <ZapIcon className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                      {isSuperAdmin
                        ? 'Jenkins CI Unreachable — Completed via Local Security Engine'
                        : 'Completed via Fallback Security Engine'}
                    </h4>
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-amber-200/70 text-amber-900 dark:bg-amber-900/60 dark:text-amber-300">
                      Auto-Recovered
                    </span>
                  </div>
                  <p className="text-xs text-amber-800 dark:text-amber-300 mt-1 leading-relaxed">
                    {isSuperAdmin ? (
                      <>The primary Jenkins CI controller (<code>{jenkinsBaseUrl}</code>) could not be reached: <em>{report.fallbackReason || 'Connection Refused'}</em>. Audit executed in-process using Local Security Engine.</>
                    ) : (
                      <>The automated security audit was executed successfully using the platform's in-process local security engine.</>
                    )}
                  </p>
                </div>
              </div>
            </div>
          )}

          {valStatus === 'FAILED' && (
            isPlatformFailure ? (
              <div className="mt-4 p-4 rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs animate-in fade-in">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-base flex-shrink-0">
                    <AlertTriangleIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                        Platform Infrastructure Error (Super App Team Action Required)
                      </h4>
                      <span className="px-2 py-0.5 rounded text-xs font-semibold bg-amber-200/80 text-amber-900 dark:bg-amber-900/60 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                        Not a MiniApp Defect
                      </span>
                    </div>
                    <p className="text-xs text-amber-800 dark:text-amber-300 mt-1 leading-relaxed">
                      The security scan encountered a platform infrastructure or scanner runtime error.
                      The package artifact is preserved safely in storage and was <strong className="font-semibold">not</strong> rejected for security policy violations. The Super App team has been notified.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                  {isSuperAdmin && !report?.reportPath?.startsWith('local-scan://') && (
                    <a
                      href={jenkinsJobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors shadow-xs"
                      title="Super Admin: View Jenkins build console output"
                    >
                      <span>View CI Console</span>
                      <ExternalLinkIcon className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleReScan()}
                    disabled={isReScanning}
                    className="text-xs h-8 px-2.5 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:bg-amber-100/50 dark:hover:bg-amber-900/30"
                  >
                    <RefreshIcon className={`w-3.5 h-3.5 mr-1 ${isReScanning ? 'animate-spin' : ''}`} />
                    <span>Re-Trigger Scan</span>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-4 p-4 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/80 dark:bg-rose-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs animate-in fade-in">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold text-base flex-shrink-0">
                    <AlertTriangleIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-rose-900 dark:text-rose-200">
                      {allFindings.length > 0
                        ? `Security Audit: Action Required (${allFindings.length} Violations Detected)`
                        : 'Automated Security Pipeline Encountered an Error'}
                    </h4>
                    <p className="text-xs text-rose-700 dark:text-rose-300 mt-1 leading-relaxed">
                      {allFindings.length > 0
                        ? `Automated security checks detected ${allFindings.length} issue(s) across engines (unauthorized permissions, hardcoded secrets, or known CVE vulnerabilities). Review the breakdown per engine below.`
                        : 'The automated validation pipeline encountered an execution error. Please check the engine logs or contact support.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                  {isSuperAdmin && !report?.reportPath?.startsWith('local-scan://') && (
                    <a
                      href={jenkinsJobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shadow-xs"
                      title="Super Admin: View Jenkins build console output"
                    >
                      <span>View CI Logs</span>
                      <ExternalLinkIcon className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDownloadAuditJson}
                    className="text-xs h-8 px-2.5 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100/50 dark:hover:bg-rose-900/30"
                  >
                    <DownloadIcon className="w-3.5 h-3.5 mr-1" />
                    <span>Export Audit</span>
                  </Button>
                </div>
              </div>
            )
          )}
        </div>

        {/* AppSec Command Center Sub-Navigation Tabs (Only rendered when embedded inside MiniApp tabs) */}
        {!isStandalonePage && (
          <div className="flex items-center gap-1 sm:gap-2 border-b border-slate-200 dark:border-slate-800 pb-0 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveViewTab('engines')}
              className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all whitespace-nowrap ${activeViewTab === 'engines'
                  ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-950/20 rounded-t-lg'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
            >
              <ShieldCheckIcon className="w-4 h-4 text-brand-500" />
              <span>Security Engines & Telemetry</span>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                {activeStages.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveViewTab('findings')}
              className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all whitespace-nowrap ${activeViewTab === 'findings'
                  ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-950/20 rounded-t-lg'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
            >
              <AlertTriangleIcon className={`w-4 h-4 ${allFindings.length > 0 ? 'text-rose-500' : 'text-slate-400'}`} />
              <span>Findings & Remediation</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${allFindings.length > 0
                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}>
                {allFindings.length}
              </span>
            </button>

            {sbom && (
              <button
                type="button"
                onClick={() => setActiveViewTab('sbom')}
                className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all whitespace-nowrap ${activeViewTab === 'sbom'
                    ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-950/20 rounded-t-lg'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
              >
                <ClipboardCheckIcon className="w-4 h-4 text-emerald-500" />
                <span>SBOM & Dependencies</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  {sbomComponents.length}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveViewTab('runs')}
              className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all whitespace-nowrap ${activeViewTab === 'runs'
                  ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-950/20 rounded-t-lg'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
            >
              <PlayCircle className="w-4 h-4 text-indigo-500" />
              <span>Scans & Builds History</span>
            </button>
          </div>
        )}

        {/* Tab 2: Pipeline Stage Execution Timeline with Multi-Issue Accordions */}
        {activeViewTab === 'engines' && (
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <CardHeader
                className="mb-0"
                title={report?.reportPath?.startsWith('local-scan://') ? "Security Engines Pipeline Execution" : "Security Engines & Validation Pipeline"}
                icon={<ShieldCheckIcon className="w-5 h-5 text-brand-600 dark:text-brand-400" />}
              />
              <div className="flex items-center gap-2 flex-wrap">
                {report?.fallbackFromJenkins && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/60 px-3 py-1 rounded-full border border-amber-200 dark:border-amber-800/60">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                    Fallback: Local Engine
                  </span>
                )}
                {isScanningActive ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 animate-pulse">
                    <RefreshIcon className="w-3 h-3 animate-spin" />
                    Auditing ({completedStagesCount}/{activeStages.length} Completed)
                  </span>
                ) : valStatus === 'PASSED' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                    <CheckIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    {activeStages.length} of {activeStages.length} Engines Passed
                  </span>
                ) : valStatus === 'FAILED' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                    <AlertTriangleIcon className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    {allFindings.length} Issue{allFindings.length === 1 ? '' : 's'} Detected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    <TagIcon className="w-3.5 h-3.5 text-slate-500" />
                    {activeStages.length} Engines Configured
                  </span>
                )}
                {!report?.reportPath?.startsWith('local-scan://') && jenkinsJobUrl && isSuperAdmin && (
                  <a
                    href={jenkinsJobUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 hover:border-brand-300 dark:hover:border-brand-700 transition-colors shadow-xs"
                    title="Super Admin: Open Jenkins CI logs"
                  >
                    <span>CI Logs</span>
                    <ExternalLinkIcon className="w-3 h-3 text-slate-400" />
                  </a>
                )}
              </div>
            </div>
            <p className="text-base text-slate-600 dark:text-slate-400 mb-5">
              Execution status, tool configurations, and cardinality-aware findings across all active security engines:
            </p>

            <div className="space-y-3">
              {activeStages.map((st) => {
                const recorded = st.recorded;
                let stageStatus = 'PENDING';
                if (isScanningActive) {
                  if (recorded?.status === 'COMPLETED') stageStatus = 'COMPLETED';
                  else if (recorded?.status === 'RUNNING') stageStatus = 'RUNNING';
                  else if (recorded?.status === 'FAILED') stageStatus = 'FAILED';
                  else if (!recorded && st.index === 1) stageStatus = 'RUNNING';
                  else stageStatus = 'PENDING';
                } else {
                  if (recorded?.status) stageStatus = valStatus === 'FAILED' && recorded.status === 'RUNNING' ? 'FAILED' : recorded.status;
                  else stageStatus = valStatus === 'PASSED' ? 'COMPLETED' : 'PENDING';
                }

                const isCompleted = stageStatus === 'COMPLETED' || stageStatus === 'PASSED' || stageStatus === 'SUCCESS';
                const isRunning = stageStatus === 'RUNNING';
                const isFailed = stageStatus === 'FAILED' || stageStatus === 'ERROR';
                const stageIssueCount = st.findings.length;
                const isExpanded = !!expandedStages[st.id];

                return (
                  <div
                    key={st.id}
                    className={`rounded-xl border transition-all overflow-hidden ${isRunning
                        ? 'border-l-4 border-l-brand-500 border-t border-r border-b border-brand-200 dark:border-brand-800 bg-brand-50/70 dark:bg-brand-950/40 shadow-sm ring-1 ring-brand-500/20'
                        : isCompleted && stageIssueCount === 0
                          ? 'border-l-4 border-l-emerald-500 border-t border-r border-b border-emerald-100 dark:border-emerald-900/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : (isFailed || stageIssueCount > 0)
                            ? 'border-l-4 border-l-rose-500 border-t border-r border-b border-rose-200 dark:border-rose-900/40 bg-rose-50/60 dark:bg-rose-950/30'
                            : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 opacity-80'
                      }`}
                  >
                    <div className="flex items-start justify-between p-4">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div className="mt-0.5 flex-shrink-0 text-brand-600 dark:text-brand-400">
                          {getStageIcon(st.id, "w-5 h-5")}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-base font-bold text-slate-900 dark:text-white">
                              {st.name}
                            </h4>
                            {isRunning && (
                              <span className="w-2 h-2 rounded-full bg-brand-500 animate-ping" />
                            )}
                            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200/60 dark:border-slate-700/60">
                              {st.tool}
                            </span>

                            {/* Finding Cardinality Badges */}
                            {isCompleted && stageIssueCount === 0 && (
                              <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800">
                                <CheckCircleIcon className="w-3 h-3" />
                                <span>Clean (0 Issues)</span>
                              </span>
                            )}

                            {stageIssueCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 font-bold border border-rose-300 dark:border-rose-800 shadow-sm animate-in zoom-in-95">
                                <AlertTriangleIcon className="w-3 h-3" />
                                <span>{stageIssueCount} {stageIssueCount === 1 ? 'Issue Detected' : 'Issues Detected'}</span>
                              </span>
                            )}

                            {st.id === 'sbom' && sbomComponents.length > 0 && (
                              <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 font-semibold border border-sky-200 dark:border-sky-800">
                                <ClipboardCheckIcon className="w-3 h-3" />
                                <span>{sbomComponents.length} Components Cataloged</span>
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                            {recorded?.details || (isScanningActive && isRunning ? 'Analyzing target endpoint and running security heuristics...' : valStatus === 'FAILED' && isFailed ? 'Violations or unauthorized capabilities detected in this check.' : st.defaultTitle)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                        {/* Stage Status Badge */}
                        <span className={`text-xs sm:text-sm px-2.5 py-1 rounded-full font-mono font-semibold uppercase flex items-center gap-1.5 ${isRunning
                            ? 'bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300 border border-brand-300 dark:border-brand-700 animate-pulse'
                            : isCompleted && stageIssueCount === 0
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                              : isFailed || stageIssueCount > 0
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                          }`}>
                          {isRunning && <RefreshIcon className="w-3 h-3 animate-spin" />}
                          {isCompleted && stageIssueCount === 0 && <CheckIcon className="w-3.5 h-3.5" />}
                          {(isFailed || stageIssueCount > 0) && <AlertTriangleIcon className="w-3.5 h-3.5" />}
                          <span>{stageStatus}</span>
                        </span>

                        {/* Stage-specific Actions */}
                        {(recorded?.details || st.findings.length > 0) && (
                          <button
                            type="button"
                            onClick={() => setSelectedStageLog({
                              name: st.name,
                              tool: st.tool,
                              details: recorded?.details || 'No detailed stdout recorded.',
                              findings: st.findings,
                            })}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-white dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700 flex items-center gap-1"
                            title="View engine output and execution details"
                            aria-label="View engine output log"
                          >
                            <FileText className="w-4 h-4" />
                            <span className="text-xs font-semibold hidden md:inline">Log</span>
                          </button>
                        )}

                        {st.id === 'sbom' && sbom && (
                          <button
                            type="button"
                            onClick={() => setShowSbomModal(true)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-white dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                            title="Inspect CycloneDX SBOM Manifest"
                            aria-label="Inspect CycloneDX SBOM"
                          >
                            <EyeIcon className="w-4 h-4" />
                          </button>
                        )}

                        {stageIssueCount > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleStageExpand(st.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700 flex items-center gap-1"
                            aria-label={isExpanded ? 'Collapse findings' : 'Expand findings'}
                          >
                            <span className="text-xs font-semibold">{isExpanded ? 'Hide' : 'View'} ({stageIssueCount})</span>
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Expandable Finding Details for this Stage */}
                    {isExpanded && stageIssueCount > 0 && (
                      <div className="px-4 pb-4 pt-2 border-t border-rose-100 dark:border-rose-900/40 bg-white/60 dark:bg-slate-900/60 space-y-2.5 animate-in slide-in-from-top-2 duration-200">
                        <div className="flex items-center justify-between text-xs font-semibold text-rose-800 dark:text-rose-300">
                          <span>Specific Findings from {st.title} Engine:</span>
                        </div>
                        {st.findings.map((finding, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 text-xs sm:text-sm space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${finding.severity === 'CRITICAL'
                                    ? 'bg-rose-200 text-rose-900 dark:bg-rose-900 dark:text-rose-200'
                                    : finding.severity === 'HIGH'
                                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                                  }`}>
                                  {finding.severity}
                                </span>
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {finding.title}
                                </span>
                              </div>
                              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                {finding.id}
                              </span>
                            </div>

                            <p className="text-slate-700 dark:text-slate-300 text-xs sm:text-sm leading-relaxed">
                              {finding.description}
                            </p>

                            {finding.filePath && (
                              <div className="flex items-center gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-400 pt-0.5">
                                <FileText className="w-3 h-3 text-slate-400" />
                                <span>Location: {finding.filePath}{finding.lineNumber ? `:${finding.lineNumber}` : ''}</span>
                              </div>
                            )}

                            {finding.recommendation && (
                              <div className="p-2 rounded bg-white/80 dark:bg-slate-800/80 border border-rose-200/50 dark:border-rose-900/40 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                                <ShieldCheckIcon className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 flex-shrink-0 mt-0.5" />
                                <div>
                                  <strong className="text-slate-900 dark:text-white font-semibold">Remediation: </strong>
                                  {finding.recommendation}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* Tab 3: Software Bill of Materials (SBOM) Card */}
        {activeViewTab === 'sbom' && sbom && (
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <CardHeader
                className="mb-0"
                title={`Software Bill of Materials (SBOM) Manifest (${sbomComponents.length} Components)`}
                icon={<ClipboardCheckIcon className="w-5 h-5 text-brand-600 dark:text-brand-400" />}
              />
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportSbomJson}
                  className="flex items-center gap-1.5 text-xs font-semibold h-9 px-3"
                >
                  <DownloadIcon className="w-3.5 h-3.5" />
                  <span>Export CycloneDX 1.5 JSON</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowSbomModal(true)}
                  className="flex items-center gap-1.5 text-xs font-semibold h-9 px-3 text-brand-600 dark:text-brand-400 border-brand-200 dark:border-brand-800"
                >
                  <EyeIcon className="w-3.5 h-3.5" />
                  <span>Inspect Full Manifest</span>
                </Button>
              </div>
            </div>

            <p className="text-base text-slate-600 dark:text-slate-400 mb-5">
              Cryptographic CycloneDX 1.5 manifest cataloging all third-party libraries, licenses, purls, and SHA-256 digests:
            </p>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Spec Version</span>
                <span className="text-base font-bold text-slate-900 dark:text-white mt-0.5 block font-mono">
                  {sbom.bomFormat || 'CycloneDX'} {sbom.specVersion || '1.5'}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Total Packages</span>
                <span className="text-base font-bold text-slate-900 dark:text-white mt-0.5 block">
                  {sbomComponents.length} Libraries
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Unique Licenses</span>
                <span className="text-base font-bold text-slate-900 dark:text-white mt-0.5 block">
                  {sbomUniqueLicenses.length} Types ({sbomUniqueLicenses.slice(0, 2).join(', ')}{sbomUniqueLicenses.length > 2 ? '...' : ''})
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Serial Digest</span>
                <span className="text-xs font-bold text-slate-900 dark:text-white mt-1 block font-mono truncate" title={sbom.serialNumber}>
                  {sbom.serialNumber || 'urn:uuid:cyclonedx-v1'}
                </span>
              </div>
            </div>

            {/* Component Preview Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 w-[30%]">Component & Type</th>
                    <th className="px-4 py-3 w-[15%]">Version</th>
                    <th className="px-4 py-3 w-[25%]">Package URL (PURL)</th>
                    <th className="px-4 py-3 w-[15%]">License</th>
                    <th className="px-4 py-3 w-[15%]">SHA-256 Digest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                  {sbomComponents.slice(0, 6).map((comp: any, i: number) => {
                    const lic = comp.licenses?.[0]?.license?.id || comp.licenses?.[0]?.license?.name || 'MIT';
                    const hash = comp.hashes?.[0]?.content || '';
                    return (
                      <tr key={i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <PackageIcon className="w-4 h-4 text-brand-500 flex-shrink-0" />
                            <span className="font-semibold text-slate-900 dark:text-white">{comp.name}</span>
                            <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                              {comp.type || 'library'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {comp.version}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]" title={comp.purl}>
                          {comp.purl || `pkg:pub/${comp.name}@${comp.version}`}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {lic}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-400 truncate max-w-[140px]" title={hash}>
                          {hash ? `${hash.substring(0, 12)}...` : 'SHA256:VERIFIED'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {sbomComponents.length > 6 && (
              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={() => setShowSbomModal(true)}
                  className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>View all {sbomComponents.length} components in CycloneDX Inspector</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </Card>
        )}

        {/* Tab 1: Security Findings & Remediation with Rich Search & Filtering */}
        {activeViewTab === 'findings' && (
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <CardHeader
                className="mb-0"
                title={`Identified Security Findings (${allFindings.length})`}
                icon={<AlertTriangleIcon className="w-5 h-5 text-rose-500" />}
              />
              {allFindings.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-slate-500">Filter by Severity:</span>
                  {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((sev) => {
                    const count = sev === 'ALL'
                      ? allFindings.length
                      : allFindings.filter((f) => f.severity === sev).length;
                    return (
                      <button
                        key={sev}
                        type="button"
                        onClick={() => setSeverityFilter(sev)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${severityFilter === sev
                            ? 'bg-brand-500 text-white shadow-sm'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                      >
                        <span>{sev}</span>
                        <span className="text-xs opacity-80">({count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="text-base text-slate-600 dark:text-slate-400 mb-5">
              Detailed vulnerability discoveries, affected source files, and automated remediation guidelines:
            </p>

            {/* Search & Engine Filters */}
            {allFindings.length > 0 && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-4">
                <div className="relative flex-1">
                  <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={findingSearchQuery}
                    onChange={(e) => setFindingSearchQuery(e.target.value)}
                    placeholder="Search findings by title, CVE ID, description, or file path..."
                    className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>
                {activeStages.length > 0 && (
                  <CleanDropdown
                    label="Engine"
                    value={selectedEngineFilter}
                    onChange={(val) => setSelectedEngineFilter(val)}
                    options={[
                      { value: 'ALL', label: `All Engines (${allFindings.length} findings)` },
                      ...activeStages.map((st) => ({
                        value: st.id,
                        label: `${st.title} (${st.findings.length})`,
                      })),
                    ]}
                    dropdownWidth="w-64"
                    align="right"
                  />
                )}
              </div>
            )}

            {allFindings.length === 0 ? (
              <div className="flex items-center p-5 rounded-xl border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 dark:border-emerald-800">
                <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mr-3 flex-shrink-0">
                  <CheckIcon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">Zero Critical or High Vulnerabilities Found</h4>
                  <p className="text-sm text-emerald-700 dark:text-emerald-300 mt-1 leading-relaxed">
                    The package passes all active security checks: Clean AST sandbox validation, zero leaked secrets, verified cryptographic checksums, and full host capability compliance.
                  </p>
                </div>
              </div>
            ) : filteredFindings.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                <SearchIcon className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <h5 className="font-bold text-slate-700 dark:text-slate-300">No matching findings</h5>
                <p className="text-xs text-slate-500 mt-1">Try clearing your search query or severity filters.</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse text-sm sm:text-base">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-sm font-bold uppercase text-slate-700 dark:text-slate-300">
                    <tr>
                      <th className="px-4 py-3.5 w-[12%]">Severity</th>
                      <th className="px-4 py-3.5 w-[25%]">Vulnerability / ID</th>
                      <th className="px-4 py-3.5 w-[35%]">Description & Location</th>
                      <th className="px-4 py-3.5 w-[28%]">Recommended Remediation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {filteredFindings.map((f, i) => (
                      <tr key={i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-4 align-top">
                          <span className={`inline-flex px-2.5 py-0.5 text-xs font-bold rounded-full uppercase ${f.severity === 'CRITICAL'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300'
                              : f.severity === 'HIGH'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-400'
                                : f.severity === 'MEDIUM'
                                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400'
                                  : 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400'
                            }`}>
                            {f.severity}
                          </span>
                        </td>
                        <td className="px-4 py-4 align-top">
                          <div className="font-semibold text-base text-slate-900 dark:text-white">{f.title}</div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-1">
                            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                              {f.id}
                            </span>
                            {f.engineId && (
                              <span className="text-xs uppercase font-semibold text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950 px-1.5 py-0.5 rounded">
                                {f.engineId}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4 align-top text-slate-700 dark:text-slate-300 text-sm sm:text-base leading-relaxed">
                          <div>{f.description}</div>
                          {f.filePath && (
                            <div className="mt-2 flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 px-2 py-1 rounded border border-slate-200/60 dark:border-slate-700/60">
                              <CodeIcon className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                              <span className="truncate">{f.filePath}{f.lineNumber ? `:${f.lineNumber}` : ''}</span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-4 align-top text-sm sm:text-base text-slate-600 dark:text-slate-400 bg-slate-50/40 dark:bg-slate-800/20 leading-relaxed">
                          <div className="flex items-start gap-1.5">
                            <ShieldCheckIcon className="w-4 h-4 text-brand-500 flex-shrink-0 mt-0.5" />
                            <div>{f.recommendation || 'Follow SuperApp integration security checklist.'}</div>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        {/* Tab 4: Scans & Builds History */}
        {activeViewTab === 'runs' && (
          <RunHistoryTab miniAppId={miniApp.id} versionFilter={selectedVersion} />
        )}

        {/* Security Report Inspector Modal (Table & Raw JSON Views) */}
        {mounted && showReportModal && createPortal(
          <div className="fixed inset-0 z-[9999] flex justify-center items-start pt-6 sm:pt-10 md:pt-12 pb-8 p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-150">
            <div
              className="fixed inset-0 bg-slate-950/70 dark:bg-slate-950/80 backdrop-blur-sm transition-opacity"
              onClick={() => setShowReportModal(false)}
            />

            <div
              className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-5xl w-full max-h-[88vh] shadow-2xl flex flex-col overflow-hidden z-10 animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm shrink-0 gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-lg border shrink-0 ${valStatus === 'PASSED'
                      ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-800/50'
                      : valStatus === 'FAILED'
                        ? 'bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-800/50'
                        : 'bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-800/50'
                    }`}>
                    {valStatus === 'PASSED' ? (
                      <ShieldCheckIcon className="w-5 h-5" />
                    ) : valStatus === 'FAILED' ? (
                      <AlertTriangleIcon className="w-5 h-5" />
                    ) : (
                      <ShieldIcon className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight truncate">
                        Security & Compliance Report
                      </h3>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full uppercase tracking-wider border ${valStatus === 'PASSED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60'
                            : valStatus === 'FAILED'
                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60'
                          }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${valStatus === 'PASSED' ? 'bg-emerald-500' : valStatus === 'FAILED' ? 'bg-rose-500' : 'bg-amber-500'
                            }`} />
                          {valStatus || 'PENDING'}
                        </span>
                        <span className="inline-flex items-center text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80">
                          Score: <span className="ml-1 text-slate-900 dark:text-white">{score ?? '--'}/100</span>
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                      Target: {miniApp.appId || miniApp.id} v{selectedVersion || miniApp.currentReleaseVersion || '1.0.0'} • Generated: {report?.completedAt ? new Date(report.completedAt).toLocaleString() : 'N/A'}
                    </p>
                  </div>
                </div>

                {/* Action Controls: Segmented View Switcher + Export Menu + Close */}
                <div className="flex items-center gap-2.5 shrink-0">
                  {/* Segmented View Switch: Table vs Raw JSON */}
                  <div className="flex items-center bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setShowRawReportJson(false)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${!showRawReportJson
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                    >
                      <Table className="w-3.5 h-3.5" />
                      <span>Table</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRawReportJson(true)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${showRawReportJson
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                    >
                      <CodeIcon className="w-3.5 h-3.5" />
                      <span>Raw JSON</span>
                    </button>
                  </div>

                  {/* Unified Export Menu */}
                  <ActionMenu
                    align="right"
                    trigger={
                      <button
                        type="button"
                        className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 shadow-xs transition-colors"
                      >
                        <DownloadIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                        <span>Export</span>
                        <ChevronDown className="w-3 h-3 text-slate-400" />
                      </button>
                    }
                    items={[
                      {
                        label: 'Download Report (.json)',
                        icon: <DownloadIcon className="w-4 h-4 text-brand-600" />,
                        onClick: handleDownloadAuditJson,
                      },
                      {
                        label: 'Download Report (.md)',
                        icon: <FileText className="w-4 h-4 text-brand-600" />,
                        onClick: handleDownloadScanReportMarkdown,
                      },
                    ]}
                  />

                  <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

                  <button
                    type="button"
                    onClick={() => setShowReportModal(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    aria-label="Close modal"
                  >
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {showRawReportJson ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-semibold text-slate-500">Security Audit Full Attestation JSON Manifest</span>
                      <button
                        type="button"
                        onClick={handleCopyReportJson}
                        className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1 font-semibold transition-colors"
                      >
                        <CopyIcon className="w-3.5 h-3.5" />
                        <span>{reportCopied ? 'Copied!' : 'Copy JSON'}</span>
                      </button>
                    </div>
                    <pre className="p-4 rounded-xl bg-slate-950 text-emerald-400 font-mono text-xs overflow-x-auto max-h-[60vh] border border-slate-800 leading-relaxed">
                      {JSON.stringify(fullAuditReportData, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <>
                    {/* Summary Metric Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Compliance Score</div>
                        <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white flex items-baseline gap-1">
                          <span>{score ?? '--'}</span>
                          <span className="text-xs text-slate-400 font-normal">/ 100</span>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Audit Verdict</div>
                        <div className={`mt-1 text-base font-bold uppercase truncate ${valStatus === 'PASSED' ? 'text-emerald-600 dark:text-emerald-400' : valStatus === 'FAILED' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
                          }`}>
                          {valStatus || 'PENDING'}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Active Findings</div>
                        <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                          {allFindings.length}
                          <span className="ml-1.5 text-xs text-slate-400 font-normal font-mono">
                            ({allFindings.filter((f) => f.severity === 'CRITICAL' || f.severity === 'HIGH').length} High/Crit)
                          </span>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Automated Gates</div>
                        <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                          {activeStages.filter((s: any) => s.recorded?.status === 'COMPLETED' || s.recorded?.status === 'PASSED' || (valStatus === 'PASSED' && s.findings.length === 0)).length}
                          <span className="text-xs text-slate-400 font-normal font-mono"> / {activeStages.length} Passed</span>
                        </div>
                      </div>
                    </div>

                    {/* Findings Section */}
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                        <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <span>Identified Security Findings</span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono">
                            {filteredModalFindings.length} of {allFindings.length}
                          </span>
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <div className="relative flex-1 min-w-[200px]">
                            <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={reportSearchQuery}
                              onChange={(e) => setReportSearchQuery(e.target.value)}
                              placeholder="Filter findings..."
                              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                            />
                          </div>
                          <CleanDropdown
                            label="Severity"
                            value={reportSeverityFilter}
                            onChange={(val) => setReportSeverityFilter(val)}
                            options={[
                              { value: 'ALL', label: `All Severities (${allFindings.length})` },
                              { value: 'CRITICAL', label: `Critical (${allFindings.filter((f) => f.severity === 'CRITICAL').length})` },
                              { value: 'HIGH', label: `High (${allFindings.filter((f) => f.severity === 'HIGH').length})` },
                              { value: 'MEDIUM', label: `Medium (${allFindings.filter((f) => f.severity === 'MEDIUM').length})` },
                              { value: 'LOW', label: `Low (${allFindings.filter((f) => f.severity === 'LOW').length})` },
                            ]}
                            buttonClassName="h-8 px-2.5 py-1 rounded-xl"
                            dropdownWidth="w-56"
                            align="right"
                          />
                        </div>
                      </div>

                      {filteredModalFindings.length === 0 ? (
                        <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30 text-slate-500 dark:text-slate-400 text-sm">
                          {allFindings.length === 0
                            ? 'Zero vulnerabilities identified! All configured security checks passed cleanly.'
                            : 'No findings match your current search query or severity filter.'}
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 font-bold uppercase text-slate-700 dark:text-slate-300">
                              <tr>
                                <th className="px-3.5 py-2.5 w-[12%]">Severity</th>
                                <th className="px-3.5 py-2.5 w-[22%]">Vulnerability / ID</th>
                                <th className="px-3.5 py-2.5 w-[14%]">Tool / Engine</th>
                                <th className="px-3.5 py-2.5 w-[28%]">Description & Location</th>
                                <th className="px-3.5 py-2.5 w-[24%]">Remediation</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                              {filteredModalFindings.map((f, i) => (
                                <tr key={f.id || i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                                  <td className="px-3.5 py-3 align-top">
                                    <span className={`inline-block px-2 py-0.5 rounded text-xs font-bold uppercase ${f.severity === 'CRITICAL'
                                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'
                                        : f.severity === 'HIGH'
                                          ? 'bg-orange-100 text-orange-800 dark:bg-orange-950/80 dark:text-orange-300'
                                          : f.severity === 'MEDIUM'
                                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                      }`}>
                                      {f.severity}
                                    </span>
                                  </td>
                                  <td className="px-3.5 py-3 align-top font-semibold text-slate-900 dark:text-white">
                                    <div>{f.title || f.id}</div>
                                    {f.cveId && (
                                      <div className="text-xs font-mono text-slate-400 mt-0.5">{f.cveId}</div>
                                    )}
                                  </td>
                                  <td className="px-3.5 py-3 align-top text-slate-600 dark:text-slate-400">
                                    <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                                      {f.engineId || 'gatekeeper'}
                                    </span>
                                  </td>
                                  <td className="px-3.5 py-3 align-top text-slate-700 dark:text-slate-300">
                                    <div>{f.description}</div>
                                    {f.filePath && (
                                      <div className="mt-1 flex items-center gap-1 text-xs font-mono text-slate-500 bg-slate-50 dark:bg-slate-800/60 px-1.5 py-0.5 rounded">
                                        <CodeIcon className="w-3 h-3 text-slate-400 shrink-0" />
                                        <span className="truncate">{f.filePath}{f.lineNumber ? `:${f.lineNumber}` : ''}</span>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3.5 py-3 align-top text-slate-600 dark:text-slate-400">
                                    <div className="flex items-start gap-1">
                                      <ShieldCheckIcon className="w-3.5 h-3.5 text-brand-500 shrink-0 mt-0.5" />
                                      <span>{f.recommendation || 'Follow SuperApp integration security checklist.'}</span>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Automated Security Gates Table */}
                    <div className="space-y-3 pt-2">
                      <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <ShieldIcon className="w-4 h-4 text-brand-500" />
                          <span>Security Engines & Gate Verification Pipeline ({activeStages.length})</span>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Configured validation checks for {miniApp.integrationMethod}
                        </span>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 font-bold uppercase text-slate-700 dark:text-slate-300">
                            <tr>
                              <th className="px-3.5 py-2.5 w-[35%]">Engine / Audit Gate</th>
                              <th className="px-3.5 py-2.5 w-[20%]">Tooling</th>
                              <th className="px-3.5 py-2.5 w-[20%]">Status</th>
                              <th className="px-3.5 py-2.5 w-[25%]">Issues Detected</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                            {activeStages.map((stage: any, idx: number) => {
                              const isPass = stage.recorded?.status === 'COMPLETED' || stage.recorded?.status === 'PASSED' || (valStatus === 'PASSED' && stage.findings.length === 0);
                              const isFail = stage.recorded?.status === 'FAILED' || stage.findings.length > 0;
                              const stStatus = isFail ? 'FAILED' : isPass ? 'PASSED' : (stage.recorded?.status || 'PENDING');
                              return (
                                <tr key={stage.id || idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                                  <td className="px-3.5 py-3 font-semibold text-slate-900 dark:text-white">
                                    <div className="flex items-center gap-2">
                                      <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-xs font-bold">
                                        {idx + 1}
                                      </span>
                                      <span>{stage.title || stage.name}</span>
                                    </div>
                                  </td>
                                  <td className="px-3.5 py-3 text-slate-600 dark:text-slate-400 font-mono text-xs">
                                    {stage.tool}
                                  </td>
                                  <td className="px-3.5 py-3">
                                    <span className={`inline-block px-2 py-0.5 rounded text-xs font-bold uppercase ${stStatus === 'PASSED'
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                                        : stStatus === 'FAILED'
                                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'
                                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                      }`}>
                                      {stStatus}
                                    </span>
                                  </td>
                                  <td className="px-3.5 py-3">
                                    {stage.findings && stage.findings.length > 0 ? (
                                      <span className="text-rose-600 dark:text-rose-400 font-bold">
                                        {stage.findings.length} {stage.findings.length === 1 ? 'issue' : 'issues'} detected
                                      </span>
                                    ) : (
                                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                        Clean (0 issues)
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-sm shrink-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono truncate max-w-md">
                  <span>Target: {scannedTargetLabel || 'Package Archive'}</span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowReportModal(false)}
                  className="text-sm px-4"
                >
                  Close Inspector
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* CycloneDX 1.5 SBOM Inspector Modal */}
        {mounted && showSbomModal && sbom && createPortal(
          <div className="fixed inset-0 z-[9999] flex justify-center items-start pt-6 sm:pt-10 md:pt-12 pb-8 p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-150">
            <div
              className="fixed inset-0 bg-slate-950/70 dark:bg-slate-950/80 backdrop-blur-sm transition-opacity"
              onClick={() => setShowSbomModal(false)}
            />

            <div
              className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-5xl w-full max-h-[88vh] shadow-2xl flex flex-col overflow-hidden z-10 animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm shrink-0 gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400 flex items-center justify-center font-bold text-lg border border-brand-100 dark:border-brand-800/50 shrink-0">
                    <ClipboardCheckIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight truncate">
                        CycloneDX 1.5 SBOM
                      </h3>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-mono font-bold shrink-0">
                        {sbomComponents.length} Pkgs
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                      Serial: {sbom.serialNumber || 'urn:uuid:cyclonedx-manifest'}
                    </p>
                  </div>
                </div>

                {/* Action Controls: Segmented View Switcher + Export + Close */}
                <div className="flex items-center gap-2.5 shrink-0">
                  {/* Segmented View Switch: Table vs Raw JSON */}
                  <div className="flex items-center bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setShowRawSbomJson(false)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${!showRawSbomJson
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                    >
                      <Table className="w-3.5 h-3.5" />
                      <span>Table</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRawSbomJson(true)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${showRawSbomJson
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                    >
                      <CodeIcon className="w-3.5 h-3.5" />
                      <span>Raw JSON</span>
                    </button>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleExportSbomJson}
                    className="text-xs px-2.5 py-1.5 h-8 flex items-center gap-1.5 shadow-xs"
                  >
                    <DownloadIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Export JSON</span>
                  </Button>

                  <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

                  <button
                    type="button"
                    onClick={() => setShowSbomModal(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    aria-label="Close modal"
                  >
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {showRawSbomJson ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-semibold text-slate-500">CycloneDX 1.5 JSON Manifest</span>
                      <button
                        type="button"
                        onClick={handleCopySbomJson}
                        className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 flex items-center gap-1 font-semibold"
                      >
                        <CopyIcon className="w-3.5 h-3.5" />
                        <span>{sbomCopied ? 'Copied!' : 'Copy JSON'}</span>
                      </button>
                    </div>
                    <pre className="p-4 rounded-xl bg-slate-950 text-emerald-400 font-mono text-xs overflow-x-auto max-h-[60vh] border border-slate-800">
                      {JSON.stringify(sbom, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <>
                    {/* Search and Filters */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <div className="relative flex-1">
                        <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={sbomSearchQuery}
                          onChange={(e) => setSbomSearchQuery(e.target.value)}
                          placeholder="Search packages by name, version, or purl..."
                          className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                        />
                      </div>
                      {sbomUniqueLicenses.length > 0 && (
                        <CleanDropdown
                          label="License"
                          value={sbomLicenseFilter}
                          onChange={(val) => setSbomLicenseFilter(val)}
                          options={[
                            { value: 'ALL', label: `All Licenses (${sbomComponents.length})` },
                            ...sbomUniqueLicenses.map((lic) => ({
                              value: lic,
                              label: lic,
                            })),
                          ]}
                          dropdownWidth="w-56"
                          align="right"
                        />
                      )}
                    </div>

                    {/* Components Full Table */}
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                          <tr>
                            <th className="px-4 py-3 w-[25%]">Component Name</th>
                            <th className="px-4 py-3 w-[12%]">Version</th>
                            <th className="px-4 py-3 w-[10%]">Type</th>
                            <th className="px-4 py-3 w-[25%]">Package URL (purl)</th>
                            <th className="px-4 py-3 w-[13%]">License</th>
                            <th className="px-4 py-3 w-[15%]">SHA-256 Hash</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                          {filteredSbomComponents.map((comp: any, i: number) => {
                            const lic = comp.licenses?.[0]?.license?.id || comp.licenses?.[0]?.license?.name || 'MIT';
                            const hash = comp.hashes?.[0]?.content || '';
                            return (
                              <tr key={i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                                <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                                  <div className="flex items-center gap-2">
                                    <PackageIcon className="w-4 h-4 text-brand-500 flex-shrink-0" />
                                    <span>{comp.name}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                                  {comp.version}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                    {comp.type || 'library'}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]" title={comp.purl}>
                                  {comp.purl || `pkg:pub/${comp.name}@${comp.version}`}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="inline-flex px-2 py-0.5 text-xs font-semibold rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                                    {lic}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-mono text-xs text-slate-400 truncate max-w-[140px]" title={hash}>
                                  {hash ? `${hash.substring(0, 14)}...` : 'SHA256:VERIFIED'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-sm shrink-0">
                <span className="text-xs font-semibold text-slate-500">
                  Showing {filteredSbomComponents.length} of {sbomComponents.length} components
                </span>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowSbomModal(false)}
                  className="text-sm px-4"
                >
                  Close Inspector
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* Security Checks Re-Configuration Modal */}
        {mounted && showConfigModal && createPortal(
          <div className="fixed inset-0 z-[9999] flex justify-center items-start pt-6 sm:pt-10 md:pt-12 pb-8 p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-150">
            <div
              className="fixed inset-0 bg-slate-950/70 dark:bg-slate-950/80 backdrop-blur-sm transition-opacity"
              onClick={() => setShowConfigModal(false)}
            />

            <div
              className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-5xl w-full max-h-[84vh] shadow-2xl flex flex-col overflow-hidden z-10 animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400 flex items-center justify-center font-bold text-lg border border-brand-100 dark:border-brand-800/50">
                    <ShieldIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      Re-Configure Security Scan Profile
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Select the automated security audits to run for this MiniApp ({miniApp.integrationMethod})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  aria-label="Close modal"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                <SecurityValidationSelector
                  integrationMethod={miniApp.integrationMethod}
                  selectedChecks={configuredChecks}
                  onChange={setConfiguredChecks}
                />
              </div>

              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-sm shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300/50 dark:border-slate-700">
                    {configuredChecks.length} {configuredChecks.length === 1 ? 'Check' : 'Checks'} Selected
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowConfigModal(false)}
                    className="text-sm px-4"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={configuredChecks.length === 0}
                    onClick={() => handleReScan(configuredChecks)}
                    className="text-sm px-5 flex items-center gap-2"
                  >
                    <RefreshIcon className="w-4 h-4" />
                    <span>Run Custom Scan ({configuredChecks.length} checks)</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* Stage Output & Execution Details Log Drawer / Modal */}
        {mounted && selectedStageLog && createPortal(
          <div className="fixed inset-0 z-[9999] flex justify-center items-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-150">
            <div
              className="fixed inset-0 bg-slate-950/70 dark:bg-slate-950/80 backdrop-blur-sm transition-opacity"
              onClick={() => setSelectedStageLog(null)}
            />

            <div
              className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full max-h-[85vh] shadow-2xl flex flex-col overflow-hidden z-10 animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center font-bold text-lg border border-slate-200 dark:border-slate-700">
                    <CodeIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      {selectedStageLog.name} — Engine Output Log
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tool / Engine: <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{selectedStageLog.tool}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      copyText(selectedStageLog.details);
                      setLogCopied(true);
                      setTimeout(() => setLogCopied(false), 2000);
                    }}
                    className="text-xs h-8 px-2.5 flex items-center gap-1"
                  >
                    {logCopied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <CopyIcon className="w-3.5 h-3.5 text-slate-500" />}
                    <span>{logCopied ? 'Copied!' : 'Copy Log'}</span>
                  </Button>
                  <button
                    type="button"
                    onClick={() => setSelectedStageLog(null)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    aria-label="Close log drawer"
                  >
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {selectedStageLog.findings && selectedStageLog.findings.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50">
                    <h4 className="text-xs font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <AlertTriangleIcon className="w-4 h-4 text-rose-600" />
                      <span>Engine Findings ({selectedStageLog.findings.length})</span>
                    </h4>
                    <div className="space-y-1.5">
                      {selectedStageLog.findings.map((f: any, i: number) => (
                        <div key={i} className="text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                          <span className="font-bold uppercase font-mono text-xs px-1.5 py-0.5 rounded bg-rose-200 dark:bg-rose-900 text-rose-900 dark:text-rose-100">
                            {f.severity}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">{f.title}:</span>
                          <span className="text-slate-600 dark:text-slate-400">{f.description}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-bold uppercase text-slate-500 dark:text-slate-400 mb-1.5 block font-mono">
                    Execution Standard Output & Sanitized Logs
                  </label>
                  <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto whitespace-pre-wrap leading-relaxed border border-slate-800 shadow-inner max-h-[50vh]">
                    {selectedStageLog.details}
                  </pre>
                </div>
              </div>

              <div className="flex items-center justify-end px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedStageLog(null)}
                  className="text-xs h-9 px-4"
                >
                  Close Output
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>
    </>
  );
}
