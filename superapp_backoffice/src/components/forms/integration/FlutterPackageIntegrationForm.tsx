"use client";

import React, { useState, useEffect, useRef } from "react";
import { SourceType } from "@/types/miniapp.types";
import { miniappsApi, integrationsApi, pubspecApi, unwrapItem } from "@/api";
import type { GitCommit } from "@/api/integrations.api";
import { useAuth } from "@/lib/auth";
import { inferPackageNameFromGitUrl } from "@/lib/miniapp-form.validator";
import { toast } from "@/components/ui/Toast";
import { GIT_ONLY_FLUTTER_KEYS } from "@/components/miniapp-register/utils/flutterConfig.utils";
import {
  FlutterModeSelector,
  FlutterIntegrationMode,
  FlutterArchiveUploader,
  FlutterGitConfigSection,
  FlutterNexusConfigSection,
  FlutterContainerIntegrationSection,
} from "./flutter";

export interface FlutterPackageIntegrationFormProps {
  formData: any;
  allErrors?: Record<string, string>;
  handleFlutterChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => void;
  onUpdateFlutterConfig?: (
    updates: Record<string, any>,
    extraData?: { archiveFile?: File; detectedPermissions?: any[] },
  ) => void;
  isEditable?: boolean;
}

export default function FlutterPackageIntegrationForm({
  formData,
  allErrors = {},
  handleFlutterChange,
  onUpdateFlutterConfig,
  isEditable = true,
}: FlutterPackageIntegrationFormProps) {
  const { can, hasRole } = useAuth();
  const isSuperAdminOrAdmin =
    hasRole("SUPER_ADMIN") ||
    hasRole("ORG_ADMIN") ||
    can("super_app:manage") ||
    can("miniapp:approve");

  const flutterConfig = formData.integrationConfigFlutter || {};

  // Integration Mode: "artifact" | "git"
  const currentMode: FlutterIntegrationMode =
    flutterConfig?.sourceType === SourceType.GIT ? "git" : "artifact";

  const handleSelectMode = (newMode: FlutterIntegrationMode) => {
    if (!isEditable) return;
    const updates: Record<string, any> = {
      sourceType: newMode === "git" ? SourceType.GIT : SourceType.ARTIFACT,
      isHosted: false,
    };
    // Candidates come from an uploaded archive; with a Git source they are stale
    // and the validator must not block the widget class against them.
    if (newMode === "git") {
      updates.widgetCandidates = undefined;
      updates.entryPointCandidates = undefined;
      updates.mainLibraryExists = undefined;
    } else {
      for (const key of GIT_ONLY_FLUTTER_KEYS) {
        updates[key] = undefined;
      }
      updates.mainLibraryExists = undefined;
    }

    if (onUpdateFlutterConfig) {
      onUpdateFlutterConfig(updates);
    } else {
      Object.entries(updates).forEach(([key, val]) => {
        handleFlutterChange({ target: { name: key, value: val } } as any);
      });
    }
  };

  // Repository Visibility & Deploy Key States
  const isPrivateRepo = Boolean(flutterConfig.isPrivateRepo);
  const authMethod = "deploy_key" as const;

  const [isPrechecking, setIsPrechecking] = useState(false);
  const [precheckResult, setPrecheckResult] = useState<any>(null);

  // State for Git Real-Time Validation
  const [detectedProvider, setDetectedProvider] = useState<
    "github" | "gitlab" | null
  >(null);
  const [isGitValidating, setIsGitValidating] = useState(false);
  const [gitValidationResult, setGitValidationResult] = useState<any>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedRefType, setSelectedRefType] = useState<
    "tag" | "branch" | "commit"
  >("branch");
  const [selectedRef, setSelectedRef] = useState<string>("");
  const [lockedCommitSha, setLockedCommitSha] = useState<string>(
    /^[0-9a-f]{40}$/i.test(String(flutterConfig.commitSha || "")) ? String(flutterConfig.commitSha) : "",
  );
  const [commits, setCommits] = useState<GitCommit[]>([]);
  const [isLoadingCommits, setIsLoadingCommits] = useState(false);
  const [branchHeadSha, setBranchHeadSha] = useState<string>("");

  // State for Nexus Real-Time Validation
  const [isNexusValidating, setIsNexusValidating] = useState(false);
  const [nexusValidationResult, setNexusValidationResult] = useState<any>(null);

  // State for Flutter Package Archive Upload (.zip / .tar.gz)
  const [isUploadingArchive, setIsUploadingArchive] = useState(false);
  const [archiveUploadSuccess, setArchiveUploadSuccess] = useState<any>(null);
  const [archiveUploadError, setArchiveUploadError] = useState<string | null>(
    null,
  );

  // Debounce timers
  const gitDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const nexusDebounceRef = useRef<NodeJS.Timeout | null>(null);

  // State for Container Pubspec Dependency & Live Resolution
  const [pubspecStatus, setPubspecStatus] = useState<any>(null);
  const [, setIsLoadingPubspecStatus] = useState(false);
  const [isTestingResolution, setIsTestingResolution] = useState(false);
  const [resolutionResult, setResolutionResult] = useState<any>(null);
  const [isSyncingPubspec, setIsSyncingPubspec] = useState(false);

  const loadPubspecStatus = async () => {
    try {
      setIsLoadingPubspecStatus(true);
      const res = await pubspecApi.getStatus();
      setPubspecStatus(res);
    } catch (_) {
    } finally {
      setIsLoadingPubspecStatus(false);
    }
  };

  useEffect(() => {
    loadPubspecStatus();
  }, []);

  const hasPackageSource = Boolean(
    archiveUploadSuccess ||
      flutterConfig.packageStoragePath ||
      flutterConfig.packageArtifactFilename ||
      flutterConfig.packageChecksum ||
      flutterConfig.gitUrl ||
      flutterConfig.repoUrl,
  );

  const lastAutoPrecheckKeyRef = useRef<string>("");

  const handleRunPrecheck = async (silent = false) => {
    if (!hasPackageSource) {
      if (!silent) {
        toast.warning(
          "Please upload a Flutter package (.zip) or enter a Git repository URL before checking compatibility.",
          "Package Required",
        );
      }
      return;
    }

    const rawPkg = (
      flutterConfig.packageName ||
      formData.name ||
      formData.appId ||
      ""
    )
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_");

    if (!rawPkg) {
      if (!silent) {
        toast.warning("Please enter a package name before running pre-check simulation.", "Input Required");
      }
      return;
    }

    setIsPrechecking(true);
    try {
      const res = await pubspecApi.precheckConflicts({
        packageName: rawPkg,
        gitUrl: flutterConfig.gitUrl || flutterConfig.repoUrl,
        ref:
          flutterConfig.gitBranch ||
          flutterConfig.gitTag ||
          flutterConfig.commitSha ||
          flutterConfig.ref ||
          "main",
        path: flutterConfig.gitPath || flutterConfig.packagePath,
        version:
          flutterConfig.versionConstraint || flutterConfig.packageVersion,
        isHosted:
          flutterConfig.isHosted ||
          Boolean(flutterConfig.packageStoragePath),
        hostedUrl: flutterConfig.nexusUrl || flutterConfig.hostedUrl,
        deployKey: flutterConfig.deployKey,
        gitAccessToken: flutterConfig.gitAccessToken,
      });
      const cleanResult = unwrapItem(res) || (res as any)?.data || res;
      setPrecheckResult(cleanResult);
    } catch (err: any) {
      setPrecheckResult({
        compatible: false,
        packageName: rawPkg,
        directConflicts: [err.message || "Failed to execute pre-check simulation."],
        transitiveBumps: [],
        newPackages: [],
        message: "Simulation failed to execute.",
        rawOutput: err.message,
      });
    } finally {
      setIsPrechecking(false);
    }
  };

  // Auto-run compatibility check when a Git repo validates or an existing saved archive loads without a result
  useEffect(() => {
    if (!hasPackageSource) {
      lastAutoPrecheckKeyRef.current = "";
      return;
    }
    const rawPkg = (flutterConfig.packageName || "").trim();
    if (!rawPkg) return;

    if (currentMode === "git") {
      if (!gitValidationResult?.isValid || gitValidationResult?.isDeployKeyNotice) return;
      const gitKey = `git:${flutterConfig.gitUrl || ""}:${flutterConfig.gitBranch || flutterConfig.gitTag || ""}:${flutterConfig.commitSha || ""}:${rawPkg}`;
      if (lastAutoPrecheckKeyRef.current === gitKey) return;
      lastAutoPrecheckKeyRef.current = gitKey;
      void handleRunPrecheck(true);
      return;
    }

    // In archive mode, fresh uploads already populate precheckResult from the upload inspection response.
    if (!archiveUploadSuccess && !precheckResult && (flutterConfig.packageStoragePath || flutterConfig.archiveChecksum)) {
      const archiveKey = `archive:${flutterConfig.archiveChecksum || flutterConfig.packageStoragePath}:${rawPkg}`;
      if (lastAutoPrecheckKeyRef.current === archiveKey) return;
      lastAutoPrecheckKeyRef.current = archiveKey;
      void handleRunPrecheck(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentMode,
    hasPackageSource,
    gitValidationResult?.isValid,
    gitValidationResult?.isDeployKeyNotice,
    flutterConfig.gitUrl,
    flutterConfig.gitBranch,
    flutterConfig.gitTag,
    flutterConfig.commitSha,
    flutterConfig.packageName,
    flutterConfig.packageStoragePath,
    flutterConfig.archiveChecksum,
    archiveUploadSuccess,
  ]);

  const handleRepoVisibilityChange = (isPrivate: boolean) => {
    if (!isEditable) return;
    const updates: Record<string, any> = {
      isPrivateRepo: isPrivate,
      authMethod: isPrivate ? flutterConfig.authMethod || "deploy_key" : "none",
    };
    if (!isPrivate) {
      // Forget the whole key: a public half left behind would no longer match anything
      updates.gitAccessToken = "";
      updates.deployKey = "";
      updates.deployPublicKey = "";
      updates.deployKeyFingerprint = "";
      updates.hasDeployKey = false;
    }
    if (onUpdateFlutterConfig) {
      onUpdateFlutterConfig(updates);
    } else {
      Object.entries(updates).forEach(([key, val]) => {
        handleFlutterChange({ target: { name: key, value: val } } as any);
      });
    }
  };

  const handleAuthMethodChange = (method: "deploy_key" | "token") => {
    if (!isEditable) return;
    if (onUpdateFlutterConfig) {
      onUpdateFlutterConfig({ authMethod: method });
    } else {
      handleFlutterChange({
        target: { name: "authMethod", value: method },
      } as any);
    }
  };

  const handleTestResolution = async () => {
    try {
      setIsTestingResolution(true);
      setResolutionResult(null);
      const res = await pubspecApi.validate(true);
      setResolutionResult(res);
    } catch (err: any) {
      setResolutionResult({
        success: false,
        message: err.message || "Dependency resolution validation failed.",
        conflicts: [err.message || "Network / execution error."],
      });
    } finally {
      setIsTestingResolution(false);
    }
  };

  const handleSyncPubspec = async () => {
    try {
      setIsSyncingPubspec(true);
      const res = await pubspecApi.syncApprovedMiniApps();
      await loadPubspecStatus();
      if (res?.validationResult) {
        setResolutionResult(res.validationResult);
      }
    } catch (err: any) {
      setResolutionResult({
        success: false,
        message: err.message || "Sync failed.",
        conflicts: [err.message],
      });
    } finally {
      setIsSyncingPubspec(false);
    }
  };

  // Archive inspection handler (inspects & sanitizes in memory before storing in MinIO on submit)
  const handleArchiveFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validExtensions = [".zip", ".tar.gz", ".tgz", ".tar"];
    const fileNameLower = file.name.toLowerCase();
    const hasValidExt = validExtensions.some((ext) =>
      fileNameLower.endsWith(ext),
    );
    if (!hasValidExt) {
      setArchiveUploadError(
        "Invalid package format. Only .zip and .tar.gz archive files are supported.",
      );
      setArchiveUploadSuccess(null);
      e.target.value = "";
      return;
    }

    if (file.size === 0) {
      setArchiveUploadError(
        "The selected package archive file is empty (0 bytes).",
      );
      setArchiveUploadSuccess(null);
      e.target.value = "";
      return;
    }

    setIsUploadingArchive(true);
    setArchiveUploadError(null);
    setArchiveUploadSuccess(null);
    setPrecheckResult(null);

    const uploadFormData = new FormData();
    uploadFormData.append("file", file);
    if (formData.id) uploadFormData.append("miniAppId", formData.id);

    try {
      const data: any = await miniappsApi.inspectArtifact(uploadFormData);
      if (data && (data.success || data.pubspec || data.sha256)) {
        setArchiveUploadSuccess({
          ...data,
          filename: data.filename || file.name,
        });

        const rawPkgName =
          data.pubspec?.name ||
          data.packageName ||
          file.name.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_]/g, "_");
        const cleanPkgName = String(rawPkgName || "").trim();

        const rawPkgVer = data.pubspec?.version || data.version || "1.0.0";
        const cleanPkgVer = String(rawPkgVer || "")
          .trim()
          .replace(/^[\^~>=<]+/, "");
        const versionConstraint = `^${cleanPkgVer}`;

        const detectedEntryCandidates: string[] = Array.isArray(data.entryPointCandidates)
          ? data.entryPointCandidates
          : [];
        const currentEntry = String(flutterConfig.entryPoint || "").trim();
        const autoEntryPoint =
          currentEntry && detectedEntryCandidates.includes(currentEntry)
            ? currentEntry
            : detectedEntryCandidates.includes("MiniAppEntry")
              ? "MiniAppEntry"
              : detectedEntryCandidates.length === 1
                ? detectedEntryCandidates[0]
                : currentEntry || undefined;

        const updates: Record<string, any> = {
          packageName: cleanPkgName,
          versionConstraint,
          archiveChecksum: data.sha256,
          archiveFilename: data.filename || file.name,
          archiveSize: data.size,
          archiveOriginalSize: data.originalSize,
          archiveStrippedFilesCount: data.strippedFilesCount,
          isSanitized: data.isSanitized,
          isArchiveSubmission: true,
          widgetCandidates: Array.isArray(data.widgetCandidates) ? data.widgetCandidates : [],
          entryPointCandidates: detectedEntryCandidates,
          mainLibraryExists: data.mainLibraryExists ?? true,
          ...(autoEntryPoint ? { entryPoint: autoEntryPoint } : {}),
          sdkWarning: data.sdkWarning || undefined,
        };

        if (onUpdateFlutterConfig) {
          onUpdateFlutterConfig(updates, {
            archiveFile: file,
            detectedPermissions: data.detectedPermissions,
          });
        } else {
          if (cleanPkgName) {
            handleFlutterChange({
              target: { name: "packageName", value: cleanPkgName },
            } as any);
          }
          if (versionConstraint) {
            handleFlutterChange({
              target: { name: "versionConstraint", value: versionConstraint },
            } as any);
          }
          if (data.sha256) {
            handleFlutterChange({
              target: { name: "archiveChecksum", value: data.sha256 },
            } as any);
          }
        }

        // Automatically surface compatibility check results right after upload
        const failedChecks = Array.isArray(data.checks)
          ? data.checks.filter((c: any) => !c.passed)
          : [];
        const isCompatible = data.compatible !== false && failedChecks.length === 0;
        const conflictDetails = Array.isArray(data.conflicts)
          ? data.conflicts.map((c: any) => ({
              packageName: c.packageName,
              miniAppConstraint: c.miniAppConstraint,
              hostConstraint: c.hostConstraint,
              reason: c.reason,
              responsible: "MiniApp Developer",
              howToFix:
                c.reason === "reserved_package_name"
                  ? `Rename package "${c.packageName}" in pubspec.yaml to a unique mini-app name.`
                  : c.reason === "local_path_dependency"
                    ? `Replace local path dependency "${c.packageName}" with a hosted version.`
                    : `Update "${c.packageName}" in pubspec.yaml from "${c.miniAppConstraint}" to "${c.hostConstraint}", run "flutter pub get", and re-upload.`,
            }))
          : [];
        setPrecheckResult({
          compatible: isCompatible,
          packageName: cleanPkgName,
          conflictDetails,
          directConflicts: failedChecks.map((c: any) =>
            c.suggestion ? `${c.message} ${c.suggestion}` : c.message,
          ),
          message:
            data.hostDryRun?.message ||
            data.sdkCompatibilityError ||
            (isCompatible
              ? `Package "${cleanPkgName}" passed compatibility checks with the SuperApp host.`
              : undefined),
        });
      } else {
        setArchiveUploadError(
          data?.message ||
            "Failed to inspect package archive. Ensure pubspec.yaml exists in the root directory.",
        );
      }
    } catch (err: any) {
      const msg = err?.message || "Error reading archive bundle.";
      setArchiveUploadError(msg);
      const errChecks = Array.isArray(err?.checks)
        ? err.checks
            .filter((c: any) => !c.passed)
            .map((c: any) =>
              c.suggestion ? `${c.message} ${c.suggestion}` : c.message,
            )
        : [];
      const conflictDetails = Array.isArray(err?.conflicts)
        ? err.conflicts.map((c: any) => ({
            packageName: c.packageName,
            miniAppConstraint: c.miniAppConstraint,
            hostConstraint: c.hostConstraint,
            reason: c.reason,
            responsible: "MiniApp Developer",
            howToFix:
              c.reason === "reserved_package_name"
                ? `Rename package "${c.packageName}" in pubspec.yaml to a unique mini-app name.`
                : c.reason === "local_path_dependency"
                  ? `Replace local path dependency "${c.packageName}" with a hosted version.`
                  : `Update "${c.packageName}" in pubspec.yaml from "${c.miniAppConstraint}" to "${c.hostConstraint}", run "flutter pub get", and re-upload.`,
          }))
        : [];
      setPrecheckResult({
        compatible: false,
        packageName: flutterConfig.packageName || "your_package",
        conflictDetails,
        directConflicts: errChecks.length > 0 ? errChecks : [msg],
        message: msg,
      });
    } finally {
      setIsUploadingArchive(false);
    }
  };

  // Auto-detect deep monorepo URLs and extract path/ref
  const handleGitUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    let cleanUrl = rawVal;
    let extractedPath = "";
    let extractedRef = "";

    const ghTreeMatch = rawVal.match(
      /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:tree|blob)\/([^/]+)(?:\/(.*))?$/,
    );
    if (ghTreeMatch) {
      const owner = ghTreeMatch[1];
      const repo = ghTreeMatch[2].replace(/\.git$/, "");
      extractedRef = ghTreeMatch[3];
      extractedPath = ghTreeMatch[4] || "";
      cleanUrl = `https://github.com/${owner}/${repo}`;
    }

    const glTreeMatch = rawVal.match(
      /^https?:\/\/([^/]+)\/(.+?)\/-\/(?:tree|blob)\/([^/]+)(?:\/(.*))?$/,
    );
    if (glTreeMatch) {
      const host = glTreeMatch[1];
      const project = glTreeMatch[2].replace(/\.git$/, "");
      extractedRef = glTreeMatch[3];
      extractedPath = glTreeMatch[4] || "";
      cleanUrl = `https://${host}/${project}`;
    }

    const activePath =
      extractedPath || flutterConfig.gitPath || flutterConfig.path || "";
    const derivedPkgName = inferPackageNameFromGitUrl(cleanUrl, activePath);

    if (rawVal.trim().startsWith("git@") && !isPrivateRepo) {
      handleRepoVisibilityChange(true);
      handleAuthMethodChange("deploy_key");
    }

    if (onUpdateFlutterConfig) {
      const updates: Record<string, any> = {
        gitUrl: cleanUrl,
        packageName: derivedPkgName,
      };
      if (extractedPath) updates.gitPath = extractedPath;
      if (extractedRef) {
        updates.gitBranch = extractedRef;
        setSelectedRef(extractedRef);
        setSelectedRefType("branch");
      }
      onUpdateFlutterConfig(updates);
    } else {
      if (extractedPath) {
        handleFlutterChange({
          target: { name: "gitPath", value: extractedPath },
        } as any);
      }
      if (extractedRef) {
        setSelectedRef(extractedRef);
        setSelectedRefType("branch");
        handleFlutterChange({
          target: { name: "gitBranch", value: extractedRef },
        } as any);
      }
      if (derivedPkgName) {
        handleFlutterChange({
          target: { name: "packageName", value: derivedPkgName },
        } as any);
      }
      handleFlutterChange({
        target: { name: "gitUrl", value: cleanUrl },
      } as any);
    }
  };

  const handleGitPathChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newPath = e.target.value;
    const derivedPkgName = inferPackageNameFromGitUrl(
      flutterConfig.gitUrl,
      newPath,
    );

    if (onUpdateFlutterConfig) {
      const updates: Record<string, any> = {
        gitPath: newPath,
      };
      if (derivedPkgName) {
        updates.packageName = derivedPkgName;
      }
      onUpdateFlutterConfig(updates);
    } else {
      handleFlutterChange(e);
      if (derivedPkgName) {
        handleFlutterChange({
          target: { name: "packageName", value: derivedPkgName },
        } as any);
      }
    }
  };

  const handleRefChange = (val: string, overrideType?: "tag" | "branch") => {
    setSelectedRef(val);
    const activeType = overrideType || selectedRefType;
    const isTag = activeType === "tag";
    const refChanged = val !== (isTag ? flutterConfig.gitTag : flutterConfig.gitBranch || "");
    if (refChanged) setLockedCommitSha("");

    const updates: Record<string, any> = {
      ref: val,
      ...(refChanged ? { commitSha: "" } : {}),
    };

    if (isTag) {
      updates.gitTag = val;
      updates.gitBranch = "";
    } else {
      updates.gitBranch = val;
      updates.gitTag = "";
    }

    if (onUpdateFlutterConfig) {
      onUpdateFlutterConfig(updates);
    } else {
      if (isTag) {
        handleFlutterChange({ target: { name: "gitTag", value: val } } as any);
        handleFlutterChange({ target: { name: "gitBranch", value: "" } } as any);
      } else {
        handleFlutterChange({ target: { name: "gitBranch", value: val } } as any);
        handleFlutterChange({ target: { name: "gitTag", value: "" } } as any);
      }
    }

    // Auto-detect latest commit SHA immediately when branch or tag changes
    const url = flutterConfig.gitUrl?.trim() || "";
    if (val && url) {
      integrationsApi
        .resolveGitSha({
          url,
          ref: val,
          deployKey: flutterConfig.deployKey || undefined,
        })
        .then((res: any) => {
          const sha = res?.sha || res?.data?.sha;
          if (sha) {
            setBranchHeadSha(sha);
            setLockedCommitSha(sha);
            handleCommitChange(sha);
          }
        })
        .catch(() => {});
    }
  };

  const handleAutoDetectSha = async () => {
    const url = flutterConfig.gitUrl?.trim() || "";
    const ref = selectedRef || (selectedRefType === "tag" ? flutterConfig.gitTag : flutterConfig.gitBranch) || "main";
    if (!url) return;

    setIsLoadingCommits(true);
    try {
      const res: any = await integrationsApi.resolveGitSha({
        url,
        ref,
        deployKey: flutterConfig.deployKey || undefined,
      });
      const sha = res?.sha || res?.data?.sha;
      if (sha) {
        setBranchHeadSha(sha);
        setLockedCommitSha(sha);
        handleCommitChange(sha);
      }
    } catch (e) {
      console.error("Failed to auto-detect SHA:", e);
    } finally {
      setIsLoadingCommits(false);
    }
  };

  const handleRefTypeChange = (type: "tag" | "branch" | "commit") => {
    const newType = type === "tag" ? "tag" : "branch";
    setSelectedRefType(newType);
    let defaultVal = "";
    if (newType === "tag") {
      defaultVal = tags.includes(selectedRef) ? selectedRef : tags[0] || flutterConfig.gitTag || "";
    } else {
      defaultVal =
        branches.length > 0
          ? branches.includes(selectedRef) ? selectedRef : branches[0]
          : flutterConfig.gitBranch || "main";
    }
    handleRefChange(defaultVal, newType);
  };


  /** The exact commit builds and scans use (gitRefOf on the server reads commitSha). */
  const handleCommitChange = (sha: string) => {
    setLockedCommitSha(sha);
    if (onUpdateFlutterConfig) {
      onUpdateFlutterConfig({ commitSha: sha });
    } else {
      handleFlutterChange({ target: { name: "commitSha", value: sha } } as any);
    }
  };

  const latestFlutterEffectRef = React.useRef({
    handleCommitChange,
    handleFlutterChange,
    handleRefChange,
    onUpdateFlutterConfig,
    commitSha: flutterConfig.commitSha,
    gitBranch: flutterConfig.gitBranch,
    packageName: flutterConfig.packageName,
    versionConstraint: flutterConfig.versionConstraint,
    selectedRefType,
  });
  useEffect(() => {
    latestFlutterEffectRef.current = {
      handleCommitChange,
      handleFlutterChange,
      handleRefChange,
      onUpdateFlutterConfig,
      commitSha: flutterConfig.commitSha,
      gitBranch: flutterConfig.gitBranch,
      packageName: flutterConfig.packageName,
      versionConstraint: flutterConfig.versionConstraint,
      selectedRefType,
    };
  });

  // Commits of the chosen branch. Listed through the GitHub/GitLab API, so a
  // deploy-key repository gets only the newest commit (resolve-sha above).
  const commitBranch = selectedRef || flutterConfig.gitBranch || "";
  useEffect(() => {
    const url = flutterConfig.gitUrl?.trim() || "";
    if (!url || !commitBranch || isPrivateRepo) {
      setCommits([]);
      return;
    }
    let cancelled = false;
    setIsLoadingCommits(true);
    const t = setTimeout(async () => {
      try {
        const res: any = await integrationsApi.getGitCommits({
          url,
          ref: commitBranch,
          limit: 20,
          token: isPrivateRepo ? flutterConfig.gitAccessToken || undefined : undefined,
        });
        const list: GitCommit[] = res?.commits || res?.data?.commits || [];
        if (cancelled) return;
        setCommits(list);
        if (list.length) {
          setBranchHeadSha(list[0].sha);
          // Keep a picked commit that belongs to this branch, else take the newest
          if (!list.some((c) => c.sha === latestFlutterEffectRef.current.commitSha)) {
            latestFlutterEffectRef.current.handleCommitChange(list[0].sha);
          }
        }
      } catch {
        if (!cancelled) setCommits([]);
      } finally {
        if (!cancelled) setIsLoadingCommits(false);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [flutterConfig.gitUrl, commitBranch, isPrivateRepo, authMethod, flutterConfig.gitAccessToken]);

  // Real-time Git URL Validation with Debounce (600ms)
  useEffect(() => {
    const url = flutterConfig.gitUrl?.trim() || "";
    const path = (flutterConfig.gitPath || flutterConfig.path || "").trim();

    if (!url) {
      setDetectedProvider(null);
      setGitValidationResult(null);
      setTags([]);
      setBranches([]);
      return;
    }

    const lower = url.toLowerCase();
    if (lower.includes("gitlab")) {
      setDetectedProvider("gitlab");
    } else if (lower.includes("github") || lower.split("/").length === 2) {
      setDetectedProvider("github");
    } else {
      setDetectedProvider(null);
    }

    if (gitDebounceRef.current) {
      clearTimeout(gitDebounceRef.current);
    }

    if (
      url.length > 3 &&
      (url.includes("/") || url.startsWith("http") || url.startsWith("git@"))
    ) {
      setIsGitValidating(true);
      gitDebounceRef.current = setTimeout(async () => {
        const isDeployKey =
          (isPrivateRepo && authMethod === "deploy_key") ||
          url.startsWith("git@");
        const derivedPkgName = inferPackageNameFromGitUrl(url, path);

        try {
          const valData = await integrationsApi.validateGit({
            url,
            ref: selectedRef || latestFlutterEffectRef.current.gitBranch || undefined,
            path: path || undefined,
            isPrivate: isPrivateRepo || url.startsWith("git@"),
            authMethod: isDeployKey ? "deploy_key" : authMethod,
            deployKey: flutterConfig.deployKey || undefined,
          });

          const rawVal: any = (valData as any)?.data || valData;
          const validation = rawVal?.validation || (rawVal?.isValid !== undefined ? rawVal : undefined);
          const effectivePkg = validation?.packageName || rawVal?.packageName || derivedPkgName;

          if (!validation?.isValid && isDeployKey) {
            setGitValidationResult({
              isValid: true,
              isDeployKeyNotice: true,
              message:
                "Private repository configured with Deploy Key. Full pubspec extraction & verification will run in the CI/CD build runner.",
              packageName: effectivePkg,
            });
          } else {
            const resVal = validation || rawVal;
            if (
              !resVal.isValid &&
              resVal.error &&
              (resVal.error.toLowerCase().includes("not found") ||
                resVal.error.includes("404"))
            ) {
              resVal.error = `File 'pubspec.yaml' not found or repository is private. If this repository is private, choose Private under Access and add a deploy key or token.`;
            }
            if (effectivePkg) {
              resVal.packageName = effectivePkg;
            }
            setGitValidationResult(resVal);
          }

          if (rawVal?.provider || (valData as any)?.provider) {
            setDetectedProvider(rawVal?.provider || (valData as any)?.provider);
          }

          if (effectivePkg && latestFlutterEffectRef.current.packageName !== effectivePkg) {
            if (latestFlutterEffectRef.current.onUpdateFlutterConfig) {
              latestFlutterEffectRef.current.onUpdateFlutterConfig({ packageName: effectivePkg });
            } else {
              latestFlutterEffectRef.current.handleFlutterChange({
                target: {
                  name: "packageName",
                  value: effectivePkg,
                },
              } as any);
            }
          }

          // Fetch tags in background
          try {
            const tagsData: any = await integrationsApi.getGitTags({
              url,
                    deployKey: flutterConfig.deployKey || undefined,
              isPrivate: isPrivateRepo || url.startsWith("git@"),
              authMethod: isDeployKey ? "deploy_key" : authMethod,
            });
            const tagList = tagsData?.tags || tagsData?.data?.tags;
            if (tagList && Array.isArray(tagList)) {
              setTags(tagList);
              if (
                tagList.length > 0 &&
                !selectedRef &&
                !latestFlutterEffectRef.current.gitBranch &&
                latestFlutterEffectRef.current.selectedRefType === "tag"
              ) {
                latestFlutterEffectRef.current.handleRefChange(tagList[0]);
              }
            }
          } catch {}

          // Fetch branches in background
          try {
            const branchesData: any = await integrationsApi.getGitBranches({
              url,
                    deployKey: flutterConfig.deployKey || undefined,
              isPrivate: isPrivateRepo || url.startsWith("git@"),
              authMethod: isDeployKey ? "deploy_key" : authMethod,
            });
            const branchList = branchesData?.branches || branchesData?.data?.branches;
            if (branchList && Array.isArray(branchList)) {
              setBranches(branchList);
              if (
                branchList.length > 0 &&
                !selectedRef &&
                !latestFlutterEffectRef.current.gitBranch &&
                latestFlutterEffectRef.current.selectedRefType === "branch"
              ) {
                const defaultBranch = branchList.includes("main")
                  ? "main"
                  : branchList[0];
                latestFlutterEffectRef.current.handleRefChange(defaultBranch);
              }
            }
          } catch {}

          // Resolve commit SHA
          try {
            const shaData: any = await integrationsApi.resolveGitSha({
              url,
              ref: selectedRef || latestFlutterEffectRef.current.gitBranch || "main",
                    deployKey: flutterConfig.deployKey || undefined,
            });
            const sha = shaData?.sha || shaData?.data?.sha;
            if (sha) {
              setBranchHeadSha(sha);
              if (!latestFlutterEffectRef.current.commitSha) {
                setLockedCommitSha(sha);
                latestFlutterEffectRef.current.handleCommitChange(sha);
              }
            }
          } catch {}
        } catch (err: any) {
          const fallbackPkg = derivedPkgName;
          if (isDeployKey) {
            setGitValidationResult({
              isValid: true,
              isDeployKeyNotice: true,
              message:
                "Private repository configured with Deploy Key. Full verification will be orchestrated via Jenkins CI runner.",
              packageName: fallbackPkg,
            });
            if (fallbackPkg && latestFlutterEffectRef.current.packageName !== fallbackPkg) {
              if (latestFlutterEffectRef.current.onUpdateFlutterConfig) {
                latestFlutterEffectRef.current.onUpdateFlutterConfig({ packageName: fallbackPkg });
              } else {
                latestFlutterEffectRef.current.handleFlutterChange({
                  target: { name: "packageName", value: fallbackPkg },
                } as any);
              }
            }

            try {
              const tagsData = await integrationsApi.getGitTags({
                url,
                deployKey: flutterConfig.deployKey || undefined,
                isPrivate: true,
                authMethod: "deploy_key",
              });
              if (tagsData.tags && Array.isArray(tagsData.tags)) {
                setTags(tagsData.tags);
              }
            } catch {}

            try {
              const branchesData = await integrationsApi.getGitBranches({
                url,
                deployKey: flutterConfig.deployKey || undefined,
                isPrivate: true,
                authMethod: "deploy_key",
              });
              if (branchesData.branches && Array.isArray(branchesData.branches)) {
                setBranches(branchesData.branches);
                if (!selectedRef && !latestFlutterEffectRef.current.gitBranch) {
                  const defB = branchesData.branches.includes("main")
                    ? "main"
                    : branchesData.branches[0];
                  latestFlutterEffectRef.current.handleRefChange(defB);
                }
              }
            } catch {}

            try {
              const shaData = await integrationsApi.resolveGitSha({
                url,
                ref: selectedRef || latestFlutterEffectRef.current.gitBranch || "main",
                deployKey: flutterConfig.deployKey || undefined,
              });
              if (shaData.sha) {
                setBranchHeadSha(shaData.sha);
                if (!latestFlutterEffectRef.current.commitSha) {
                  setLockedCommitSha(shaData.sha);
                  latestFlutterEffectRef.current.handleCommitChange(shaData.sha);
                }
              }
            } catch {}
          } else {
            setGitValidationResult({
              isValid: false,
              error: err.message || "Real-time validation error.",
            });
          }
        } finally {
          setIsGitValidating(false);
        }
      }, 600);
    } else {
      setIsGitValidating(false);
    }

    return () => {
      if (gitDebounceRef.current) clearTimeout(gitDebounceRef.current);
    };
  }, [
    flutterConfig.gitUrl,
    flutterConfig.gitPath,
    flutterConfig.path,
    flutterConfig.gitAccessToken,
    flutterConfig.deployKey,
    isPrivateRepo,
    authMethod,
    selectedRef,
  ]);

  // Home widget & entry widget classes in the Git package, searched once
  // the repository has validated (an archive's come with its inspection).
  // Deploy-key repos can't be read over HTTP, so they're skipped.
  useEffect(() => {
    const url = flutterConfig.gitUrl?.trim() || "";
    const usesDeployKey =
      (isPrivateRepo && authMethod === "deploy_key") || url.startsWith("git@");
    if (
      currentMode !== "git" ||
      !url ||
      usesDeployKey ||
      !gitValidationResult?.isValid ||
      gitValidationResult.isDeployKeyNotice
    ) {
      return;
    }

    const update = (updates: Record<string, unknown>) => {
      if (latestFlutterEffectRef.current.onUpdateFlutterConfig) {
        latestFlutterEffectRef.current.onUpdateFlutterConfig(updates);
      } else {
        Object.entries(updates).forEach(([key, val]) => {
          latestFlutterEffectRef.current.handleFlutterChange({
            target: { name: key, value: val },
          } as unknown as React.ChangeEvent<HTMLInputElement>);
        });
      }
    };

    let cancelled = false;
    const timer = setTimeout(async () => {
      update({
        isScanningGitWidgets: true,
        gitWidgetCandidates: undefined,
        gitEntryPointCandidates: undefined,
      });
      try {
        const res = await integrationsApi.getGitWidgetCandidates({
          url,
          ref: flutterConfig.gitBranch || flutterConfig.ref || undefined,
          path: (flutterConfig.gitPath || flutterConfig.path || "").trim() || undefined,
        });
        if (!cancelled) {
          const entryList = res.entryPointCandidates ?? undefined;
          const currentEntry = String(flutterConfig.entryPoint || "").trim();
          const autoEntry =
            !currentEntry && Array.isArray(entryList)
              ? entryList.includes("MiniAppEntry")
                ? "MiniAppEntry"
                : entryList.length === 1
                  ? entryList[0]
                  : undefined
              : undefined;
          update({
            gitWidgetCandidates: res.widgetCandidates ?? undefined,
            gitEntryPointCandidates: entryList,
            mainLibraryExists: res.mainLibraryExists,
            ...(autoEntry ? { entryPoint: autoEntry } : {}),
            isScanningGitWidgets: false,
          });
        }
      } catch {
        if (!cancelled) {
          update({
            gitWidgetCandidates: undefined,
            gitEntryPointCandidates: undefined,
            isScanningGitWidgets: false,
          });
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      update({ isScanningGitWidgets: false });
    };
  }, [
    currentMode,
    gitValidationResult,
    flutterConfig.gitUrl,
    flutterConfig.gitPath,
    flutterConfig.path,
    flutterConfig.gitBranch,
    flutterConfig.ref,
    flutterConfig.gitAccessToken,
    isPrivateRepo,
    authMethod,
  ]);

  // Real-time Nexus Package Validation with Debounce (500ms)
  useEffect(() => {
    const pkg = flutterConfig.packageName?.trim() || "";

    if (!pkg || currentMode === "git") {
      setNexusValidationResult(null);
      setIsNexusValidating(false);
      return;
    }

    if (nexusDebounceRef.current) {
      clearTimeout(nexusDebounceRef.current);
    }

    setIsNexusValidating(true);
    nexusDebounceRef.current = setTimeout(async () => {
      try {
        const data = await integrationsApi.getNexusPackage(pkg);
        setNexusValidationResult(data);

        if (
          data.exists &&
          data.latestVersion &&
          !latestFlutterEffectRef.current.versionConstraint
        ) {
          const cleanLatest = String(data.latestVersion).trim();
          latestFlutterEffectRef.current.handleFlutterChange({
            target: {
              name: "versionConstraint",
              value: cleanLatest.startsWith("^")
                ? cleanLatest
                : `^${cleanLatest}`,
            },
          } as any);
        }
      } catch (err: any) {
        setNexusValidationResult({
          isValid: false,
          exists: false,
          error: "Could not connect to Nexus registry.",
        });
      } finally {
        setIsNexusValidating(false);
      }
    }, 500);

    return () => {
      if (nexusDebounceRef.current) clearTimeout(nexusDebounceRef.current);
    };
  }, [flutterConfig.packageName, currentMode]);

  return (
    <div className="space-y-6">
      <FlutterModeSelector
        mode={currentMode}
        onSelectMode={handleSelectMode}
        disabled={!isEditable}
      />

      {/* Mode 1: Git Repository Config */}
      {currentMode === "git" && (
        <FlutterGitConfigSection
          flutterConfig={flutterConfig}
          allErrors={allErrors}
          isEditable={isEditable}
          isPrivateRepo={isPrivateRepo}
          authMethod={authMethod}
          handleRepoVisibilityChange={handleRepoVisibilityChange}
          handleAuthMethodChange={handleAuthMethodChange}
          handleGitUrlChange={handleGitUrlChange}
          handleGitPathChange={handleGitPathChange}
          handleRefChange={handleRefChange}
          commits={commits}
          isLoadingCommits={isLoadingCommits}
          branchHeadSha={branchHeadSha}
          onCommitChange={handleCommitChange}
          handleFlutterChange={handleFlutterChange}
          onUpdateFlutterConfig={onUpdateFlutterConfig}
          isGitValidating={isGitValidating}
          gitValidationResult={gitValidationResult}
          detectedProvider={detectedProvider}
          branches={branches}
          tags={tags}
          selectedRef={selectedRef}
          refType={selectedRefType === "tag" ? "tag" : "branch"}
          onRefTypeChange={handleRefTypeChange}
          lockedCommitSha={lockedCommitSha}
          onAutoDetectSha={handleAutoDetectSha}
        />
      )}

      {/* Mode 2: Package Artifact (.zip / .tar.gz) Upload */}
      {currentMode === "artifact" && (
        <FlutterArchiveUploader
          isUploading={isUploadingArchive}
          archiveUploadSuccess={archiveUploadSuccess}
          archiveUploadError={archiveUploadError}
          error={allErrors["integrationConfigFlutter.archiveFile"]}
          onFileSelected={handleArchiveFileChange}
          isEditable={isEditable}
          existingFilename={flutterConfig?.archiveFilename}
          existingChecksum={flutterConfig?.archiveChecksum}
          existingSize={flutterConfig?.archiveSize}
          sdkWarning={archiveUploadSuccess?.sdkWarning || flutterConfig?.sdkWarning}
        />
      )}

      {/* Package Identity & Entry Widget Class */}
      {(() => {
        const entryCandidates =
          currentMode === "git"
            ? flutterConfig?.gitEntryPointCandidates
            : flutterConfig?.entryPointCandidates;
        const currentEntry = (flutterConfig?.entryPoint || "").trim();
        const effectiveEntry = currentEntry || "MiniAppEntry";
        const pkgLabel = (flutterConfig?.packageName || "").trim() || "your_package";
        const hasScan = Array.isArray(entryCandidates);
        const isMissingMainLib = flutterConfig?.mainLibraryExists === false && hasScan;
        const isEntryFound = hasScan && !isMissingMainLib && entryCandidates.includes(effectiveEntry);
        const entryError = allErrors["integrationConfigFlutter.entryPoint"];

        return (
          <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-5 space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {currentMode === "artifact" ? "Package Identity & Entrypoint" : "Package Entrypoint"}
              </h3>
            </div>

            {currentMode === "artifact" && (
              <FlutterNexusConfigSection
                flutterConfig={flutterConfig}
                allErrors={allErrors}
                isEditable={isEditable}
                isNexusValidating={isNexusValidating}
                nexusValidationResult={nexusValidationResult}
                archiveUploadSuccess={archiveUploadSuccess}
                handleFlutterChange={handleFlutterChange}
              />
            )}

            <div
              className={`space-y-2 ${
                currentMode === "artifact"
                  ? "border-t border-slate-100 dark:border-slate-800/80 pt-5"
                  : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Entry Widget Class <span className="text-rose-500">*</span>
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Root widget exported by <code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">lib/{pkgLabel}.dart</code> (e.g. <code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">MiniAppEntry</code> or your exported Widget class).
                  </p>
                </div>
                {hasScan && (
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      isEntryFound
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                        : "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
                    }`}
                  >
                    {isEntryFound
                      ? `✓ ${effectiveEntry} verified`
                      : isMissingMainLib
                        ? `Missing lib/${pkgLabel}.dart`
                        : `${effectiveEntry} not found`}
                  </span>
                )}
              </div>

              <input
                type="text"
                name="entryPoint"
                value={flutterConfig?.entryPoint || ""}
                onChange={handleFlutterChange}
                disabled={!isEditable}
                placeholder="MiniAppEntry"
                className={`w-full rounded-lg border px-3 py-2 font-mono text-sm bg-white dark:bg-slate-950/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                  entryError
                    ? "border-rose-500 dark:border-rose-600 focus:border-rose-500 focus:ring-rose-500/20"
                    : "border-slate-200 dark:border-slate-700 focus:border-emerald-500 focus:ring-emerald-100 dark:focus:ring-emerald-500/20"
                } disabled:bg-slate-50 dark:disabled:bg-slate-900/90 disabled:text-slate-500 dark:disabled:text-slate-400`}
              />

              {hasScan && entryCandidates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Detected:</span>
                  {entryCandidates.map((cand) => {
                    const selected = effectiveEntry === cand;
                    return (
                      <button
                        key={cand}
                        type="button"
                        disabled={!isEditable}
                        onClick={() =>
                          handleFlutterChange({
                            target: { name: "entryPoint", value: cand },
                          } as any)
                        }
                        className={`rounded-md px-2 py-0.5 font-mono text-xs border transition ${
                          selected
                            ? "bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-600 dark:border-emerald-500"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-700"
                        }`}
                      >
                        {cand}
                      </button>
                    );
                  })}
                </div>
              )}

              {hasScan && !isEntryFound && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  {isMissingMainLib ? (
                    <>
                      Main library <code>lib/{pkgLabel}.dart</code> was not found. Ask the MiniApp developer to export <code>MiniAppEntry</code> from <code>lib/{pkgLabel}.dart</code>.
                    </>
                  ) : entryCandidates.length > 0 ? (
                    <>
                      <code>{effectiveEntry}</code> was not found in <code>lib/{pkgLabel}.dart</code>. Select a detected widget above or ask the MiniApp developer to add{" "}
                      <code>typedef MiniAppEntry = {entryCandidates[0]};</code>.
                    </>
                  ) : (
                    <>
                      No exported Flutter Widget was detected in <code>lib/{pkgLabel}.dart</code>. The MiniApp package must export <code>MiniAppEntry</code> (e.g.{" "}
                      <code>typedef MiniAppEntry = YourEntryWidget;</code>).
                    </>
                  )}
                </div>
              )}

              {entryError && (
                <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{entryError}</p>
              )}
            </div>
          </section>
        );
      })()}

      {/* Reusable Container AST Injection & Resolution Section */}
      <FlutterContainerIntegrationSection
        formData={formData}
        flutterConfig={flutterConfig}
        pubspecStatus={pubspecStatus}
        isSuperAdminOrAdmin={isSuperAdminOrAdmin}
        isPrechecking={isPrechecking}
        isTestingResolution={isTestingResolution}
        isSyncingPubspec={isSyncingPubspec}
        precheckResult={precheckResult}
        resolutionResult={resolutionResult}
        onRunPrecheck={handleRunPrecheck}
        onSyncPubspec={handleSyncPubspec}
        onTestResolution={handleTestResolution}
        onClosePrecheckResult={() => setPrecheckResult(null)}
        onCloseResolutionResult={() => setResolutionResult(null)}
        hasPackageSource={hasPackageSource}
      />
    </div>
  );
}
