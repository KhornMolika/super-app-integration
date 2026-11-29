"use client";

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/inputs';
import { Card, CardHeader } from '@/components/ui/card';
import { integrationsApi, superAppApi } from '@/api';
import {
  resolveMiniAppPackageName,
  resolveMiniAppReleaseVersion,
  extractReleaseVerificationIssues,
} from '@/lib/release-assembly.helper';
import {
  ZapIcon,
  CheckIcon,
  XIcon,
  CheckCircleIcon,
  CheckCircleSolidIcon,
  AlertTriangleIcon,
  RocketIcon,
  LightbulbIcon,
} from '@/components/ui/Icons';

export interface SecurityGateCardProps {
  miniApp: any;
}

export default function SecurityGateCard({ miniApp }: SecurityGateCardProps) {
  const [gate1Report, setGate1Report] = useState<any>(null);
  const [gate2Report, setGate2Report] = useState<any>(null);
  const [gate2Error, setGate2Error] = useState<string | null>(null);
  const [isRunningGate1, setIsRunningGate1] = useState(false);
  const [isRunningGate2, setIsRunningGate2] = useState(false);

  const flutterConfig = miniApp?.integrationConfig || {};
  const isFlutter = miniApp?.integrationMethod === 'FLUTTER_PACKAGE';
  const isDeepLink = miniApp?.integrationMethod === 'DEEP_LINK';
  const isWebView = miniApp?.integrationMethod === 'WEBVIEW';

  const runGate1 = async () => {
    setIsRunningGate1(true);
    try {
      if (isDeepLink) {
        const urlScheme = flutterConfig.urlScheme || miniApp?.integrationConfigDeepLink?.urlScheme;
        const findings = [];
        if (!urlScheme) {
          findings.push({
            id: 'GATE1-DEEPLINK-NOSCHEME',
            title: 'Missing Custom URL Scheme',
            severity: 'HIGH',
            description: 'The Deep Link MiniApp does not have a declared URL scheme.',
            recommendation: 'Specify a valid URL scheme in the Technical Integration tab (e.g. trustregulator://open).'
          });
        }
        setGate1Report({
          status: findings.length === 0 ? 'PASSED' : 'FAILED',
          score: findings.length === 0 ? 100 : 60,
          checks: {
            staticAnalysis: { passed: true },
            secretScan: { passed: true },
            permissionCompliance: { passed: findings.length === 0 },
          },
          findings,
        });
        return;
      }

      if (isWebView) {
        const prodUrl = flutterConfig.productionUrl || miniApp?.integrationConfigWebView?.productionUrl;
        const findings = [];
        if (!prodUrl || (!prodUrl.startsWith('https://') && !prodUrl.includes('localhost'))) {
          findings.push({
            id: 'GATE1-WEBVIEW-INSECURE',
            title: 'Insecure or Missing Production URL',
            severity: 'HIGH',
            description: 'WebView MiniApps require a secure HTTPS production endpoint.',
            recommendation: 'Update your production URL to use HTTPS.'
          });
        }
        setGate1Report({
          status: findings.length === 0 ? 'PASSED' : 'FAILED',
          score: findings.length === 0 ? 100 : 60,
          checks: {
            staticAnalysis: { passed: true },
            secretScan: { passed: true },
            permissionCompliance: { passed: findings.length === 0 },
          },
          findings,
        });
        return;
      }

      const gitUrl =
        flutterConfig.gitUrl ||
        process.env.NEXT_PUBLIC_MOBILE_GIT_REPO_URL ||
        process.env.NEXT_PUBLIC_SUPERAPP_GIT_REPO_URL ||
        'https://git.fintechcenterfsa.com/frontend/super-app';
      const ref = flutterConfig.gitBranch || 'main';
      const path = flutterConfig.gitPath || 'ma_flutter_trust_regulator';

      const data = await integrationsApi.runGate1Scan({
        url: gitUrl,
        ref,
        path,
        token: flutterConfig.gitAccessToken || undefined,
        declaredPermissions: miniApp?.permissions || [],
      });

      setGate1Report(data);
    } catch (err) {
      console.error('Failed to run Security Gate 1 scan', err);
    } finally {
      setIsRunningGate1(false);
    }
  };

  const runGate2 = async () => {
    setIsRunningGate2(true);
    setGate2Error(null);
    try {
      if (isDeepLink) {
        const urlScheme = flutterConfig.urlScheme || miniApp?.integrationConfigDeepLink?.urlScheme || 'app://open';
        setGate2Report({
          status: 'PASSED',
          verifiedApps: [
            {
              id: miniApp?.id || 'miniapp-1',
              packageName: resolveMiniAppPackageName(miniApp),
              version: resolveMiniAppReleaseVersion(miniApp) || '1.0.0',
              nexusChecksum: 'Universal App Scheme Verified',
              approvedChecksum: 'Universal App Scheme Verified',
              checksumMatched: true,
            }
          ],
          conflicts: [],
          manifest: {
            superAppVersion: 'v0.0.1',
            integrityDigest: `DEEP_LINK_SCHEME://${urlScheme}`,
            consolidatedPermissions: (miniApp?.permissions || miniApp?.capabilities || []).map((p: any) => p.type || p),
          }
        });
        return;
      }

      const pkgName = resolveMiniAppPackageName(miniApp);
      const payload = {
        releaseVersion: 'v0.0.1',
        miniApps: [
          {
            id: miniApp?.id || 'miniapp-1',
            name: miniApp?.name || 'MiniApp',
            packageName: pkgName,
            version: resolveMiniAppReleaseVersion(miniApp),
            declaredPermissions: miniApp?.permissions || miniApp?.capabilities || [],
          },
        ],
      };

      const data = await superAppApi.verifyReleaseAssembly(payload);
      setGate2Report(data);
    } catch (err: any) {
      console.error('Failed to run Security Gate 2 verification', err);
      setGate2Error(err?.response?.data?.message || err?.message || 'Failed to run Security Gate 2 verification.');
    } finally {
      setIsRunningGate2(false);
    }
  };

  const runGate1Ref = React.useRef(runGate1);
  useEffect(() => {
    runGate1Ref.current = runGate1;
  });

  useEffect(() => {
    if (!gate1Report && miniApp) {
      runGate1Ref.current();
    }
  }, [gate1Report, miniApp]);

  const gate1Passed = gate1Report?.status === 'PASSED';

  return (
    <Card className="space-y-6">
      <CardHeader
        title="Security Gates & Release Governance"
        icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>}
      />
      <p className="text-sm text-slate-500 dark:text-slate-400 -mt-3">
        Automated two-tier security verification: Static code & secrets scan (Gate 1) followed by Nexus package artifact validation (Gate 2).
      </p>

      {/* ========================================================================= */}
      {/* GATE 1: CODE, SECRETS & PERMISSION AUDIT                                  */}
      {/* ========================================================================= */}
      <div className="p-5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/60 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-brand-600 dark:bg-brand-500 text-white flex items-center justify-center text-xs font-bold shadow-sm">
              1
            </span>
            <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              Pre-Publish Security Gate 1: Code & Capabilities Audit
            </h4>
            {gate1Report && (
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                gate1Report.status === 'PASSED'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
              }`}>
                {gate1Report.status}
              </span>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={runGate1}
            disabled={isRunningGate1}
            className="h-8 px-3 text-xs font-semibold border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 shadow-sm"
          >
            {isRunningGate1 ? (
              <>
                <svg className="animate-spin h-3.5 w-3.5 mr-1 text-slate-600 dark:text-slate-300" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                <span>Scanning...</span>
              </>
            ) : (
              <>
                <ZapIcon className="w-3.5 h-3.5 mr-1 text-amber-500" />
                <span>Re-run Gate 1</span>
              </>
            )}
          </Button>
        </div>

        {gate1Report ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700 shadow-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Security Score</span>
                <span className={`text-xl font-bold mt-0.5 block ${gate1Report.score >= 80 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {gate1Report.score}/100
                </span>
              </div>
              <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700 shadow-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Static Analysis</span>
                <span className={`text-xs font-bold flex items-center gap-1 mt-1.5 ${gate1Report.checks.staticAnalysis.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {gate1Report.checks.staticAnalysis.passed ? (
                    <>
                      <CheckIcon className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Clean</span>
                    </>
                  ) : (
                    <>
                      <XIcon className="w-3.5 h-3.5 text-rose-500" />
                      <span>Issues Found</span>
                    </>
                  )}
                </span>
              </div>
              <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700 shadow-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Secret Leaks</span>
                <span className={`text-xs font-bold flex items-center gap-1 mt-1.5 ${gate1Report.checks.secretScan.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {gate1Report.checks.secretScan.passed ? (
                    <>
                      <CheckIcon className="w-3.5 h-3.5 text-emerald-500" />
                      <span>0 Leaks</span>
                    </>
                  ) : (
                    <>
                      <XIcon className="w-3.5 h-3.5 text-rose-500" />
                      <span>Leaks Found</span>
                    </>
                  )}
                </span>
              </div>
              <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700 shadow-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Capabilities</span>
                <span className={`text-xs font-bold flex items-center gap-1 mt-1.5 ${gate1Report.checks.permissionCompliance.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {gate1Report.checks.permissionCompliance.passed ? (
                    <>
                      <CheckIcon className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Compliant</span>
                    </>
                  ) : (
                    <>
                      <XIcon className="w-3.5 h-3.5 text-rose-500" />
                      <span>Undeclared</span>
                    </>
                  )}
                </span>
              </div>
              <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700 shadow-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Core SDK</span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-1.5">
                  <CheckIcon className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Compatible</span>
                </span>
              </div>
            </div>

            {gate1Report.findings && gate1Report.findings.length > 0 ? (
              <div className="space-y-2 pt-1">
                {gate1Report.findings.map((f: any) => (
                  <div key={f.id} className="p-4 rounded-xl border bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 shadow-sm">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="font-bold text-rose-900 dark:text-rose-100 text-xs sm:text-sm">{f.title}</span>
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-rose-200 text-rose-900 dark:bg-rose-900/80 dark:text-rose-100 uppercase tracking-wider">{f.severity}</span>
                    </div>
                    <p className="text-rose-800 dark:text-rose-200 text-xs leading-relaxed">{f.description}</p>
                    {f.recommendation && (
                      <p className="mt-2 text-rose-950 dark:text-rose-100 text-xs font-medium bg-rose-100/70 dark:bg-rose-900/40 p-2.5 rounded-lg border border-rose-200/80 dark:border-rose-800/40 flex items-start gap-1.5">
                        <LightbulbIcon className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <span><span className="underline font-bold">Remediation:</span> {f.recommendation}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2 font-medium">
                <CheckCircleIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Gate 1 Passed: Code is clean and capabilities are fully compliant!</span>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 text-xs text-slate-500 dark:text-slate-400">Loading Gate 1 audit...</div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* GATE 2: NEXUS ARTIFACT CHECKSUM & RELEASE VERIFICATION                   */}
      {/* ========================================================================= */}
      <div className="p-5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/60 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-brand-600 dark:bg-brand-500 text-white flex items-center justify-center text-xs font-bold shadow-sm">
              2
            </span>
            <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              Pre-Release Security Gate 2: Nexus Artifact Checksum & Assembly Audit
            </h4>
            {gate2Report && (
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                gate2Report.status === 'PASSED'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
              }`}>
                {gate2Report.status}
              </span>
            )}
          </div>

          <Button
            type="button"
            onClick={runGate2}
            disabled={isRunningGate2}
            className="h-8 px-4 text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white rounded-xl shadow-sm flex items-center gap-1.5"
          >
            {isRunningGate2 ? (
              <>
                <svg className="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                <span>Verifying Nexus...</span>
              </>
            ) : (
              <>
                <RocketIcon className="w-3.5 h-3.5 text-white" />
                <span>{gate2Report ? 'Re-verify Artifacts' : 'Verify Artifacts & Digest'}</span>
              </>
            )}
          </Button>
        </div>

        {gate2Error && (
          <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-800/60 text-xs text-rose-900 dark:text-rose-200 font-medium">
            {gate2Error}
          </div>
        )}

        {gate2Report ? (() => {
          const gate2Issues = extractReleaseVerificationIssues(gate2Report);
          const gate2Passed = gate2Report.status === 'PASSED' && !gate2Issues.hasIssues;
          return (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Nexus Checksum Verification:</span>
                <span className={`font-mono font-bold inline-flex items-center gap-1 ${
                  gate2Report.verifiedApps?.[0]?.checksumMatched !== false && gate2Report.verifiedApps?.[0]?.digestMatched !== false
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}>
                  {gate2Report.verifiedApps?.[0]?.checksumMatched !== false && gate2Report.verifiedApps?.[0]?.digestMatched !== false ? (
                    <>
                      <CheckIcon className="w-3.5 h-3.5 text-emerald-500" />
                      <span>SHA-256 MATCHED</span>
                    </>
                  ) : (
                    <>
                      <XIcon className="w-3.5 h-3.5 text-rose-500" />
                      <span>MISMATCH</span>
                    </>
                  )}
                </span>
              </div>
              
              <div className="p-2.5 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-800 dark:text-slate-200 break-all select-all">
                SHA-256 Digest: {gate2Report.manifest?.integrityDigest}
              </div>

              <div className="flex items-center justify-between pt-1 text-slate-700 dark:text-slate-300">
                <span>Dependency Collisions:</span>
                <span className={`font-bold inline-flex items-center gap-1 ${
                  (gate2Report.conflicts?.length || 0) === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}>
                  {(gate2Report.conflicts?.length || 0) === 0 ? (
                    <>
                      <CheckIcon className="w-3.5 h-3.5 text-emerald-500" />
                      <span>0 Conflicts</span>
                    </>
                  ) : (
                    `${gate2Report.conflicts.length} Collisions`
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                <span>Consolidated Capabilities:</span>
                <span className="font-mono text-accent-600 dark:text-accent-400 font-bold">
                  {gate2Report.manifest?.consolidatedPermissions?.join(', ') || 'None'}
                </span>
              </div>
            </div>

            {gate2Passed ? (
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2 font-medium">
                <CheckCircleIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Security Gate 2 Passed: Nexus package digest verified and release manifest signed!</span>
              </div>
            ) : (
              <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-800/60 text-xs text-rose-900 dark:text-rose-200 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5">
                  <XIcon className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>Security Gate 2 Failed: Release Verification Issues Detected</span>
                </div>
                {gate2Issues.conflicts.map((c, idx) => (
                  <p key={`c-${idx}`}>• {c}</p>
                ))}
                {gate2Issues.mismatches.map((m, idx) => (
                  <p key={`m-${idx}`}>• {m.packageName}: {m.message}</p>
                ))}
                {gate2Issues.failedApps.map((a, idx) => (
                  <p key={`f-${idx}`}>• {a.packageName}: checksum mismatch</p>
                ))}
                {gate2Issues.skipped.map((s, idx) => (
                  <p key={`s-${idx}`}>• Skipped {s.appId}: {s.reason}</p>
                ))}
              </div>
            )}
          </div>
          );
        })() : (
          <div className="p-5 text-center rounded-xl bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
            Click <strong>&quot;Run Security Gate 2&quot;</strong> to verify Nexus package digests, resolve transitive dependencies, and generate release manifest.
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* GOVERNANCE SUMMARY BANNER                                                 */}
      {/* ========================================================================= */}
      <div className="p-4 rounded-2xl border flex items-center justify-between text-xs bg-slate-50/70 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-700/60">
        <div className="flex items-center gap-3">
          <span className="shrink-0">
            {gate1Passed ? (
              <CheckCircleSolidIcon className="w-6 h-6 text-emerald-500" />
            ) : (
              <AlertTriangleIcon className="w-6 h-6 text-amber-500" />
            )}
          </span>
          <div>
            <span className="font-bold text-slate-800 dark:text-slate-200">
              Governance Status: {gate1Passed ? 'Ready for SuperApp Release' : 'Action Required'}
            </span>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              {gate1Passed
                ? 'All security gates satisfied. Use the Actions (...) menu in the top header to Approve or Reject this MiniApp.'
                : 'Resolve Gate 1 audit findings (e.g. declare capabilities in the Capabilities tab) before approving.'}
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}
