"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  AlertTriangle,
  Globe,
  Package,
  Smartphone,
  Link2,
  ShieldCheck,
  Plus,
} from "lucide-react";
import { usePrototype } from "@/components/PrototypeProvider";
import { CANONICAL_CAPABILITIES } from "@/lib/mock-data";
import { IntegrationMethod, MiniAppRecord, StepState } from "@/lib/types";
import { WizardForm } from "@/components/register/wizard-types";
import { MethodSetupStep } from "@/components/register/MethodSetupStep";
import { ProfileLegalStep } from "@/components/register/ProfileLegalStep";

const METHODS: {
  id: IntegrationMethod;
  title: string;
  subtitle: string;
  badge?: string;
  highlights: string[];
  icon: React.ReactNode;
}[] = [
    {
      id: "WEBVIEW",
      title: "WebView (HTTPS)",
      subtitle: "Hosted web app with domain ownership verification & JS bridge.",
      highlights: ["DNS / Meta / Well-Known verify", "CSP allowed origins"],
      icon: <Globe className="w-5 h-5" />,
    },
    {
      id: "FLUTTER_PACKAGE",
      title: "Flutter Package",
      subtitle: "Dart module via Artifact (.zip/.tar.gz) or Git repository.",
      badge: "Recommended",
      highlights: ["Auto-inspect pubspec.yaml", "SSH Deploy Key / PAT"],
      icon: <Package className="w-5 h-5" />,
    },
    {
      id: "NATIVE_SDK",
      title: "Native SDK",
      subtitle: "Compiled Android .aar and iOS .xcframework binaries.",
      highlights: ["Maven & Swift coordinates", "Locked entry classes"],
      icon: <Smartphone className="w-5 h-5" />,
    },
    {
      id: "DEEP_LINK",
      title: "Deep Link",
      subtitle: "External app handoff via custom URI scheme.",
      badge: "4-Step Fast Flow",
      highlights: ["Skips Capabilities step", "Play/App Store fallbacks"],
      icon: <Link2 className="w-5 h-5" />,
    },
  ];

function RegistrationWizardInner() {
  const router = useRouter();
  const params = useSearchParams();
  const draftId = params.get("draftId");
  const { miniApps, addOrUpdateMiniApp, notify } = usePrototype();

  const existingDraft = useMemo(
    () => miniApps.find((m) => m.id === draftId),
    [miniApps, draftId]
  );

  const [form, setForm] = useState<WizardForm>(() => ({
    method: existingDraft?.method ?? "FLUTTER_PACKAGE",
    productionUrl: existingDraft?.config.productionUrl ?? "",
    stagingUrl: existingDraft?.config.stagingUrl ?? "",
    allowedDomains: existingDraft?.config.allowedDomains ?? [],
    bridgeApiVersion: existingDraft?.config.bridgeApiVersion ?? "2.0",
    verificationToken:
      existingDraft?.config.verificationToken ?? "tok_live_9c41e8b2a01f7a3d",
    isDomainVerified: existingDraft?.config.isDomainVerified ?? false,
    domainVerifiedAt: existingDraft?.config.domainVerifiedAt ?? "",
    sourceType: existingDraft?.config.sourceType ?? "ARTIFACT",
    packageName: existingDraft?.config.packageName ?? "",
    versionConstraint: existingDraft?.config.versionConstraint ?? "^1.0.0",
    packageStoragePath: existingDraft?.config.packageStoragePath ?? "",
    packageUrl: existingDraft?.config.packageUrl ?? "",
    archiveChecksum: existingDraft?.config.archiveChecksum ?? "",
    dartSdkCompatible: false,
    entryPointVerified: false,
    flutterCompatible: null,
    flutterChecks: [],
    flutterRawLog: "",
    gitUrl: existingDraft?.config.gitUrl ?? "",
    gitBranch: existingDraft?.config.gitBranch ?? "main",
    gitPath: existingDraft?.config.gitPath ?? "",
    isPrivateRepo: existingDraft?.config.isPrivateRepo ?? false,
    authMethod: existingDraft?.config.authMethod ?? "none",
    deployKeyTitle: existingDraft?.config.deployKeyTitle ?? "",
    deployKey: existingDraft?.config.deployKey ?? "",
    gitAccessToken: existingDraft?.config.gitAccessToken ?? "",
    androidArtifactFilename: existingDraft?.config.androidArtifactFilename ?? "",
    androidPackageName: existingDraft?.config.androidPackageName ?? "",
    androidObjectName: existingDraft?.config.androidObjectName ?? "",
    androidMinSdkVersion: existingDraft?.config.androidMinSdkVersion ?? "24",
    androidMavenGroupId: existingDraft?.config.androidMavenGroupId ?? "",
    androidMavenArtifactId: existingDraft?.config.androidMavenArtifactId ?? "",
    androidMavenVersion: existingDraft?.config.androidMavenVersion ?? "",
    androidStoragePath: existingDraft?.config.androidStoragePath ?? "",
    androidChecksum: existingDraft?.config.androidChecksum ?? "",
    androidDetectedPermissions:
      existingDraft?.config.androidDetectedPermissions ?? [],
    iosArtifactFilename: existingDraft?.config.iosArtifactFilename ?? "",
    iosModuleName: existingDraft?.config.iosModuleName ?? "",
    iosTypeName: existingDraft?.config.iosTypeName ?? "",
    iosVersion: existingDraft?.config.iosVersion ?? "",
    iosStoragePath: existingDraft?.config.iosStoragePath ?? "",
    iosChecksum: existingDraft?.config.iosChecksum ?? "",
    iosDetectedPermissions: existingDraft?.config.iosDetectedPermissions ?? [],
    urlScheme: existingDraft?.config.urlScheme ?? "",
    deepLinkPackageName: existingDraft?.config.packageName ?? "",
    bundleId: existingDraft?.config.bundleId ?? "",
    playStoreUrl: existingDraft?.config.playStoreUrl ?? "",
    appStoreUrl: existingDraft?.config.appStoreUrl ?? "",
    webFallbackUrl: existingDraft?.config.webFallbackUrl ?? "",
    capabilities: existingDraft?.capabilities ?? [],
    name: existingDraft?.name ?? "",
    appId: existingDraft?.appId ?? "",
    slug: existingDraft?.slug ?? "",
    currentReleaseVersion: existingDraft?.currentVersion ?? "1.0.0",
    tagline: existingDraft?.tagline ?? "",
    shortDescription: existingDraft?.description ?? "",
    fullDescription: existingDraft?.fullDescription ?? "",
    iconBg: existingDraft?.iconBg ?? "bg-brand-500",
    homeWidgetEnabled: existingDraft?.homeWidget?.enabled ?? false,
    homeWidgetClass: existingDraft?.homeWidget?.widgetClass ?? "",
    homeWidgetViewId: existingDraft?.homeWidget?.viewId ?? "",
    homeWidgetUrl: existingDraft?.homeWidget?.url ?? "",
    organization: existingDraft?.organization ?? "FTC",
    targetAudience: existingDraft?.targetAudience ?? "PUBLIC",
    ownerName: existingDraft?.ownerName ?? "Sokha Vann",
    ownerEmail: existingDraft?.ownerEmail ?? "sokha.vann@fsa.gov.kh",
    supportEmail: existingDraft?.supportEmail ?? "",
    supportUrl: existingDraft?.supportUrl ?? "",
    teamName: existingDraft?.teamName ?? "Core FinTech",
    teamTelegramChatId: existingDraft?.teamTelegramChatId ?? "-10019482731",
    alertTelegramChatId: existingDraft?.alertTelegramChatId ?? "",
    termsUrl: existingDraft?.termsUrl ?? "",
    termsDescription: existingDraft?.termsDescription ?? "",
    privacyPolicyUrl: existingDraft?.privacyPolicyUrl ?? "",
    privacyPolicyDescription: existingDraft?.privacyPolicyDescription ?? "",
  }));

  const [activeKey, setActiveKey] = useState<string>("method");
  const [inspecting, setInspecting] = useState(false);
  const [customCapName, setCustomCapName] = useState("");
  const [customCapPurpose, setCustomCapPurpose] = useState("");

  const steps = useMemo(() => {
    const base = [
      { key: "method", label: "Integration Method" },
      { key: "setup", label: "Integration Setup" },
      ...(form.method !== "DEEP_LINK"
        ? [{ key: "capabilities", label: "Capabilities & Security" }]
        : []),
      { key: "profile", label: "App Profile & Legal" },
      { key: "review", label: "Review & Submit" },
    ];
    return base.map((s, idx) => ({ ...s, num: idx + 1 }));
  }, [form.method]);

  const activeIdx = Math.max(
    0,
    steps.findIndex((s) => s.key === activeKey)
  );

  const stepStates = useMemo<Record<string, StepState>>(() => {
    const setupValid = (() => {
      if (form.method === "WEBVIEW") {
        return (
          form.productionUrl.startsWith("https://") &&
          form.allowedDomains.length > 0 &&
          form.isDomainVerified
        );
      }
      if (form.method === "FLUTTER_PACKAGE") {
        if (form.flutterCompatible === false) return false;
        return form.sourceType === "ARTIFACT"
          ? Boolean(form.packageName.trim() && form.flutterCompatible === true)
          : Boolean(form.gitUrl.trim() && form.gitBranch.trim());
      }
      if (form.method === "NATIVE_SDK") {
        return Boolean(form.androidPackageName.trim() || form.iosModuleName.trim());
      }
      const schemeBad = /^(https?|file|javascript):/i.test(form.urlScheme);
      return Boolean(form.urlScheme.includes("://") && !schemeBad);
    })();

    const setupTouched = Boolean(
      form.productionUrl ||
      form.packageName ||
      form.gitUrl ||
      form.androidPackageName ||
      form.iosModuleName ||
      form.urlScheme
    );

    const hasTerms = Boolean(
      form.termsUrl.trim() || form.termsDescription.trim()
    );
    const hasPrivacy = Boolean(
      form.privacyPolicyUrl.trim() || form.privacyPolicyDescription.trim()
    );
    const profileValid = Boolean(
      form.name.trim() && form.appId.trim() && hasTerms && hasPrivacy
    );
    const profileTouched = Boolean(
      form.name || form.appId || hasTerms || hasPrivacy
    );
    const capsNeedPurpose = form.capabilities.some((c) => !c.purpose.trim());

    return {
      method: "COMPLETED",
      setup: setupValid
        ? "COMPLETED"
        : setupTouched
          ? "NEEDS_ATTENTION"
          : "NOT_STARTED",
      capabilities: capsNeedPurpose
        ? "NEEDS_ATTENTION"
        : form.capabilities.length > 0
          ? "COMPLETED"
          : "IN_PROGRESS",
      profile: profileValid
        ? "COMPLETED"
        : profileTouched
          ? "IN_PROGRESS"
          : "NOT_STARTED",
      review:
        setupValid && profileValid && !capsNeedPurpose
          ? "IN_PROGRESS"
          : "NOT_STARTED",
    };
  }, [form]);

  const existingAppIds = useMemo(
    () =>
      miniApps
        .filter((m) => m.id !== existingDraft?.id)
        .map((m) => m.appId),
    [miniApps, existingDraft]
  );

  const canSubmit =
    stepStates.setup === "COMPLETED" &&
    stepStates.profile === "COMPLETED" &&
    stepStates.capabilities !== "NEEDS_ATTENTION";

  const handleInspectFlutter = (simulateConflict = false) => {
    setInspecting(true);
    setTimeout(() => {
      if (simulateConflict) {
        setForm((p) => ({
          ...p,
          packageName: p.packageName || "public_service_comp",
          versionConstraint: "^1.1.2",
          dartSdkCompatible: false,
          entryPointVerified: true,
          flutterCompatible: false,
          flutterChecks: [
            {
              code: "PUBSPEC_VALID",
              passed: true,
              title: "pubspec.yaml & package name",
              message: "Valid snake_case package name and version.",
              file: "pubspec.yaml",
            },
            {
              code: "DART_SDK_MISMATCH",
              passed: false,
              title: "Dart SDK constraint",
              message: "Package specifies sdk: '>=2.19.0 <3.0.0', host requires >=3.0.0 <4.0.0.",
              suggestion: "Set environment: sdk: '>=3.0.0 <4.0.0' in pubspec.yaml.",
              file: "pubspec.yaml",
            },
            {
              code: "ENTRYPOINT_VERIFIED",
              passed: true,
              title: "MiniAppEntry exported",
              message: "Found MiniAppEntry in lib/public_service_comp.dart.",
            },
            {
              code: "DEPENDENCY_CONFLICT",
              passed: false,
              title: "Incompatible dependency: share_plus",
              message: "Package requires share_plus ^10.0.0, but SuperApp host pins ^13.3.1.",
              suggestion: "Update share_plus to ^13.3.1 in pubspec.yaml and re-upload.",
              file: "pubspec.yaml",
            },
            {
              code: "NO_LOCAL_PATH",
              passed: true,
              title: "No local path: dependencies",
              message: "All dependencies resolve from hosted/Nexus registries.",
            },
          ],
          flutterRawLog:
            "Resolving dependencies...\nBecause public_service_comp depends on share_plus ^10.0.0 and mobile_super_app depends on share_plus ^13.3.1, version solving failed.\nEXIT CODE 65",
        }));
        setInspecting(false);
        notify("Compatibility check failed: 2 blocking issues found", "warning");
        return;
      }

      setForm((p) => ({
        ...p,
        packageName: p.packageName || "micro_lending_miniapp",
        appId: p.appId || "micro_lending_miniapp",
        name: p.name || "Micro-Lending Portal",
        versionConstraint: "^1.0.0",
        packageStoragePath: "minio://miniapps/artifacts/micro_lending-1.0.0.tar.gz",
        packageUrl: "https://cdn.fsa.gov.kh/artifacts/micro_lending-1.0.0.tar.gz",
        archiveChecksum: "sha256:88f1c3a90e2b4d119c7a",
        dartSdkCompatible: true,
        entryPointVerified: true,
        flutterCompatible: true,
        flutterChecks: [
          {
            code: "PUBSPEC_VALID",
            passed: true,
            title: "pubspec.yaml & package name",
            message: "Valid snake_case package name and version.",
          },
          {
            code: "DART_SDK_OK",
            passed: true,
            title: "Dart SDK >=3.0.0 <4.0.0",
            message: "Compatible with host Dart 3.12.0.",
          },
          {
            code: "ENTRYPOINT_VERIFIED",
            passed: true,
            title: "MiniAppEntry exported",
            message: "lib/micro_lending_miniapp.dart exposes MiniAppEntry.",
          },
          {
            code: "DEPS_COMPATIBLE",
            passed: true,
            title: "Host dependency precheck",
            message: "Zero conflicts against SuperApp container pubspec.yaml.",
          },
          {
            code: "NO_LOCAL_PATH",
            passed: true,
            title: "No local path: dependencies",
            message: "Archive is self-contained and ready for Nexus.",
          },
        ],
        flutterRawLog: "Resolving dependencies...\nGot dependencies!\nPrecheck passed with 0 conflicts.",
        capabilities:
          p.capabilities.length > 0
            ? p.capabilities
            : [
              {
                type: "scan_qr_code",
                label: "QR / Barcode Scanner",
                purpose: "Scan borrower National ID QR code",
                required: true,
                source: "detected",
              },
              {
                type: "biometric_auth",
                label: "Biometric Auth",
                purpose: "Confirm loan disbursement signature",
                required: true,
                source: "detected",
              },
            ],
      }));
      setInspecting(false);
      notify("All 5 Flutter compatibility checks passed");
    }, 550);
  };

  const handleInspectNative = (platform: "android" | "ios") => {
    setInspecting(true);
    setTimeout(() => {
      if (platform === "android") {
        setForm((p) => ({
          ...p,
          androidArtifactFilename: "ekyc-sdk-1.4.0.aar",
          androidPackageName: p.androidPackageName || "kh.gov.fsa.ekyc",
          androidObjectName: "EkycMiniAppEntry",
          androidMinSdkVersion: "24",
          androidMavenGroupId: "kh.gov.fsa",
          androidMavenArtifactId: "ekyc-sdk",
          androidMavenVersion: "1.4.0",
          androidStoragePath: "minio://sdk-artifacts/android/ekyc-sdk-1.4.0.aar",
          androidChecksum: "sha256:aa42f019d8",
          appId: p.appId || "fsa_ekyc_native",
        }));
        notify("Android .aar inspected · Entry class locked");
      } else {
        setForm((p) => ({
          ...p,
          iosArtifactFilename: "FsaEkycSDK.xcframework.zip",
          iosModuleName: p.iosModuleName || "FsaEkycSDK",
          iosTypeName: "EkycSDKEntry",
          iosVersion: "1.4.0",
          iosStoragePath: "minio://sdk-artifacts/ios/FsaEkycSDK.xcframework.zip",
          iosChecksum: "sha256:bb91c041e2",
        }));
        notify("iOS .xcframework inspected · Entry type locked");
      }
      setInspecting(false);
    }, 550);
  };

  const handleVerifyDomain = () => {
    if (!form.productionUrl.startsWith("https://")) {
      notify("Enter a valid https:// production URL first", "warning");
      return;
    }
    setInspecting(true);
    setTimeout(() => {
      setForm((p) => ({
        ...p,
        isDomainVerified: true,
        domainVerifiedAt: new Date().toISOString(),
        allowedDomains:
          p.allowedDomains.length > 0
            ? p.allowedDomains
            : [new URL(p.productionUrl).hostname],
      }));
      setInspecting(false);
      notify("Domain ownership verified");
    }, 550);
  };

  const toggleCapability = (cap: (typeof CANONICAL_CAPABILITIES)[number]) => {
    setForm((prev) => {
      const exists = prev.capabilities.some((c) => c.type === cap.type);
      if (exists) {
        return {
          ...prev,
          capabilities: prev.capabilities.filter((c) => c.type !== cap.type),
        };
      }
      return {
        ...prev,
        capabilities: [
          ...prev.capabilities,
          {
            type: cap.type,
            label: cap.label,
            purpose: "",
            required: false,
            source: "requested",
          },
        ],
      };
    });
  };

  const addProposedCapability = () => {
    if (!customCapName.trim()) return;
    const slug = customCapName.trim().toLowerCase().replace(/\s+/g, "_");
    setForm((p) => ({
      ...p,
      capabilities: [
        ...p.capabilities,
        {
          type: slug,
          label: `${customCapName.trim()} (Proposal)`,
          purpose: customCapPurpose.trim() || "Custom host capability proposal",
          required: false,
          source: "proposed",
        },
      ],
    }));
    setCustomCapName("");
    setCustomCapPurpose("");
    notify("Capability proposal added (POST /api/capability-proposals)");
  };

  const persistRecord = (mode: "DRAFT" | "SUBMIT") => {
    if (mode === "SUBMIT" && !canSubmit) {
      notify("Complete required fields before submitting", "warning");
      return;
    }
    const id = existingDraft?.id ?? (form.appId || `app-${Date.now()}`);
    const record: MiniAppRecord = {
      id,
      appId: form.appId || "untitled_miniapp",
      slug: form.slug || undefined,
      name: form.name || "Untitled Draft",
      tagline: form.tagline || "New MiniApp integration",
      description:
        form.fullDescription || form.tagline || "Registered via Method-First Wizard",
      organization: form.organization,
      ownerName: form.ownerName,
      ownerEmail: form.ownerEmail,
      supportEmail: form.supportEmail || form.ownerEmail,
      supportUrl: form.supportUrl || undefined,
      teamName: form.teamName || undefined,
      teamTelegramChatId: form.teamTelegramChatId,
      alertTelegramChatId: form.alertTelegramChatId || undefined,
      method: form.method,
      currentVersion: form.currentReleaseVersion || "1.0.0",
      targetAudience: form.targetAudience,
      lifecycle: mode === "DRAFT" ? "DRAFT" : "SUBMITTED",
      availability: "NOT_RELEASED",
      securityScan: mode === "DRAFT" ? "NOT_STARTED" : "RUNNING",
      latestBuild: "NOT_STARTED",
      updatedAt: "Just now",
      iconBg: form.iconBg,
      iconLetter: (form.name || "MA").slice(0, 2).toUpperCase(),
      homeWidget: form.homeWidgetEnabled
        ? {
          enabled: true,
          widgetClass: form.homeWidgetClass,
          viewId: form.homeWidgetViewId,
          url: form.homeWidgetUrl,
        }
        : undefined,
      termsUrl: form.termsUrl,
      termsDescription: form.termsDescription || undefined,
      privacyPolicyUrl: form.privacyPolicyUrl,
      privacyPolicyDescription: form.privacyPolicyDescription || undefined,
      config: {
        productionUrl: form.productionUrl || undefined,
        stagingUrl: form.stagingUrl || undefined,
        allowedDomains: form.allowedDomains.length ? form.allowedDomains : undefined,
        bridgeApiVersion: form.bridgeApiVersion || undefined,
        verificationToken: form.verificationToken || undefined,
        isDomainVerified: form.isDomainVerified,
        domainVerifiedAt: form.domainVerifiedAt || undefined,
        sourceType: form.sourceType,
        packageName: form.packageName || form.deepLinkPackageName || undefined,
        versionConstraint: form.versionConstraint || undefined,
        packageStoragePath: form.packageStoragePath || undefined,
        archiveChecksum: form.archiveChecksum || undefined,
        gitUrl: form.gitUrl || undefined,
        gitBranch: form.gitBranch || undefined,
        gitPath: form.gitPath || undefined,
        isPrivateRepo: form.isPrivateRepo,
        authMethod: form.authMethod,
        androidArtifactFilename: form.androidArtifactFilename || undefined,
        androidPackageName: form.androidPackageName || undefined,
        androidObjectName: form.androidObjectName || undefined,
        iosModuleName: form.iosModuleName || undefined,
        iosTypeName: form.iosTypeName || undefined,
        urlScheme: form.urlScheme || undefined,
        bundleId: form.bundleId || undefined,
        playStoreUrl: form.playStoreUrl || undefined,
        appStoreUrl: form.appStoreUrl || undefined,
        webFallbackUrl: form.webFallbackUrl || undefined,
      },
      capabilities: form.capabilities,
      versions: [],
      activity: [
        {
          id: `act-${Date.now()}`,
          actor: form.ownerName,
          action: mode === "DRAFT" ? "Saved Draft" : "Submitted for Review",
          detail:
            mode === "DRAFT"
              ? "Permissive draft saved"
              : "CI Gate 1 security scan triggered",
          time: "Just now",
        },
      ],
    };

    addOrUpdateMiniApp(record);
    if (mode === "DRAFT") {
      notify("Draft saved (Level 1 permissive)");
      router.push("/");
    } else {
      notify("Submitted for Review · CI Gate 1 started");
      router.push(`/miniapps/${id}`);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFAF5] dark:bg-[#131B0A]">
      {/* Single unified wizard header — clean, uncrowded */}
      <header className="sticky top-0 z-30 bg-background/95 backdrop-blur-md hairline-b">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            MiniApps
          </Link>

          {/* Compact interactive step rail */}
          <nav
            aria-label="Registration steps"
            className="hidden md:flex items-center gap-1.5"
          >
            {steps.map((s) => {
              const isActive = s.key === activeKey;
              const state = stepStates[s.key];
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setActiveKey(s.key)}
                  className={`relative flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${isActive
                    ? "text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                    }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="wizard-step-pill"
                      transition={{ type: "spring", stiffness: 450, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-primary -z-10"
                    />
                  )}
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-mono ${state === "COMPLETED" && !isActive
                      ? "bg-brand-500/20 text-brand-700 dark:text-brand-100"
                      : state === "NEEDS_ATTENTION" && !isActive
                        ? "bg-accent-500/20 text-accent-600 dark:text-accent-400"
                        : isActive
                          ? "bg-white/20 text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      }`}
                  >
                    {state === "COMPLETED" ? (
                      <Check className="w-2.5 h-2.5" />
                    ) : (
                      s.num
                    )}
                  </span>
                  {isActive && <span>{s.label}</span>}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => persistRecord("DRAFT")}
            className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
          >
            Save Draft
          </button>
        </div>
        {/* Lens Bloom hairline progress connector */}
        <div className="h-[2px] w-full bg-border">
          <motion.div
            className="h-full bg-primary"
            initial={false}
            animate={{ width: `${((activeIdx + 1) / steps.length) * 100}%` }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
          />
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-10 pb-28">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeKey}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* STEP 1: INTEGRATION METHOD — Split Architectural Selector */}
            {activeKey === "method" && (() => {
              const current =
                METHODS.find((m) => m.id === form.method) ?? METHODS[1];
              return (
                <div>
                  <div className="pb-6 hairline-b">
                    <p className="text-xs font-mono uppercase tracking-wider text-primary">
                      Step 1 of {steps.length} · Method-First Flow
                    </p>
                    <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
                      Choose how your MiniApp integrates
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Select a runtime architecture. The setup, security gates,
                      and step count adapt automatically.
                    </p>
                  </div>

                  <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
                    {/* Left: Single hairline-divided segmented list */}
                    <div className="md:col-span-7 rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
                      {METHODS.map((m) => {
                        const selected = form.method === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setForm((p) => ({ ...p, method: m.id }))
                            }
                            className={`relative w-full text-left px-4 py-4 flex items-start gap-3.5 transition-colors ${selected
                              ? "bg-secondary/80"
                              : "hover:bg-secondary/40"
                              }`}
                          >
                            {selected && (
                              <motion.span
                                layoutId="method-left-bar"
                                transition={{
                                  type: "spring",
                                  stiffness: 420,
                                  damping: 34,
                                }}
                                className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-primary"
                              />
                            )}
                            <span
                              className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 transition-colors ${selected
                                ? "bg-primary text-primary-foreground"
                                : "bg-secondary text-muted-foreground"
                                }`}
                            >
                              {m.icon}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-sm text-foreground">
                                  {m.title}
                                </span>
                                {m.badge && (
                                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                    {m.badge}
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                                {m.subtitle}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Right: Deep Olive (#24330F) + Warm Ivory (#FDFAF5) Live Flow Preview */}
                    <div className="md:col-span-5 h-full rounded-2xl bg-[#24330F] text-[#FDFAF5] p-5 flex flex-col justify-between">
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={current.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{
                            duration: 0.18,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          className="space-y-4"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-[#FDFAF5]/65">
                              Selected Blueprint
                            </span>
                            <span className="rounded-full bg-[#FDFAF5]/12 px-2 py-0.5 text-[10px] font-mono text-[#FDFAF5]">
                              {current.id === "DEEP_LINK"
                                ? "4-Step Flow"
                                : "5-Step Flow"}
                            </span>
                          </div>

                          <div>
                            <h3 className="text-base font-semibold tracking-tight">
                              {current.title}
                            </h3>
                            <p className="mt-1 text-xs text-[#FDFAF5]/75 leading-relaxed">
                              {current.subtitle}
                            </p>
                          </div>

                          <div className="pt-3 border-t border-[#FDFAF5]/12 space-y-2">
                            <p className="text-[10px] font-mono uppercase tracking-wider text-[#FDFAF5]/60">
                              What You&apos;ll Configure
                            </p>
                            <ul className="space-y-1.5 text-xs text-[#FDFAF5]/90">
                              {current.highlights.map((h) => (
                                <li
                                  key={h}
                                  className="flex items-center gap-2"
                                >
                                  <Check className="w-3.5 h-3.5 text-[#D4E59C] shrink-0" />
                                  <span>{h}</span>
                                </li>
                              ))}
                              <li className="flex items-center gap-2">
                                <Check className="w-3.5 h-3.5 text-[#D4E59C] shrink-0" />
                                <span>
                                  {current.id === "DEEP_LINK"
                                    ? "Capabilities & CI Gate 1 skipped"
                                    : "Automated CI Gate 1 security scan"}
                                </span>
                              </li>
                            </ul>
                          </div>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* STEP 2: FULL METHOD SETUP */}
            {activeKey === "setup" && (
              <MethodSetupStep
                form={form}
                setForm={setForm}
                totalSteps={steps.length}
                onInspectFlutter={handleInspectFlutter}
                onInspectNative={handleInspectNative}
                onVerifyDomain={handleVerifyDomain}
                inspecting={inspecting}
              />
            )}

            {/* STEP 3: CAPABILITIES & SECURITY */}
            {activeKey === "capabilities" && (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                <div className="pb-6">
                  <p className="text-xs font-mono uppercase tracking-wider text-brand-600 dark:text-brand-400">
                    Step 3 of {steps.length} · Host Permissions & CI Gate 1
                  </p>
                  <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Capabilities & Platform Security
                  </h1>
                </div>

                <div className="py-6 space-y-4">
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Canonical Host Capabilities (capabilities.json)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {CANONICAL_CAPABILITIES.map((cap) => {
                      const active = form.capabilities.some(
                        (c) => c.type === cap.type
                      );
                      return (
                        <button
                          key={cap.type}
                          type="button"
                          onClick={() => toggleCapability(cap)}
                          className={`rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${active
                            ? "border-brand-500 bg-brand-500 text-white"
                            : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300"
                            }`}
                        >
                          {active ? "✓ " : "+ "}
                          {cap.label}
                        </button>
                      );
                    })}
                  </div>

                  {form.capabilities.length > 0 && (
                    <div className="divide-y divide-slate-200/80 dark:divide-slate-800 border-t border-slate-200/80 dark:border-slate-800">
                      {form.capabilities.map((cap) => (
                        <div
                          key={cap.type}
                          className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                        >
                          <div className="sm:col-span-4">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {cap.label}
                            </span>
                            <span className="ml-2 text-[10px] font-mono text-slate-400">
                              {cap.source}
                            </span>
                          </div>
                          <input
                            value={cap.purpose}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                capabilities: prev.capabilities.map((c) =>
                                  c.type === cap.type
                                    ? { ...c, purpose: e.target.value }
                                    : c
                                ),
                              }))
                            }
                            placeholder="Purpose justification *"
                            className="sm:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs focus:border-brand-500 focus:outline-none"
                          />
                          <label className="sm:col-span-2 flex items-center justify-end gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={cap.required}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  capabilities: prev.capabilities.map((c) =>
                                    c.type === cap.type
                                      ? { ...c, required: e.target.checked }
                                      : c
                                  ),
                                }))
                              }
                              className="accent-brand-500"
                            />
                            Required
                          </label>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Propose Unlisted Capability */}
                  <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row gap-2">
                    <input
                      value={customCapName}
                      onChange={(e) => setCustomCapName(e.target.value)}
                      placeholder="Propose unlisted capability (e.g. bluetooth_printer)"
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono"
                    />
                    <input
                      value={customCapPurpose}
                      onChange={(e) => setCustomCapPurpose(e.target.value)}
                      placeholder="Justification..."
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={addProposedCapability}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Propose
                    </button>
                  </div>
                </div>

                <div className="py-6">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500 uppercase tracking-wider mb-3">
                    <ShieldCheck className="w-4 h-4 text-brand-500" />
                    Platform-Enforced CI Gate 1 Scanners
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-300">
                    {[
                      "Gitleaks Secrets",
                      "Semgrep SAST",
                      "Dart Analyze",
                      "Trivy SCA",
                      "DAST / Origin Check",
                      "Capability Gate",
                    ].map((gate) => (
                      <div
                        key={gate}
                        className="rounded-lg border border-slate-200/80 dark:border-slate-800 px-3 py-2 bg-white/60 dark:bg-slate-900/40"
                      >
                        {gate}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: PROFILE & LEGAL */}
            {activeKey === "profile" && (
              <ProfileLegalStep
                form={form}
                setForm={setForm}
                stepNum={steps.find((s) => s.key === "profile")?.num ?? 4}
                totalSteps={steps.length}
                existingAppIds={existingAppIds}
              />
            )}

            {/* STEP 5: REVIEW & SUBMIT */}
            {activeKey === "review" && (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                <div className="pb-6">
                  <p className="text-xs font-mono uppercase tracking-wider text-brand-600 dark:text-brand-400">
                    Final Step · Level 2 Strict Validation
                  </p>
                  <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Review & Submit for CI Gate 1
                  </h1>
                </div>

                {steps
                  .filter((s) => s.key !== "review")
                  .map((s) => {
                    const st = stepStates[s.key];
                    const ok = st === "COMPLETED";
                    return (
                      <div
                        key={s.key}
                        className="py-4 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          {ok ? (
                            <Check className="w-4 h-4 text-brand-500" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-accent-500" />
                          )}
                          <div>
                            <p className="text-sm font-medium text-slate-900 dark:text-white">
                              {s.num}. {s.label}
                            </p>
                            <p className="text-xs text-slate-500">
                              {ok
                                ? "All required fields verified"
                                : "Missing required fields or purpose"}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveKey(s.key)}
                          className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline"
                        >
                          {ok ? "Edit" : `Fix in Step ${s.num}`}
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Floating Action Dock */}
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30">
          <div className="flex items-center gap-2 rounded-full border border-border bg-card/95 backdrop-blur-md px-2.5 py-1.5 shadow-xl">
            <button
              type="button"
              disabled={activeIdx === 0}
              onClick={() => setActiveKey(steps[activeIdx - 1].key)}
              className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-35 hover:bg-secondary transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>

            <div className="h-4 w-px bg-border" />

            {activeKey !== "review" ? (
              <button
                type="button"
                onClick={() => setActiveKey(steps[activeIdx + 1].key)}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary hover:opacity-90 px-4 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity"
              >
                Continue
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => persistRecord("SUBMIT")}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary hover:opacity-90 px-4 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity"
              >
                Submit for Review
                <Check className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function RegisterMiniAppPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-xs text-slate-500">
          Loading registration wizard...
        </div>
      }
    >
      <RegistrationWizardInner />
    </Suspense>
  );
}
