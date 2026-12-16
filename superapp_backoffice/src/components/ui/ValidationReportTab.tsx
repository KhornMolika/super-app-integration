'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { forMiniApp, useLiveEvent, useLiveRefresh } from '@/lib/realtime';
import { miniAppPath } from '@/lib/miniapp-routes';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/inputs';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import { Card, CardHeader } from '@/components/ui/card';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { MoreHorizontal, PlayCircle, Layers, Table, ShieldAlert, Activity } from 'lucide-react';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import { miniappsApi } from '@/api';
import { RunHistoryTab } from '@/components/miniapp-detail/RunHistoryTab';
import SecurityWorkspaceHeader from '@/components/security/SecurityWorkspaceHeader';
import SecuritySummaryCard from '@/components/security/SecuritySummaryCard';
import SecurityFindingItem from '@/components/security/SecurityFindingItem';
import {
  parseRegistryAuthIssue,
  registryAuthFindingCopy,
} from '@/lib/registry-auth-finding';
import { normalizeSecurityFinding } from '@/lib/security-finding';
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
  ChevronRight,
  DownloadIcon,
  CopyIcon,
  FileText,
  CodeIcon,
  HashIcon,
  TagIcon,
  ExternalLinkIcon,
  RefreshIcon,
} from '@/components/ui/Icons';
import { copyText } from '@/lib/clipboard';
import { isHostCompatibilityFinding, resolveFindingStageId } from '@/lib/security-finding-stage';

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

export default function ValidationReportTab({
  miniApp,
  onRefresh,
  defaultSubTab,
  isStandalonePage = false,
}: ValidationReportProps) {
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
    category?: string;
    filePath?: string;
    lineNumber?: number;
    cveId?: string;
    recommendation?: string;
    offendingPackages?: string[];
    conflicts?: string[];
    diagnostics?: string[];
    missingEnvVar?: string;
    registryUrl?: string;
  }> = useMemo(() => {
    const list: Array<{
      id: string;
      severity: string;
      title: string;
      description: string;
      engineId?: string;
      category?: string;
      filePath?: string;
      lineNumber?: number;
      cveId?: string;
      recommendation?: string;
      offendingPackages?: string[];
      conflicts?: string[];
      diagnostics?: string[];
      missingEnvVar?: string;
      registryUrl?: string;
    }> = (findings || []).map((f: any) => normalizeSecurityFinding(f));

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

      if (
        list.some(
          (f) =>
            (iss.id && f.id === iss.id) ||
            f.id === findingId ||
            (findingId === 'PUB_REGISTRY_AUTH_ERROR' &&
              f.id === 'PUB_REGISTRY_AUTH_ERROR') ||
            (f.description && f.description === iss.description),
        )
      ) {
        return;
      }
      const issueRegistryAuth = parseRegistryAuthIssue(
        iss.description,
        iss.metadata?.conflicts,
        iss.metadata?.diagnostics,
      );
      const issueRegistryCopy = issueRegistryAuth
        ? registryAuthFindingCopy(issueRegistryAuth)
        : null;
      list.push({
        id: issueRegistryAuth ? 'PUB_REGISTRY_AUTH_ERROR' : findingId,
        severity: issueRegistryAuth ? 'HIGH' : (iss.severity || 'HIGH').toUpperCase(),
        title: issueRegistryCopy
          ? issueRegistryCopy.title
          : iss.classification || iss.type || 'Platform Issue',
        description: issueRegistryCopy
          ? issueRegistryCopy.description
          : iss.description || '',
        engineId: issueRegistryAuth
          ? 'dependency_scan'
          : iss.metadata?.engineId || iss.metadata?.stage || (
            iss.type?.toLowerCase().includes('secret') ? 'secret_scan' :
              iss.type?.toLowerCase().includes('cve') || iss.type?.toLowerCase().includes('dep') ? 'dependency_scan' :
                iss.type?.toLowerCase().includes('perm') || iss.type?.toLowerCase().includes('cap') || iss.metadata?.field?.toLowerCase().includes('perm') || iss.description?.toLowerCase().includes('capability') ? 'capability_gate' :
                  iss.type?.toLowerCase().includes('sast') || iss.type?.toLowerCase().includes('dart') ? 'sast' :
                    undefined
          ),
        category: issueRegistryAuth
          ? 'SCAN_ENVIRONMENT'
          : iss.metadata?.category,
        filePath: iss.metadata?.filePath,
        lineNumber: iss.metadata?.lineNumber,
        cveId: iss.metadata?.cveId,
        recommendation: issueRegistryCopy
          ? issueRegistryCopy.recommendation
          : iss.metadata?.recommendation || 'Remediate this finding in accordance with SuperApp security policies.',
        offendingPackages: issueRegistryAuth ? [] : undefined,
        conflicts: issueRegistryAuth ? [] : undefined,
        ...(issueRegistryAuth
          ? {
              diagnostics: issueRegistryAuth.diagnostics,
              missingEnvVar: issueRegistryAuth.envVar,
              ...(issueRegistryAuth.registryUrl
                ? { registryUrl: issueRegistryAuth.registryUrl }
                : {}),
            }
          : {}),
      });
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
      const matchedStage = resolveFindingStageId(f);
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

      // Legacy reports stored host compatibility failures under dependency_scan.
      // Keep SCA focused on dependency/CVE checks and show the failure under
      // Host Capability Gatekeeper Audit.
      const registryAuthIssues = stageIssues.filter(
        (f) => f.id === 'PUB_REGISTRY_AUTH_ERROR',
      );
      const hostCompatIssues = stageIssues.filter(isHostCompatibilityFinding);
      if (key === 'dependency_scan' && registryAuthIssues.length > 0) {
        recorded = {
          ...(recorded || {}),
          status: 'FAILED',
          details:
            'Dependency resolution could not run: the scan runner is missing a registry credential.',
        };
      }
      if (
        key === 'capability_gate' &&
        allFindings.some((f) => f.id === 'PUB_REGISTRY_AUTH_ERROR') &&
        recorded?.status === 'FAILED' &&
        hostCompatIssues.length === 0 &&
        /host compatibility|host-merged|merged with SuperApp host|registry credential/i.test(
          String(recorded?.details || ''),
        )
      ) {
        recorded = {
          ...recorded,
          status: 'COMPLETED',
          details: 'No capability issues detected.',
        };
      }
      if (key === 'capability_gate' && hostCompatIssues.length > 0 && recorded?.status !== 'FAILED') {
        recorded = {
          ...(recorded || {}),
          status: 'FAILED',
          details: `${hostCompatIssues.length} host compatibility issue${hostCompatIssues.length === 1 ? '' : 's'} detected.`,
        };
      }
      if (
        key === 'dependency_scan' &&
        recorded?.status === 'FAILED' &&
        /host compatibility|host-merged|merged with SuperApp host/i.test(String(recorded?.details || ''))
      ) {
        recorded = {
          ...recorded,
          status: 'COMPLETED',
          details: 'Skipped after Host Capability Gatekeeper failure.',
        };
      }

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
  }, [stages, miniApp.securityChecks, miniApp.integrationMethod, isFlutterPackage, checkAliases, stageFindingsMap, allFindings]);

  const { role } = useAuth();
  const isSuperAdmin = role === 'SUPER_ADMIN';

  const [selectedStageLog, setSelectedStageLog] = useState<{
    name: string;
    tool: string;
    details: string;
    isRawLog?: boolean;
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

  const failedStages = useMemo(() => {
    return activeStages.filter(
      (st) => st.recorded?.status === 'FAILED' || (st.findings && st.findings.length > 0),
    );
  }, [activeStages]);
  const failedStageIds = useMemo(
    () => failedStages.map((st) => st.id),
    [failedStages],
  );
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

  const rev = miniApp?.pendingRevision;
  const inRevision = Boolean(rev?.integrationConfig);
  const conf: Record<string, any> = useMemo(
    () =>
      (inRevision ? rev.integrationConfig : miniApp?.integrationConfigFlutter || miniApp?.integrationConfig) || {},
    [inRevision, rev?.integrationConfig, miniApp?.integrationConfigFlutter, miniApp?.integrationConfig],
  );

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

  const openFindingsTab = useCallback((stageId?: string) => {
    setSelectedEngineFilter(stageId || 'ALL');
    setActiveViewTab('findings');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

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

  const securityActions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        onClick={() => setShowConfigModal(true)}
        disabled={isReScanning || isCancelling}
        className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
      >
        <ShieldIcon className="h-3.5 w-3.5 text-slate-500" />
        <span>Configure</span>
      </Button>

      <Button
        type="button"
        variant="primary"
        onClick={() => handleReScan()}
        disabled={isReScanning || isCancelling}
        className="flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
      >
        <RefreshIcon className={`h-3.5 w-3.5 ${isScanningActive ? 'animate-spin' : ''}`} />
        <span>{isScanningActive ? 'Running...' : 'Re-run scan'}</span>
      </Button>

      <ActionMenu
        align="right"
        ariaLabel="More security actions"
        trigger={
          <div
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700/80"
            title="More actions"
          >
            <MoreHorizontal className="h-4 w-4" />
          </div>
        }
        items={[
          {
            label: `Inspect report (${allFindings.length})`,
            icon: <ShieldCheckIcon className="h-4 w-4 text-brand-600" />,
            onClick: () => setShowReportModal(true),
          },
          {
            label: 'Download report (.md)',
            icon: <FileText className="h-4 w-4 text-brand-600" />,
            onClick: handleDownloadScanReportMarkdown,
          },
          {
            label: 'Download report (.json)',
            icon: <DownloadIcon className="h-4 w-4 text-slate-500" />,
            onClick: handleDownloadAuditJson,
          },
          ...(valStatus === 'FAILED' && failedStageIds.length > 0 && !isScanningActive
            ? [
                {
                  label: `Re-run failed checks (${failedStageIds.length})`,
                  icon: <RefreshIcon className="h-4 w-4 text-amber-500" />,
                  onClick: () => handleReScan(failedStageIds, true),
                  disabled: isReScanning || isCancelling,
                },
              ]
            : []),
          ...(valStatus === 'RUNNING'
            ? [
                {
                  label: isCancelling ? 'Stopping...' : 'Stop scan',
                  icon: <XCircleIcon className="h-4 w-4 text-rose-500" />,
                  onClick: handleCancelScan,
                  disabled: isCancelling,
                  variant: 'danger' as const,
                },
              ]
            : []),
        ]}
      />
    </div>
  );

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

      {isStandalonePage && (
        <SecurityWorkspaceHeader
          miniApp={miniApp}
          backHref={miniAppPath(miniApp)}
          activeTab={activeViewTab}
          onTabChange={(tab) => {
            if (tab === 'findings') openFindingsTab();
            else setActiveViewTab(tab);
          }}
          checkCount={activeStages.length}
          findingCount={allFindings.length}
          sbomCount={sbomComponents.length}
          actions={securityActions}
          versionLabel={selectedVersion}
        />
      )}

      {/* Main Content Workspace Container */}
      <div className={isStandalonePage ? "mt-5 w-full min-w-0 space-y-5 pb-12 animate-in fade-in duration-300" : "space-y-5 animate-in fade-in duration-300"}>
        {/* Minimal Print Header */}
        {isStandalonePage && (
          <div className="hidden print:block mb-6">
            <h1 className="text-2xl font-bold text-slate-900">{miniApp.name || miniApp.appId}</h1>
            <p className="text-xs text-slate-500">
              Official Regulatory Attestation & Security Verification Report &bull; Version: {selectedVersion || 'Latest'} &bull; Status: {valStatus}
            </p>
          </div>
        )}

        {/* Version context for the embedded Security tab (standalone page shows it in the header) */}
        {!isStandalonePage && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/60 print:hidden">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-brand-500" />
            <span className="font-semibold text-slate-500 dark:text-slate-400">
              Viewing version
            </span>
            <span className="rounded-md border border-brand-500/20 bg-brand-500/10 px-2 py-0.5 font-mono font-bold text-brand-700 dark:text-brand-300">
              {selectedVersion || 'Latest'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isLoadingVersionReport && (
              <span className="flex items-center gap-1.5 font-medium text-slate-500">
                <RefreshIcon className="h-3.5 w-3.5 animate-spin text-brand-500" />
                <span>Loading report...</span>
              </span>
            )}
            {!isStandalonePage && (
              <Link
                href={miniAppPath(miniApp, `/security?version=${encodeURIComponent(selectedVersion || '')}`)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                title="Open dedicated security report page"
              >
                <ShieldCheckIcon className="h-3.5 w-3.5 text-brand-500" />
                <span>Full Report Page</span>
              </Link>
            )}
          </div>
        </div>
        )}

        <SecuritySummaryCard
          score={score}
          valStatus={valStatus}
          isScanningActive={isScanningActive}
          methodLabel={methodBadge.label}
          completedAt={report?.completedAt}
          completedStagesCount={completedStagesCount}
          totalStagesCount={totalStagesCount}
          failedStages={failedStages.map((st) => ({ id: st.id, title: st.title }))}
          allFindingsCount={allFindings.length}
          onViewFindings={() => openFindingsTab()}
          onReRunFailed={() => handleReScan(failedStageIds, true)}
          canReRunFailed={failedStageIds.length > 0}
          isReScanning={isReScanning}
          isCancelling={isCancelling}
          onCancelScan={handleCancelScan}
          actions={!isStandalonePage ? securityActions : undefined}
        />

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
              <span>Security Checks</span>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                {activeStages.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openFindingsTab()}
              className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all whitespace-nowrap ${activeViewTab === 'findings'
                  ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-950/20 rounded-t-lg'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
            >
              <AlertTriangleIcon className={`w-4 h-4 ${allFindings.length > 0 ? 'text-rose-500' : 'text-slate-400'}`} />
              <span>Findings</span>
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
                <span>SBOM</span>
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
              <span>Scan History</span>
            </button>
          </div>
        )}

        {/* Tab 2: Pipeline Stage Execution Timeline with Multi-Issue Accordions */}
        {activeViewTab === 'engines' && (
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <CardHeader
                className="mb-0"
                title={report?.reportPath?.startsWith('local-scan://') ? "Security Checks Pipeline Execution" : "Security Checks & Validation Pipeline"}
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

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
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

                const stageSkipped =
                  stageStatus === 'COMPLETED' &&
                  !isScanningActive &&
                  st.findings.length === 0 &&
                  /^Skipped[:.]/i.test(String(recorded?.details || ''));
                if (stageSkipped) stageStatus = 'SKIPPED';
                const isCompleted = stageStatus === 'COMPLETED' || stageStatus === 'PASSED' || stageStatus === 'SUCCESS';
                const isRunning = stageStatus === 'RUNNING';
                const isFailed = stageStatus === 'FAILED' || stageStatus === 'ERROR';
                const stageIssueCount = st.findings.length;

                return (
                  <div
                    key={st.id}
                    className={`rounded-xl border transition-all overflow-hidden ${isRunning
                        ? 'border-l-4 border-l-brand-500 border-t border-r border-b border-brand-200 dark:border-brand-800 bg-brand-50/70 dark:bg-brand-950/40 shadow-sm ring-1 ring-brand-500/20'
                        : isCompleted && stageIssueCount === 0
                          ? 'border-l-4 border-l-emerald-500 border-t border-r border-b border-emerald-100 dark:border-emerald-900/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : stageSkipped
                            ? 'border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/40'
                          : (isFailed || stageIssueCount > 0)
                            ? 'border-l-4 border-l-rose-500 border-t border-r border-b border-rose-200 dark:border-rose-900/40 bg-rose-50/60 dark:bg-rose-950/30'
                            : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 opacity-80'
                      }`}
                  >
                    <div className="flex flex-col gap-3 p-4 xl:flex-row xl:items-start xl:justify-between">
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
                            {stageSkipped && (
                              <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 font-semibold border border-slate-200 dark:border-slate-700">
                                <span>Not evaluated</span>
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

                      <div className="flex flex-wrap items-center gap-2 xl:ml-3 xl:flex-shrink-0">
                        {/* Stage Status Badge */}
                        <span className={`text-xs sm:text-sm px-2.5 py-1 rounded-full font-mono font-semibold uppercase flex items-center gap-1.5 ${isRunning
                            ? 'bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300 border border-brand-300 dark:border-brand-700 animate-pulse'
                            : isCompleted && stageIssueCount === 0
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                              : stageSkipped
                                ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                              : isFailed || stageIssueCount > 0
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                          }`}>
                          {isRunning && <RefreshIcon className="w-3 h-3 animate-spin" />}
                          {isCompleted && stageIssueCount === 0 && !stageSkipped && <CheckIcon className="w-3.5 h-3.5" />}
                          {(isFailed || stageIssueCount > 0) && <AlertTriangleIcon className="w-3.5 h-3.5" />}
                          <span>{stageStatus}</span>
                        </span>

                        {/* Stage-specific Actions */}
                        {st.id === 'sbom' && sbom && (
                          <button
                            type="button"
                            onClick={() => setActiveViewTab('sbom')}
                            className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-brand-300 hover:text-brand-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-brand-700 dark:hover:text-brand-300"
                            title="Open the SBOM tab"
                          >
                            <ClipboardCheckIcon className="h-3.5 w-3.5" />
                            <span>Open SBOM</span>
                          </button>
                        )}

                        {st.id !== 'sbom' && (() => {
                          const rawLog = recorded?.rawLog || recorded?.log || recorded?.stdout || '';
                          if (!String(rawLog).trim()) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => setSelectedStageLog({
                                name: st.name,
                                tool: st.tool,
                                details: String(rawLog),
                                isRawLog: true,
                                findings: st.findings,
                              })}
                              className="flex items-center gap-1 rounded-lg border border-transparent p-1.5 text-slate-500 transition-colors hover:border-slate-200 hover:bg-white hover:text-brand-600 dark:hover:border-slate-700 dark:hover:bg-slate-800"
                              title="View engine output log"
                              aria-label="View engine output log"
                            >
                              <FileText className="w-4 h-4" />
                              <span className="hidden text-xs font-semibold md:inline">Log</span>
                            </button>
                          );
                        })()}

                        {stageIssueCount > 0 && (
                          <button
                            type="button"
                            onClick={() => openFindingsTab(st.id)}
                            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-brand-300 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-brand-700 dark:hover:text-brand-300"
                            title="Open this check's findings in the Findings tab"
                          >
                            <span>View findings ({stageIssueCount})</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* Tab 3: Software Bill of Materials (SBOM) */}
        {activeViewTab === 'sbom' && sbom && (
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
              <CardHeader
                className="mb-0"
                title={`Software Bill of Materials (SBOM)`}
                icon={<ClipboardCheckIcon className="w-5 h-5 text-brand-600 dark:text-brand-400" />}
              />
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopySbomJson}
                  className="flex items-center gap-1.5 text-xs font-semibold h-9 px-3"
                >
                  {sbomCopied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <CopyIcon className="w-3.5 h-3.5" />}
                  <span>{sbomCopied ? 'Copied' : 'Copy JSON'}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportSbomJson}
                  className="flex items-center gap-1.5 text-xs font-semibold h-9 px-3"
                >
                  <DownloadIcon className="w-3.5 h-3.5" />
                  <span>Export JSON</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">Format</span>
                <span className="mt-1 block font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sbom.bomFormat || 'CycloneDX'} {sbom.specVersion || '1.5'}
                </span>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">Components</span>
                <span className="mt-1 block text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sbomComponents.length}
                </span>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">Licenses</span>
                <span className="mt-1 block text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sbomUniqueLicenses.length}
                </span>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">Serial</span>
                <span
                  className="mt-1 block truncate font-mono text-xs font-semibold text-slate-700 dark:text-slate-300"
                  title={sbom.serialNumber}
                >
                  {sbom.serialNumber || 'urn:uuid:cyclonedx-v1'}
                </span>
              </div>
            </div>

            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-xs">
                <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={sbomSearchQuery}
                  onChange={(e) => setSbomSearchQuery(e.target.value)}
                  placeholder="Search component, version, or PURL..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2">
                <CleanDropdown
                  label="License"
                  value={sbomLicenseFilter}
                  onChange={setSbomLicenseFilter}
                  align="right"
                  dropdownWidth="w-56"
                  options={[
                    { value: 'ALL', label: `All licenses (${sbomComponents.length})` },
                    ...sbomUniqueLicenses.map((license) => ({
                      value: license,
                      label: license,
                    })),
                  ]}
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {filteredSbomComponents.length} of {sbomComponents.length}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <tr>
                    <th className="w-[30%] px-4 py-3">Component</th>
                    <th className="w-[14%] px-4 py-3">Version</th>
                    <th className="w-[26%] px-4 py-3">Package URL</th>
                    <th className="w-[15%] px-4 py-3">License</th>
                    <th className="w-[15%] px-4 py-3">Digest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {filteredSbomComponents.map((comp: any, i: number) => {
                    const lic = comp.licenses?.[0]?.license?.id || comp.licenses?.[0]?.license?.name || '—';
                    const hash = comp.hashes?.[0]?.content || '';
                    return (
                      <tr key={comp.purl || comp.name || i} className="transition-colors hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <PackageIcon className="h-4 w-4 shrink-0 text-brand-500" />
                            <span className="font-medium text-slate-900 dark:text-slate-100">{comp.name}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              {comp.type || 'library'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {comp.version || '—'}
                        </td>
                        <td className="max-w-[240px] truncate px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400" title={comp.purl}>
                          {comp.purl || `pkg:pub/${comp.name}@${comp.version}`}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {lic}
                          </span>
                        </td>
                        <td className="max-w-[150px] truncate px-4 py-3 font-mono text-xs text-slate-400" title={hash}>
                          {hash ? `${hash.substring(0, 12)}…` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredSbomComponents.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No components match the current filter.
                </p>
              )}
            </div>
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
            </div>

            <p className="text-base text-slate-600 dark:text-slate-400 mb-5">
              Detailed vulnerability discoveries, affected source files, and automated remediation guidelines:
            </p>

            {/* Search & Filters */}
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
                <CleanDropdown
                  label="Severity"
                  icon={<AlertTriangleIcon className="h-4 w-4" />}
                  value={severityFilter}
                  onChange={(val) =>
                    setSeverityFilter(
                      val as 'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW',
                    )
                  }
                  options={[
                    {
                      value: 'ALL',
                      label: 'All severities',
                      count: allFindings.length,
                    },
                    {
                      value: 'CRITICAL',
                      label: 'Critical',
                      count: allFindings.filter((f) => f.severity === 'CRITICAL').length,
                      dotColor: 'bg-rose-600',
                    },
                    {
                      value: 'HIGH',
                      label: 'High',
                      count: allFindings.filter((f) => f.severity === 'HIGH').length,
                      dotColor: 'bg-rose-500',
                    },
                    {
                      value: 'MEDIUM',
                      label: 'Medium',
                      count: allFindings.filter((f) => f.severity === 'MEDIUM').length,
                      dotColor: 'bg-amber-500',
                    },
                    {
                      value: 'LOW',
                      label: 'Low',
                      count: allFindings.filter((f) => f.severity === 'LOW').length,
                      dotColor: 'bg-slate-400',
                    },
                  ]}
                  buttonClassName="h-10 py-2"
                  dropdownWidth="w-56"
                  align="right"
                />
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
                    buttonClassName="h-10 py-2"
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
              <div className="space-y-3">
                {filteredFindings.map((f, i) => (
                  <SecurityFindingItem key={`${f.id || 'finding'}-${i}`} finding={f} />
                ))}
              </div>
            )}
          </Card>
        )}

        {/* Tab 4: Security Scan History */}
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
                          <span>Security Checks & Gate Verification ({activeStages.length})</span>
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
                      {selectedStageLog.name} — {selectedStageLog.isRawLog ? 'Engine Output Log' : 'Check Details'}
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
                    <span>{logCopied ? 'Copied!' : selectedStageLog.isRawLog ? 'Copy Log' : 'Copy Details'}</span>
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
                    {selectedStageLog.isRawLog ? 'Execution Output' : 'Check Summary & Details'}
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
