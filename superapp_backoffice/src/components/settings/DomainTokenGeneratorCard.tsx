'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/inputs';
import { miniappsApi } from '@/api/miniapps.api';
import { toast } from '@/components/ui/Toast';
import { copyText } from '@/lib/clipboard';
import { CheckIcon, GlobeIcon, XIcon } from '@/components/ui/Icons';
import {
  generateClientVerificationToken,
  savePreverificationToken,
} from '@/lib/integration-utils';

const RECORDS_STORAGE_KEY = 'superapp_preverification_records';

interface DomainTokenRecord {
  id: string;
  appName: string;
  appId: string;
  domain: string;
  normalizedUrl: string;
  token: string;
  verified: boolean;
  source: 'local' | 'registered';
  createdAt: string;
}

function normalizeDomainAndUrl(raw: string) {
  const trimmed = raw.trim();
  const normalizedUrl =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
  let host = trimmed;
  try {
    host = new URL(normalizedUrl).hostname;
  } catch {
    host = trimmed.replace(/^https?:\/\//, '').split(/[:/]/)[0] || trimmed;
  }
  return { host, normalizedUrl };
}

function deriveAppId(appName: string) {
  const slug = appName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug ? `com.fsa.${slug.replace(/-/g, '_')}` : '';
}

function loadLocalRecords(): DomainTokenRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalRecords(records: DomainTokenRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export function DomainTokenGeneratorCard() {
  const [localRecords, setLocalRecords] = useState<DomainTokenRecord[]>([]);
  const [registeredRecords, setRegisteredRecords] = useState<DomainTokenRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [domainInput, setDomainInput] = useState('');
  const [appNameInput, setAppNameInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  // View detail modal state
  const [selectedRecord, setSelectedRecord] = useState<DomainTokenRecord | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [isVerifyingId, setIsVerifyingId] = useState<string | null>(null);
  const [verifyFeedback, setVerifyFeedback] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const fetchRegisteredWebViewApps = useCallback(async () => {
    try {
      const res: any = await miniappsApi.getAll({ limit: 100 });
      const items: any[] = Array.isArray(res)
        ? res
        : Array.isArray(res?.items)
          ? res.items
          : Array.isArray(res?.data)
            ? res.data
            : [];
      const webviewRows: DomainTokenRecord[] = items
        .filter(
          (app) =>
            String(app?.integrationMethod || '').toUpperCase() === 'WEBVIEW' &&
            (app?.integrationConfig?.productionUrl || app?.productionUrl),
        )
        .map((app) => {
          const url = String(
            app.integrationConfig?.productionUrl || app.productionUrl || '',
          );
          const { host, normalizedUrl } = normalizeDomainAndUrl(url);
          return {
            id: `reg:${app.id}`,
            appName: app.name || app.appId || 'WebView App',
            appId: app.appId || app.id,
            domain: host,
            normalizedUrl,
            token:
              app.integrationConfig?.verificationToken ||
              app.verificationToken ||
              '',
            verified: Boolean(app.isDomainVerified),
            source: 'registered',
            createdAt: app.createdAt || new Date().toISOString(),
          };
        });
      setRegisteredRecords(webviewRows);
    } catch {
      // ignore if user has no apps yet
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setLocalRecords(loadLocalRecords());
    fetchRegisteredWebViewApps();
  }, [fetchRegisteredWebViewApps]);

  // Merge: registered apps take precedence over local pre-registration rows with same appId
  const registeredAppIds = new Set(
    registeredRecords.map((r) => r.appId.toLowerCase()),
  );
  const combinedRecords = [
    ...localRecords.filter((r) => !registeredAppIds.has(r.appId.toLowerCase())),
    ...registeredRecords,
  ];

  const derivedAppId = deriveAppId(appNameInput);

  const buildManifest = (rec: DomainTokenRecord) =>
    JSON.stringify(
      {
        appId: rec.appId,
        verificationToken: rec.token,
        environment: 'PROD',
        allowedDomains: [rec.domain],
        permissions: ['Camera', 'Location', 'Biometrics'],
      },
      null,
      2,
    );

  const copy = (text: string, setCopied: (v: boolean) => void) => {
    copyText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainInput.trim()) {
      toast.error('Please enter a Target Domain / Production URL.');
      return;
    }
    if (!derivedAppId) {
      toast.error('Please enter your App Name.');
      return;
    }

    setIsGenerating(true);
    try {
      const { host, normalizedUrl } = normalizeDomainAndUrl(domainInput);
      let newToken = generateClientVerificationToken();
      try {
        const res = await miniappsApi.generateToken({
          appId: derivedAppId,
          domain: host,
        });
        if (res && res.token) newToken = res.token;
      } catch {
        // client fallback
      }
      const record: DomainTokenRecord = {
        id: `local:${Date.now()}`,
        appName: appNameInput.trim(),
        appId: derivedAppId,
        domain: host,
        normalizedUrl,
        token: newToken,
        verified: false,
        source: 'local',
        createdAt: new Date().toISOString(),
      };

      const nextLocal = [
        record,
        ...localRecords.filter(
          (r) =>
            r.appId.toLowerCase() !== record.appId.toLowerCase() &&
            r.domain.toLowerCase() !== record.domain.toLowerCase(),
        ),
      ];
      setLocalRecords(nextLocal);
      persistLocalRecords(nextLocal);
      savePreverificationToken(newToken, { appId: record.appId, domain: host });

      setIsCreateOpen(false);
      setDomainInput('');
      setAppNameInput('');
      setVerifyFeedback(null);
      setSelectedRecord(record);
      toast.success('Verification token generated.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeleteLocal = (id: string) => {
    const next = localRecords.filter((r) => r.id !== id);
    setLocalRecords(next);
    persistLocalRecords(next);
    if (selectedRecord?.id === id) {
      setSelectedRecord(null);
    }
    toast.success('Removed pre-verification entry.');
  };

  const handleVerifyRecord = async (rec: DomainTokenRecord) => {
    if (!rec.token) {
      toast.error('No verification token found for this entry.');
      return;
    }
    setIsVerifyingId(rec.id);
    setVerifyFeedback(null);
    try {
      const res: any = await miniappsApi.verifyDomain(
        rec.source === 'registered'
          ? {
              id: rec.id.replace(/^reg:/, ''),
              productionUrl: rec.normalizedUrl,
            }
          : {
              productionUrl: rec.normalizedUrl,
              appId: rec.appId,
              verificationToken: rec.token,
            },
      );

      if (res && res.verified) {
        if (rec.source === 'local') {
          const updated = localRecords.map((r) =>
            r.id === rec.id ? { ...r, verified: true } : r,
          );
          setLocalRecords(updated);
          persistLocalRecords(updated);
        } else {
          setRegisteredRecords((prev) =>
            prev.map((r) => (r.id === rec.id ? { ...r, verified: true } : r)),
          );
        }
        if (selectedRecord?.id === rec.id) {
          setSelectedRecord({ ...rec, verified: true });
        }
        const msg =
          res.message ||
          'Domain ownership confirmed! Your app is ready for registration.';
        setVerifyFeedback({ success: true, message: msg });
        toast.success('Domain ownership confirmed!');
      } else {
        const msg =
          res?.message ||
          'Domain verification failed. Ensure /.well-known/superapp-miniapp-association.json is live.';
        setVerifyFeedback({ success: false, message: msg });
        if (selectedRecord?.id !== rec.id) {
          toast.error(msg);
        }
      }
    } catch (err: any) {
      const msg =
        err?.message || 'Could not connect to domain or verification service.';
      setVerifyFeedback({ success: false, message: msg });
      if (selectedRecord?.id !== rec.id) {
        toast.error(msg);
      }
    } finally {
      setIsVerifyingId(null);
    }
  };

  const handleDownloadJson = (rec: DomainTokenRecord) => {
    const blob = new Blob([buildManifest(rec)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'superapp-miniapp-association.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Downloaded superapp-miniapp-association.json');
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-sm dark:shadow-xl dark:shadow-black/35 bg-white dark:bg-slate-900/95 dark:ring-1 dark:ring-white/[0.06] space-y-6">
        {/* Top Bar matching AccessTokensCard */}
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-brand-500/10 border border-brand-500/20 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0 mt-0.5">
              <GlobeIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Domain Pre-Verification Tokens
                </h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  WebView Ownership
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl leading-relaxed">
                Generate domain ownership tokens and{' '}
                <code className="font-mono text-slate-700 dark:text-slate-300">
                  .well-known/superapp-miniapp-association.json
                </code>{' '}
                files before registering your WebView MiniApps.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white font-semibold text-xs py-2 px-4 rounded-xl shadow-xs shrink-0 cursor-pointer transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
            </svg>
            <span>Get Verification Token</span>
          </button>
        </div>

        {/* Table */}
        {isLoading && combinedRecords.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Loading domain verification entries...
          </div>
        ) : combinedRecords.length === 0 ? (
          <div className="py-12 px-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No domain verification tokens yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Click <strong>Get Verification Token</strong> to generate a challenge token and association JSON for your WebView domain.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                  <th className="py-3 px-4">App Name / ID</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {combinedRecords.map((rec) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {rec.appName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {rec.appId}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-300">
                      {rec.domain}
                    </td>
                    <td className="py-3.5 px-4">
                      {rec.verified ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          Pending
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400">
                      {new Date(rec.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setVerifyFeedback(null);
                          setSelectedRecord(rec);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyRecord(rec)}
                        disabled={isVerifyingId === rec.id}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {isVerifyingId === rec.id ? 'Checking...' : 'Verify'}
                      </button>
                      {rec.source === 'local' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteLocal(rec.id)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal 1: Get Verification Token */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <form
            onSubmit={handleCreateToken}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl dark:shadow-black/60 dark:ring-1 dark:ring-white/10 p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  Get Domain Verification Token
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Enter your WebView app name and production domain to generate its challenge token and association JSON.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="modal-appname" className="text-xs font-semibold">
                  App Name <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="modal-appname"
                  value={appNameInput}
                  onChange={(e) => setAppNameInput(e.target.value)}
                  placeholder="e.g. Insurance Portal"
                  required
                />
                {derivedAppId && (
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Derived App ID: {derivedAppId}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="modal-domain" className="text-xs font-semibold">
                  Target Domain / Production URL <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="modal-domain"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="e.g. insurance.example.com or https://my-app.vercel.app"
                  className="font-mono"
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isGenerating || !domainInput.trim() || !derivedAppId}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
              >
                {isGenerating ? 'Generating...' : 'Generate Token'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: View Detail & Test Verification */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl dark:shadow-black/60 dark:ring-1 dark:ring-white/10 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-bold text-slate-900 dark:text-white">
                    {selectedRecord.appName}
                  </h4>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80">
                    {selectedRecord.appId}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1 truncate">
                  {selectedRecord.domain}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            {/* Token row */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                  Verification Token
                </span>
                <code className="text-xs sm:text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 break-all select-all mt-0.5 block">
                  {selectedRecord.token}
                </code>
              </div>
              <button
                type="button"
                onClick={() => copy(selectedRecord.token, setCopiedToken)}
                className="h-8 px-3 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedToken ? 'Copied!' : 'Copy Token'}
              </button>
            </div>

            {/* Association JSON Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-slate-950">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80">
                <p className="text-xs text-slate-600 dark:text-slate-300 truncate min-w-0">
                  Host at{' '}
                  <code className="font-mono text-emerald-700 dark:text-emerald-400">
                    public/.well-known/superapp-miniapp-association.json
                  </code>
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copy(buildManifest(selectedRecord), setCopiedJson)}
                    className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedJson ? 'Copied' : 'Copy JSON'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadJson(selectedRecord)}
                    className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Download .json
                  </button>
                </div>
              </div>
              <pre className="max-h-52 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
                {buildManifest(selectedRecord)}
              </pre>
            </div>

            {verifyFeedback && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  verifyFeedback.success
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                }`}
              >
                {verifyFeedback.success ? (
                  <CheckIcon className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <XIcon className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{verifyFeedback.message}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleVerifyRecord(selectedRecord)}
                disabled={isVerifyingId === selectedRecord.id}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <GlobeIcon className="w-3.5 h-3.5" />
                <span>
                  {isVerifyingId === selectedRecord.id
                    ? 'Checking Live Domain...'
                    : 'Test Verification Now'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DomainTokenGeneratorCard;
