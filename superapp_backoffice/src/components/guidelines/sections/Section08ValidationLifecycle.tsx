"use client";

import React from "react";
import LifecycleFlow from "@/components/ui/LifecycleFlow";

const APP_STATUSES = [
  {
    status: "DRAFT",
    label: "Draft",
    visibility: "Not visible on phones",
    desc: "New MiniApp before its first version is activated. Developers can edit info, configure integration, and submit for review.",
    badgeClass: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700",
    dotClass: "bg-slate-400",
  },
  {
    status: "LIVE",
    label: "Live",
    visibility: "Visible & openable on phones",
    desc: "At least one ACTIVE version is serving end users. New working versions can be developed and reviewed in parallel without downtime.",
    badgeClass: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700",
    dotClass: "bg-emerald-500",
  },
  {
    status: "SUSPENDED",
    label: "Suspended",
    visibility: "Temporarily hidden from users",
    desc: "Super Admin paused catalog visibility. Can be resumed back to LIVE or archived cleanly.",
    badgeClass: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700",
    dotClass: "bg-amber-500",
  },
  {
    status: "ARCHIVED",
    label: "Archived",
    visibility: "Retired from catalog",
    desc: "Decommissioned by Super Admin. Can be restored as DRAFT or permanently deleted.",
    badgeClass: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700",
    dotClass: "bg-rose-500",
  },
];

export function Section08ValidationLifecycle() {
  return (
    <div className="space-y-8 text-base text-slate-600 dark:text-slate-300">
      <p className="leading-relaxed">
        MiniApps separate visibility on phones from version release state using two independent axes: <strong>App Status</strong> and <strong>Version Status</strong>.
      </p>

      {/* Part 1: App Status (4 States) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="font-bold text-slate-900 dark:text-white text-base">
            1. App Status — &ldquo;Can users open it on phones?&rdquo;
          </h4>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            4 States: DRAFT • LIVE • SUSPENDED • ARCHIVED
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {APP_STATUSES.map((item) => (
            <div
              key={item.status}
              className="p-4 rounded-xl border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.09),0_2px_4px_-1px_rgba(15,23,42,0.05)] dark:shadow-lg dark:shadow-black/25 bg-white dark:bg-slate-900/75 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border ${item.badgeClass}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${item.dotClass}`} />
                    {item.status}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {item.visibility}
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Part 2: Version Status (8 States) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="font-bold text-slate-900 dark:text-white text-base">
            2. Version Status — &ldquo;Where is this version?&rdquo;
          </h4>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            8 States: 5 Working • 3 Released
          </span>
        </div>

        <div className="p-4 rounded-2xl border border-slate-300/85 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-900/60 shadow-xs">
          <LifecycleFlow />
        </div>
      </div>

      {/* Version Status Progression Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-300/85 dark:border-slate-700/80 bg-white dark:bg-slate-900/95 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.11),0_2px_4px_-1px_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.03] dark:ring-white/[0.04]">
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
      <div className="rounded-2xl border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.11),0_2px_4px_-1px_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.03] dark:ring-white/[0.04] bg-white dark:bg-slate-900/75 p-6 space-y-4 shadow-xs">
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
          <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold">
            Pre-Submission Gate
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
          <div className="p-3.5 rounded-xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">1</span>
              canIUse() Capability Introspection
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Every native hardware call (<code className="font-mono">get_location</code>, <code className="font-mono">scan_qr_code</code>, <code className="font-mono">secure_storage</code>) must be guarded with a pre-flight check.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">2</span>
              Capsule Safe Area Margin
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Top-right native capsule controls must have a 96px right padding margin (<code className="font-mono">var(--fsa-capsule-safe-right)</code>).
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">3</span>
              Clean Exit &amp; Process Preservation
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Zero calls to <code className="font-mono">exit(0)</code>, <code className="font-mono">System.exit()</code>, or <code className="font-mono">window.close()</code>. Use <code className="font-mono">FSASuperApp.close()</code>.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">4</span>
              Secure Staff Token Handling
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Employee JWTs are short-lived. Forward via <code className="font-mono">Authorization: Bearer</code> headers; never persist in unencrypted storage.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/40 space-y-1">
            <strong className="text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">5</span>
              Offline Graceful Degradation
            </strong>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              If the device drops connectivity, display cached attendance and leave records via <code className="font-mono">secure_storage</code> instead of a blank screen.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-300/85 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/40 space-y-1">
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
