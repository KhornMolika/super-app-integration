"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  RefreshCw,
  Sparkles,
  UploadCloud,
  Lock,
  Plus,
  X,
  KeyRound,
  AlertTriangle,
  Globe,
  GitBranch,
  Smartphone,
  ShieldCheck,
} from "lucide-react";
import { WizardForm } from "./wizard-types";
import { CopyChip } from "@/components/ui/Primitives";
import { Switch } from "@/components/motion/switch";
import {
  Tabs as BeuiTabs,
  TabsList as BeuiTabsList,
  TabsTrigger as BeuiTabsTrigger,
} from "@/components/motion/tabs";

const INPUT_CLS =
  "w-full rounded-xl border border-border bg-card px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-ring focus:outline-none transition-colors";

const MONO_INPUT_CLS = `${INPUT_CLS} font-mono`;

export function MethodSetupStep({
  form,
  setForm,
  totalSteps,
  onInspectFlutter,
  onInspectNative,
  onVerifyDomain,
  inspecting,
}: {
  form: WizardForm;
  setForm: React.Dispatch<React.SetStateAction<WizardForm>>;
  totalSteps: number;
  onInspectFlutter: (simulateConflict?: boolean) => void;
  onInspectNative: (platform: "android" | "ios") => void;
  onVerifyDomain: () => void;
  inspecting: boolean;
}) {
  const [domainDraft, setDomainDraft] = useState("");
  const [deepLinkPlatform, setDeepLinkPlatform] = useState<
    "BOTH" | "ANDROID" | "IOS"
  >("BOTH");
  const [showRawLog, setShowRawLog] = useState(false);
  const [refsLoaded, setRefsLoaded] = useState(false);
  const [fetchingRefs, setFetchingRefs] = useState(false);
  const [selectedCommit, setSelectedCommit] = useState("8f21a9c");
  const [publicDeployKey, setPublicDeployKey] = useState("");
  const [generatingKey, setGeneratingKey] = useState(false);

  const canFetchRefs =
    Boolean(form.gitUrl.trim()) &&
    (!form.isPrivateRepo || Boolean(publicDeployKey));

  const handleGenerateDeployKey = () => {
    setGeneratingKey(true);
    setTimeout(() => {
      const pub = `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK8v9xQ2mR7pT4wL1nZ6fJ3hY5cB0dE2aS9uP fsa-ci-${(form.appId || "miniapp").slice(0, 16)}`;
      setPublicDeployKey(pub);
      setForm((p) => ({
        ...p,
        deployKeyTitle: "fsa-ci-deploy",
        deployKey: "encrypted-server-key-id",
      }));
      setGeneratingKey(false);
    }, 350);
  };

  const handleFetchRefs = () => {
    if (!canFetchRefs) return;
    setFetchingRefs(true);
    setTimeout(() => {
      setRefsLoaded(true);
      setFetchingRefs(false);
    }, 450);
  };

  const addDomain = () => {
    const clean = domainDraft.trim().toLowerCase();
    if (!clean || form.allowedDomains.includes(clean)) return;
    setForm((p) => ({ ...p, allowedDomains: [...p.allowedDomains, clean] }));
    setDomainDraft("");
  };

  const removeDomain = (d: string) => {
    setForm((p) => ({
      ...p,
      allowedDomains: p.allowedDomains.filter((x) => x !== d),
    }));
  };

  const schemeForbidden = /^(https?|file|javascript):/i.test(form.urlScheme);

  return (
    <div className="space-y-6">
      <div className="pb-6 hairline-b">
        <p className="text-xs font-mono uppercase tracking-wider text-primary">
          Step 2 of {totalSteps} · {form.method.replace("_", " ")} Setup
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
          Configure Integration & Extract Metadata
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Provide runtime coordinates or inspect an artifact to auto-fill
          locked identifiers.
        </p>
      </div>

      {/* ==================== 2.1 WEBVIEW ==================== */}
      {form.method === "WEBVIEW" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 divide-y divide-border rounded-2xl border border-border bg-card px-5">
            <div className="py-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Production HTTPS URL *
                </label>
                <input
                  value={form.productionUrl}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      productionUrl: e.target.value,
                      isDomainVerified: false,
                      domainVerifiedAt: "",
                    }))
                  }
                  placeholder="https://miniapp.partner.gov.kh"
                  className={MONO_INPUT_CLS}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Allowed Origins (CSP Whitelist) *
                </label>
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 py-1.5">
                  {form.allowedDomains.map((d) => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-mono text-foreground"
                    >
                      {d}
                      <button
                        type="button"
                        onClick={() => removeDomain(d)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  <input
                    value={domainDraft}
                    onChange={(e) => setDomainDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        addDomain();
                      }
                    }}
                    placeholder="Add origin & press Enter..."
                    className="flex-1 min-w-[140px] bg-transparent py-1 text-xs font-mono text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addDomain}
                    className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    title="Add origin"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="py-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-medium text-foreground block">
                    Host Association Manifest *
                  </span>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    /.well-known/superapp-miniapp-association.json
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      verificationToken: `tok_live_${Math.random()
                        .toString(36)
                        .slice(2, 14)}`,
                      isDomainVerified: false,
                      domainVerifiedAt: "",
                    }))
                  }
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Regenerate Token
                </button>
              </div>

              <div className="rounded-xl border border-border bg-secondary/70 p-3.5 relative">
                <div className="absolute top-2.5 right-2.5">
                  <CopyChip value={form.verificationToken} />
                </div>
                <pre className="text-[11px] font-mono text-foreground overflow-x-auto leading-relaxed">
{`{
  "appId": "${form.appId || "your_miniapp_id"}",
  "verificationToken": "${form.verificationToken}",
  "allowedDomains": ${JSON.stringify(
    form.allowedDomains.length ? form.allowedDomains : ["miniapp.partner.gov.kh"]
  )},
  "capabilities": ["get_location", "scan_qr_code"]
}`}
                </pre>
              </div>
            </div>
          </div>

          {/* Right Live Verification Panel */}
          <aside className="lg:col-span-5 rounded-2xl bg-[#24330F] text-[#FDFAF5] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#FDFAF5]/65">
                Domain Ownership
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-mono ${
                  form.isDomainVerified
                    ? "bg-[#D4E59C]/20 text-[#D4E59C]"
                    : "bg-[#FDFAF5]/12 text-[#FDFAF5]/80"
                }`}
              >
                {form.isDomainVerified ? "Verified" : "Pending"}
              </span>
            </div>

            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {form.productionUrl || "Awaiting https:// endpoint"}
              </p>
              <p className="text-xs text-[#FDFAF5]/70">
                {form.isDomainVerified && form.domainVerifiedAt
                  ? `Verified at ${form.domainVerifiedAt}`
                  : "Place the token on your domain and click Verify Now."}
              </p>
            </div>

            <button
              type="button"
              onClick={onVerifyDomain}
              disabled={inspecting}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FDFAF5] text-[#24330F] hover:opacity-90 px-4 py-2 text-xs font-semibold transition-opacity"
            >
              {inspecting ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              {form.isDomainVerified ? "Re-verify Domain" : "Verify Domain Now"}
            </button>
          </aside>
        </div>
      )}

      {/* ==================== 2.2 FLUTTER_PACKAGE ==================== */}
      {form.method === "FLUTTER_PACKAGE" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-5">
            <BeuiTabs
              value={form.sourceType}
              onValueChange={(v) =>
                setForm((p) => ({ ...p, sourceType: v as "ARTIFACT" | "GIT" }))
              }
              variant="segment"
            >
              <BeuiTabsList className="w-full">
                <BeuiTabsTrigger value="ARTIFACT" className="text-xs flex-1">
                  Artifact (.zip / .tar.gz)
                </BeuiTabsTrigger>
                <BeuiTabsTrigger value="GIT" className="text-xs flex-1">
                  Git Repository
                </BeuiTabsTrigger>
              </BeuiTabsList>
            </BeuiTabs>

            <AnimatePresence mode="wait">
              {form.sourceType === "ARTIFACT" ? (
                <motion.div
                  key="artifact"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="space-y-4"
                >
                  <div className="rounded-xl border border-dashed border-border-strong bg-secondary/50 p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                        <UploadCloud className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground">
                          Inspect Flutter Archive
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Runs 5 pre-flight checks immediately on upload
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onInspectFlutter(true)}
                        disabled={inspecting}
                        className="rounded-lg border border-border bg-card hover:bg-secondary px-3 py-1.5 text-xs font-medium text-foreground"
                      >
                        Test Conflict
                      </button>
                      <button
                        type="button"
                        onClick={() => onInspectFlutter(false)}
                        disabled={inspecting}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 px-3.5 py-1.5 text-xs font-semibold"
                      >
                        {inspecting ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        Inspect .tar.gz
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-foreground mb-1.5">
                        Package Name *
                      </label>
                      <input
                        value={form.packageName}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, packageName: e.target.value }))
                        }
                        placeholder="micro_lending_miniapp"
                        className={MONO_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-foreground mb-1.5">
                        Version Constraint *
                      </label>
                      <input
                        value={form.versionConstraint}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            versionConstraint: e.target.value,
                          }))
                        }
                        placeholder="^1.0.0"
                        className={MONO_INPUT_CLS}
                      />
                    </div>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="git"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="space-y-4"
                >
                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1.5">
                      Git Repository URL *
                    </label>
                    <input
                      value={form.gitUrl}
                      onChange={(e) => {
                        setRefsLoaded(false);
                        setForm((p) => ({ ...p, gitUrl: e.target.value }));
                      }}
                      placeholder="git@git.fintechcenterfsa.com:org/miniapp.git"
                      className={MONO_INPUT_CLS}
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                      <GitBranch className="w-3.5 h-3.5 text-muted-foreground" />
                      Private Repository (SSH Deploy Key)
                    </span>
                    <Switch
                      checked={form.isPrivateRepo}
                      onCheckedChange={(checked) => {
                        setRefsLoaded(false);
                        setForm((p) => ({
                          ...p,
                          isPrivateRepo: checked,
                          authMethod: checked ? "deploy_key" : "none",
                        }));
                      }}
                      ariaLabel="Private Repository"
                    />
                  </div>

                  {form.isPrivateRepo && (
                    <div className="space-y-3 pt-2 border-t border-border">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                          <KeyRound className="w-3.5 h-3.5 text-primary" />
                          Platform-Generated SSH Deploy Key
                        </span>
                        <button
                          type="button"
                          onClick={handleGenerateDeployKey}
                          disabled={generatingKey}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card hover:bg-secondary px-3 py-1 text-[11px] font-semibold text-foreground"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${
                              generatingKey ? "animate-spin" : ""
                            }`}
                          />
                          {publicDeployKey ? "Regenerate Key" : "Generate Public Key"}
                        </button>
                      </div>

                      {publicDeployKey ? (
                        <div className="space-y-2 rounded-xl border border-border bg-secondary/70 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-muted-foreground">
                              Add this public key to your repo&apos;s{" "}
                              <strong className="text-foreground">
                                Deploy Keys
                              </strong>{" "}
                              (read-only):
                            </span>
                            <CopyChip value={publicDeployKey} />
                          </div>
                          <code className="block text-[11px] font-mono text-foreground break-all">
                            {publicDeployKey}
                          </code>
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          Click <strong>Generate Public Key</strong> to create a
                          read-only deploy key for your Git repository.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Ref & Commit Picker (Branches, Tags, Commits) */}
                  <div className="space-y-2.5 pt-2 border-t border-border">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-foreground">
                        Branch / Tag &amp; Commit *
                      </label>
                      <button
                        type="button"
                        onClick={handleFetchRefs}
                        disabled={!canFetchRefs || fetchingRefs}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground disabled:opacity-40 px-3 py-1 text-[11px] font-semibold transition-opacity"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${
                            fetchingRefs ? "animate-spin" : ""
                          }`}
                        />
                        {refsLoaded ? "Refresh Refs" : "Fetch Refs"}
                      </button>
                    </div>

                    {!refsLoaded ? (
                      <p className="text-[11px] text-muted-foreground">
                        {form.isPrivateRepo
                          ? "Enter Git URL and SSH Deploy Key above, then click Fetch Refs to load branches, tags, and commits."
                          : "Enter Git URL above, then click Fetch Refs to load branches, tags, and commits."}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <select
                          value={form.gitBranch}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, gitBranch: e.target.value }))
                          }
                          className={MONO_INPUT_CLS}
                        >
                          <optgroup label="Branches">
                            <option value="main">branch: main</option>
                            <option value="develop">branch: develop</option>
                            <option value="release/1.2">
                              branch: release/1.2
                            </option>
                          </optgroup>
                          <optgroup label="Tags">
                            <option value="v1.2.0">tag: v1.2.0</option>
                            <option value="v1.1.0">tag: v1.1.0</option>
                          </optgroup>
                        </select>

                        <select
                          value={selectedCommit}
                          onChange={(e) => setSelectedCommit(e.target.value)}
                          className={MONO_INPUT_CLS}
                        >
                          <option value="8f21a9c">
                            8f21a9c · Fix QR scanner timeout
                          </option>
                          <option value="3c09d12">
                            3c09d12 · Update flutter_sdk 1.1.0
                          </option>
                          <option value="a4b7e01">
                            a4b7e01 · Initial MiniAppEntry
                          </option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1.5">
                      Monorepo Subdirectory (Optional)
                    </label>
                    <input
                      value={form.gitPath}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, gitPath: e.target.value }))
                      }
                      placeholder="packages/miniapp_core"
                      className={MONO_INPUT_CLS}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Right Live Pre-flight Compatibility Checklist */}
          <aside className="lg:col-span-5 rounded-2xl bg-[#24330F] text-[#FDFAF5] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#FDFAF5]/65">
                Pre-flight Compatibility
              </span>
              {form.flutterCompatible === true && (
                <span className="rounded-full bg-[#D4E59C]/20 px-2.5 py-0.5 text-[10px] font-mono text-[#D4E59C]">
                  5/5 Passed
                </span>
              )}
              {form.flutterCompatible === false && (
                <span className="rounded-full bg-rose-500/25 px-2.5 py-0.5 text-[10px] font-mono text-rose-200">
                  Blocked
                </span>
              )}
              {form.flutterCompatible === null && (
                <ShieldCheck className="w-4 h-4 text-[#FDFAF5]/50" />
              )}
            </div>

            {form.flutterChecks.length === 0 ? (
              <p className="text-xs text-[#FDFAF5]/70 leading-relaxed">
                Upload a <code className="font-mono">.tar.gz</code> or click{" "}
                <strong className="text-[#FDFAF5]">Inspect</strong> /{" "}
                <strong className="text-[#FDFAF5]">Test Conflict</strong> to
                preview the 5 blocking compatibility checks and fix suggestions.
              </p>
            ) : (
              <div className="space-y-2.5">
                {form.flutterChecks.map((chk) => (
                  <div
                    key={chk.code}
                    className={`rounded-xl p-2.5 text-xs ${
                      chk.passed
                        ? "bg-[#FDFAF5]/5"
                        : "bg-rose-950/50 border border-rose-400/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold flex items-center gap-1.5">
                        {chk.passed ? (
                          <Check className="w-3.5 h-3.5 text-[#D4E59C] shrink-0" />
                        ) : (
                          <X className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                        )}
                        {chk.title}
                      </span>
                      {chk.file && (
                        <span className="font-mono text-[10px] text-[#FDFAF5]/55">
                          {chk.file}
                        </span>
                      )}
                    </div>
                    {!chk.passed && (
                      <div className="mt-1.5 pl-5 space-y-1">
                        <p className="text-[11px] text-rose-200">
                          {chk.message}
                        </p>
                        {chk.suggestion && (
                          <p className="text-[11px] text-[#D4E59C]">
                            Fix: {chk.suggestion}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {form.flutterRawLog && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowRawLog((v) => !v)}
                      className="text-[11px] font-mono text-[#FDFAF5]/70 hover:text-[#FDFAF5] underline"
                    >
                      {showRawLog ? "Hide raw log" : "View raw log"}
                    </button>
                    {showRawLog && (
                      <pre className="mt-2 rounded-lg bg-black/40 p-2.5 text-[10px] font-mono text-[#FDFAF5]/80 overflow-x-auto whitespace-pre-wrap">
                        {form.flutterRawLog}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ==================== 2.3 NATIVE_SDK ==================== */}
      {form.method === "NATIVE_SDK" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Android (.aar) */}
          <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Android
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  An <code className="font-mono">.aar</code> file, up to 50 MB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onInspectNative("android")}
                disabled={inspecting}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                <Sparkles className="w-3 h-3" />
                Simulate .aar
              </button>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong bg-secondary/50 px-3.5 py-2.5 cursor-pointer hover:bg-secondary/80 transition-colors">
              <span className="text-xs font-mono text-foreground truncate">
                {form.androidArtifactFilename || "Choose .aar file..."}
              </span>
              <span className="rounded-lg bg-primary text-primary-foreground px-2.5 py-1 text-[11px] font-semibold shrink-0">
                Browse
              </span>
              <input
                type="file"
                accept=".aar"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setForm((p) => ({
                      ...p,
                      androidArtifactFilename: file.name,
                    }));
                    onInspectNative("android");
                  }
                }}
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Package *
                </label>
                <input
                  value={form.androidPackageName}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      androidPackageName: e.target.value,
                    }))
                  }
                  placeholder="com.ftc.ff"
                  className={MONO_INPUT_CLS}
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-xs font-medium mb-1">
                  Entry class{" "}
                  <Lock className="w-3 h-3 text-muted-foreground" />
                </label>
                <input
                  value={form.androidObjectName}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      androidObjectName: e.target.value,
                    }))
                  }
                  placeholder="FfSDK"
                  className={`${MONO_INPUT_CLS} bg-secondary/60`}
                />
              </div>
            </div>

            {(form.androidMavenGroupId ||
              form.androidMavenArtifactId ||
              form.androidMavenVersion) && (
              <p className="text-[11px] text-muted-foreground font-mono">
                Maven details:{" "}
                {form.androidMavenGroupId || "com.fsa.sdk"}:
                {form.androidMavenArtifactId || "ff-sdk"}:
                {form.androidMavenVersion || "1.0.0"}
              </p>
            )}
          </div>

          {/* iOS (.xcframework.zip) */}
          <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-foreground">iOS</h3>
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                    Optional
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  An <code className="font-mono">.xcframework</code> in a{" "}
                  <code className="font-mono">.zip</code>, up to 50 MB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onInspectNative("ios")}
                disabled={inspecting}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                <Sparkles className="w-3 h-3" />
                Simulate .zip
              </button>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong bg-secondary/50 px-3.5 py-2.5 cursor-pointer hover:bg-secondary/80 transition-colors">
              <span className="text-xs font-mono text-foreground truncate">
                {form.iosArtifactFilename || "Choose .xcframework.zip..."}
              </span>
              <span className="rounded-lg bg-primary text-primary-foreground px-2.5 py-1 text-[11px] font-semibold shrink-0">
                Browse
              </span>
              <input
                type="file"
                accept=".zip"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setForm((p) => ({
                      ...p,
                      iosArtifactFilename: file.name,
                    }));
                    onInspectNative("ios");
                  }
                }}
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium mb-1">Module</label>
                <input
                  value={form.iosModuleName}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, iosModuleName: e.target.value }))
                  }
                  placeholder="FfSDK"
                  className={MONO_INPUT_CLS}
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-xs font-medium mb-1">
                  Entry class{" "}
                  <Lock className="w-3 h-3 text-muted-foreground" />
                </label>
                <input
                  value={form.iosTypeName}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, iosTypeName: e.target.value }))
                  }
                  placeholder="FfSDKView"
                  className={`${MONO_INPUT_CLS} bg-secondary/60`}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 2.4 DEEP_LINK ==================== */}
      {form.method === "DEEP_LINK" && (
        <div className="rounded-2xl border border-border bg-card divide-y divide-border">
          <div className="p-5 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">
                Custom URI Scheme *
              </label>
              {schemeForbidden && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive">
                  <AlertTriangle className="w-3 h-3" />
                  http, https, file, javascript prohibited
                </span>
              )}
            </div>
            <input
              value={form.urlScheme}
              onChange={(e) =>
                setForm((p) => ({ ...p, urlScheme: e.target.value }))
              }
              placeholder="taxapp://open"
              className={`${MONO_INPUT_CLS} ${
                schemeForbidden
                  ? "border-destructive focus:border-destructive"
                  : ""
              }`}
            />
          </div>

          <div className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">
                Platform &amp; Store Fallbacks
              </span>
              <BeuiTabs
                value={deepLinkPlatform}
                onValueChange={(v) =>
                  setDeepLinkPlatform(v as typeof deepLinkPlatform)
                }
                variant="segment"
              >
                <BeuiTabsList>
                  <BeuiTabsTrigger value="BOTH" className="text-xs">
                    Both Platforms
                  </BeuiTabsTrigger>
                  <BeuiTabsTrigger value="ANDROID" className="text-xs">
                    Android Only
                  </BeuiTabsTrigger>
                  <BeuiTabsTrigger value="IOS" className="text-xs">
                    iOS Only
                  </BeuiTabsTrigger>
                </BeuiTabsList>
              </BeuiTabs>
            </div>

            <div
              className={`grid grid-cols-1 ${
                deepLinkPlatform === "BOTH" ? "sm:grid-cols-2 sm:divide-x" : ""
              } divide-y sm:divide-y-0 divide-border pt-2`}
            >
              {(deepLinkPlatform === "BOTH" ||
                deepLinkPlatform === "ANDROID") && (
                <div
                  className={`space-y-3 ${
                    deepLinkPlatform === "BOTH" ? "pb-4 sm:pb-0 sm:pr-5" : ""
                  }`}
                >
                  <span className="text-xs font-semibold text-foreground block">
                    Android
                  </span>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Package ID (Optional)
                    </label>
                    <input
                      value={form.deepLinkPackageName}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          deepLinkPackageName: e.target.value,
                        }))
                      }
                      placeholder="kh.gov.irc.taxapp"
                      className={MONO_INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Google Play URL
                    </label>
                    <input
                      value={form.playStoreUrl}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, playStoreUrl: e.target.value }))
                      }
                      placeholder="https://play.google.com/store/apps/details?id=..."
                      className={MONO_INPUT_CLS}
                    />
                  </div>
                </div>
              )}

              {(deepLinkPlatform === "BOTH" || deepLinkPlatform === "IOS") && (
                <div
                  className={`space-y-3 ${
                    deepLinkPlatform === "BOTH" ? "pt-4 sm:pt-0 sm:pl-5" : ""
                  }`}
                >
                  <span className="text-xs font-semibold text-foreground block">
                    iOS
                  </span>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Bundle ID (Optional)
                    </label>
                    <input
                      value={form.bundleId}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, bundleId: e.target.value }))
                      }
                      placeholder="kh.gov.irc.taxapp"
                      className={MONO_INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Apple App Store URL
                    </label>
                    <input
                      value={form.appStoreUrl}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, appStoreUrl: e.target.value }))
                      }
                      placeholder="https://apps.apple.com/app/id..."
                      className={MONO_INPUT_CLS}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="p-5">
            <label className="flex items-center gap-1.5 text-xs font-medium text-foreground mb-1.5">
              <Globe className="w-3.5 h-3.5 text-muted-foreground" />
              Web Browser Fallback URL (Optional)
            </label>
            <input
              value={form.webFallbackUrl}
              onChange={(e) =>
                setForm((p) => ({ ...p, webFallbackUrl: e.target.value }))
              }
              placeholder="https://tax.gov.kh/mobile-portal"
              className={MONO_INPUT_CLS}
            />
          </div>
        </div>
      )}
    </div>
  );
}
