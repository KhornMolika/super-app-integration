"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Lock } from "lucide-react";
import { usePrototype } from "@/components/PrototypeProvider";
import { CANONICAL_CAPABILITIES } from "@/lib/mock-data";

export default function RequestNewVersionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { miniApps, updateMiniApp, notify } = usePrototype();

  const app = useMemo(
    () => miniApps.find((m) => m.id === id) ?? miniApps[0],
    [miniApps, id]
  );

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [targetVersion, setTargetVersion] = useState(() => {
    const parts = app.currentVersion.split(".").map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      return `${parts[0]}.${parts[1] + 1}.0`;
    }
    return "1.1.0";
  });
  const [changelog, setChangelog] = useState("");
  const [packageRef, setPackageRef] = useState(
    app.config.productionUrl ?? app.config.packageName ?? "release-artifact.tar.gz"
  );
  const [targetAudience, setTargetAudience] = useState(app.targetAudience);
  const [selectedCaps, setSelectedCaps] = useState<string[]>(
    app.capabilities.map((c) => c.type)
  );

  const addedCaps = selectedCaps.filter(
    (c) => !app.capabilities.some((existing) => existing.type === c)
  );
  const removedCaps = app.capabilities
    .map((c) => c.type)
    .filter((c) => !selectedCaps.includes(c));

  const submitVersion = () => {
    updateMiniApp(app.id, (prev) => ({
      ...prev,
      currentVersion: targetVersion,
      lifecycle: "SUBMITTED",
      securityScan: "RUNNING",
      targetAudience,
      versions: [
        {
          version: targetVersion,
          status: "IN_REVIEW",
          releasedAt: "Just now",
          author: prev.ownerName,
          changelog: changelog || "New version submission",
          packageRef,
          checksum: "sha256:pending-scan",
          capabilitiesAdded: addedCaps,
        },
        ...prev.versions,
      ],
      activity: [
        {
          id: `ver-${Date.now()}`,
          actor: prev.ownerName,
          action: `Submitted v${targetVersion}`,
          detail: changelog || "New release revision submitted for CI Gate 1",
          time: "Just now",
        },
        ...prev.activity,
      ],
    }));
    notify(`v${targetVersion} submitted for review · Production untouched`);
    router.push(`/miniapps/${app.id}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFAF5] dark:bg-[#131B0A]">
      <header className="sticky top-0 z-30 bg-[#FDFAF5]/95 dark:bg-[#131B0A]/95 backdrop-blur-md hairline-b">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <Link
            href={`/miniapps/${app.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {app.name}
          </Link>

          <div className="flex items-center gap-1">
            {[
              { n: 1 as const, label: "1. Version & Config" },
              { n: 2 as const, label: "2. Capabilities & Audience" },
              { n: 3 as const, label: "3. Review Diff" },
            ].map((s) => (
              <button
                key={s.n}
                type="button"
                onClick={() => setStep(s.n)}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  step === s.n
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-500"
                }`}
              >
                {step === s.n && (
                  <motion.span
                    layoutId="ver-step-pill"
                    transition={{ type: "spring", stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-slate-100 dark:bg-slate-800 -z-10"
                  />
                )}
                {s.label}
              </button>
            ))}
          </div>

          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500">
            <Lock className="w-3 h-3" />
            {app.method}
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -8 }}
            transition={{ duration: 0.16 }}
          >
            {step === 1 && (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                <div className="pb-6">
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Request New Version
                  </h1>
                  <p className="mt-1 text-sm text-slate-500">
                    Active production v{app.currentVersion} stays live until
                    this revision is approved.
                  </p>
                </div>

                <div className="py-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1.5">
                      Current Active Version
                    </label>
                    <input
                      disabled
                      value={`v${app.currentVersion}`}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/50 px-3.5 py-2 text-sm font-mono text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Target Version *
                    </label>
                    <input
                      value={targetVersion}
                      onChange={(e) => setTargetVersion(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-mono focus:border-brand-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {app.method} Reference / Artifact
                    </label>
                    <input
                      value={packageRef}
                      onChange={(e) => setPackageRef(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-mono focus:border-brand-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Release Notes / Changelog *
                    </label>
                    <textarea
                      rows={3}
                      value={changelog}
                      onChange={(e) => setChangelog(e.target.value)}
                      placeholder="Summarize what changed in this release..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                <div className="pb-6">
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Capabilities & Target Audience
                  </h1>
                  <p className="mt-1 text-sm text-slate-500">
                    New capability requests are highlighted in the review diff.
                  </p>
                </div>
                <div className="py-6 flex flex-wrap gap-2">
                  {CANONICAL_CAPABILITIES.map((cap) => {
                    const active = selectedCaps.includes(cap.type);
                    const isNew =
                      active &&
                      !app.capabilities.some((e) => e.type === cap.type);
                    return (
                      <button
                        key={cap.type}
                        type="button"
                        onClick={() =>
                          setSelectedCaps((prev) =>
                            active
                              ? prev.filter((x) => x !== cap.type)
                              : [...prev, cap.type]
                          )
                        }
                        className={`rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                          active
                            ? "border-brand-500 bg-brand-500 text-white"
                            : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {cap.label}
                        {isNew ? " (New)" : ""}
                      </button>
                    );
                  })}
                </div>
                <div className="py-6">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Target Audience
                  </label>
                  <select
                    value={targetAudience}
                    onChange={(e) =>
                      setTargetAudience(
                        e.target.value as typeof targetAudience
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm"
                  >
                    <option value="PUBLIC">PUBLIC</option>
                    <option value="ALL_FSA_STAFF">ALL_FSA_STAFF</option>
                    <option value="ORGANIZATION_ONLY">ORGANIZATION_ONLY</option>
                  </select>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                <div className="pb-6">
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Review Version Diff
                  </h1>
                  <p className="mt-1 text-sm text-slate-500">
                    Side-by-side comparison before triggering CI Gate 1.
                  </p>
                </div>

                <div className="py-6 grid grid-cols-2 gap-6 text-xs">
                  <div>
                    <p className="font-mono text-slate-400 uppercase mb-2">
                      Active (v{app.currentVersion})
                    </p>
                    <div className="space-y-1.5 text-slate-600 dark:text-slate-300">
                      <div>Audience: {app.targetAudience}</div>
                      <div>Capabilities: {app.capabilities.length}</div>
                    </div>
                  </div>
                  <div>
                    <p className="font-mono text-brand-600 dark:text-brand-400 uppercase mb-2">
                      Proposed (v{targetVersion})
                    </p>
                    <div className="space-y-1.5 text-slate-900 dark:text-white">
                      <div>Audience: {targetAudience}</div>
                      <div>Capabilities: {selectedCaps.length}</div>
                      {addedCaps.length > 0 && (
                        <div className="text-emerald-600 dark:text-emerald-400 font-mono">
                          + Added: {addedCaps.join(", ")}
                        </div>
                      )}
                      {removedCaps.length > 0 && (
                        <div className="text-rose-600 dark:text-rose-400 font-mono">
                          - Removed: {removedCaps.join(", ")}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="mt-8 pt-5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : s))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-medium disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Previous
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : s))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Continue
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submitVersion}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 px-5 py-2 text-xs font-semibold text-white"
            >
              Submit v{targetVersion} for Review
              <Check className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
