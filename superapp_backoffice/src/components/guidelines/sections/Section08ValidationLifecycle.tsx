"use client";

import React from "react";
import dynamic from "next/dynamic";

const LifecycleFlow = dynamic(() => import("@/components/ui/LifecycleFlow"), {
  ssr: false,
  loading: () => (
    <div className="h-64 w-full flex items-center justify-center text-xs text-slate-400 bg-slate-100/50 dark:bg-slate-800/40 rounded-xl animate-pulse">
      Loading lifecycle diagram...
    </div>
  ),
});

export function Section08ValidationLifecycle() {
  return (
    <div className="space-y-6 text-base text-slate-600 dark:text-slate-300">
      <p className="leading-relaxed">
        MiniApps use two orthogonal status axes: <strong>App Status</strong> (<code className="font-mono text-xs">DRAFT</code>, <code className="font-mono text-xs">LIVE</code>, <code className="font-mono text-xs">SUSPENDED</code>, <code className="font-mono text-xs">ARCHIVED</code>) controls catalog visibility on phones, while <strong>Version Status</strong> (8 states) tracks each version from draft submission through review, testing, and release.
      </p>

      <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-900/60">
        <LifecycleFlow />
      </div>

      {/* Version Status Progression Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/95 shadow-sm">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 font-semibold">
              <th className="py-3 px-4">Version Status</th>
              <th className="py-3 px-4">Group</th>
              <th className="py-3 px-4">Next States</th>
              <th className="py-3 px-4">What Happens Here</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-600 dark:text-slate-300">
            <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
              <td className="py-2.5 px-4 font-mono font-bold text-slate-700 dark:text-slate-300">DRAFT</td>
              <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Working</span></td>
              <td className="py-2.5 px-4 font-mono text-xs text-brand-600 dark:text-brand-400">PENDING_REVIEW</td>
              <td className="py-2.5 px-4 text-xs">Developer fills metadata, verifies domain/package, and clicks &quot;Submit for Review&quot;.</td>
            </tr>
            <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
              <td className="py-2.5 px-4 font-mono font-bold text-amber-600 dark:text-amber-400">PENDING_REVIEW</td>
              <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Working</span></td>
              <td className="py-2.5 px-4 font-mono text-xs text-amber-600 dark:text-amber-400">TESTING, READY_TO_PUBLISH, CHANGES_REQUESTED</td>
              <td className="py-2.5 px-4 text-xs">Automated security scan runs (<code className="font-mono">QUEUED / RUNNING / PASSED / FAILED</code>). Super Admin approves once scan passes (compiled apps go to <code className="font-mono">TESTING</code>; WebView/Deep Link go directly to <code className="font-mono">READY_TO_PUBLISH</code>).</td>
            </tr>
            <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
              <td className="py-2.5 px-4 font-mono font-bold text-rose-600 dark:text-rose-400">CHANGES_REQUESTED</td>
              <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Working</span></td>
              <td className="py-2.5 px-4 font-mono text-xs text-rose-600 dark:text-rose-400">PENDING_REVIEW</td>
              <td className="py-2.5 px-4 text-xs">Reviewer requested fixes. Developer updates configuration/info and resubmits for review.</td>
            </tr>
            <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
              <td className="py-2.5 px-4 font-mono font-bold text-cyan-600 dark:text-cyan-400">TESTING</td>
              <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Working</span></td>
              <td className="py-2.5 px-4 font-mono text-xs text-cyan-600 dark:text-cyan-400">READY_TO_PUBLISH, PENDING_REVIEW</td>
              <td className="py-2.5 px-4 text-xs">Compiled apps only (Flutter / Native SDK). CI builds test APK (<code className="font-mono">QUEUED / BUILDING / READY / FAILED</code>); QA verifies in Sandbox/APK and Super Admin clicks &quot;Pass Testing&quot;.</td>
            </tr>
            <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
              <td className="py-2.5 px-4 font-mono font-bold text-teal-600 dark:text-teal-400">READY_TO_PUBLISH</td>
              <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Working</span></td>
              <td className="py-2.5 px-4 font-mono text-xs text-teal-600 dark:text-teal-400">ACTIVE</td>
              <td className="py-2.5 px-4 text-xs">Verified and ready to go live. Super Admin clicks &quot;Activate MiniApp&quot; (or &quot;Publish Live&quot; for updates), setting App Status to <code className="font-mono">LIVE</code>.</td>
            </tr>
            <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
              <td className="py-2.5 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">ACTIVE</td>
              <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">Released</span></td>
              <td className="py-2.5 px-4 font-mono text-xs text-emerald-600 dark:text-emerald-400">PREVIOUS</td>
              <td className="py-2.5 px-4 text-xs">Currently serving to SuperApp end users. When a newer version is published, this version moves to <code className="font-mono">PREVIOUS</code>.</td>
            </tr>
            <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
              <td className="py-2.5 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">PREVIOUS</td>
              <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">Released</span></td>
              <td className="py-2.5 px-4 font-mono text-xs text-indigo-600 dark:text-indigo-400">ACTIVE (Rollback), DEPRECATED</td>
              <td className="py-2.5 px-4 text-xs">Older released version retained for instant zero-binary rollback in Version History.</td>
            </tr>
            <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
              <td className="py-2.5 px-4 font-mono font-bold text-slate-500 dark:text-slate-400">DEPRECATED</td>
              <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">Released</span></td>
              <td className="py-2.5 px-4 font-mono text-xs text-slate-400">None</td>
              <td className="py-2.5 px-4 text-xs">Retired released version kept for historical audit.</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Pre-Submission Enterprise Audit Checklist */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
              ✓
            </div>
            <div>
              <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                Pre-Submission Audit Checklist: Avoid Common Rejections
              </h4>
              <p className="text-xs text-slate-500">
                Verify these 6 criteria before submitting your MiniApp to achieve first-pass approval.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold">
            Pass Rate: 98%
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">1</span>
              canIUse() Capability Introspection
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Every native hardware call (<code className="font-mono">notification</code>, <code className="font-mono">camera</code>, <code className="font-mono">storage</code>) must be guarded with a pre-flight check.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">2</span>
              Capsule Safe Area Margin
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Top-right native capsule controls must have a 96px right padding margin (<code className="font-mono">var(--fsa-capsule-safe-right)</code>).
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">3</span>
              Clean Exit &amp; Process Preservation
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Zero calls to <code className="font-mono">exit(0)</code>, <code className="font-mono">System.exit()</code>, or <code className="font-mono">window.close()</code>. Use <code className="font-mono">FSASuperApp.close()</code>.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">4</span>
              Secure Staff Token Handling
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Employee JWTs are short-lived. Forward via <code className="font-mono">Authorization: Bearer</code> headers; never persist in unencrypted storage.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">5</span>
              Offline Graceful Degradation
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              If the device drops connectivity, display cached attendance and leave records via <code className="font-mono">secure_storage</code> instead of a blank screen.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">6</span>
              Backend Domain Whitelisting
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              All API endpoints invoked by the MiniApp must be declared in the registration manifest's allowed domains.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
