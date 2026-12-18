import { miniappsApi, integrationsApi } from '@/api';
import {
  CreateMiniAppDto,
  HOME_WIDGET_FIELD,
  IntegrationMethod,
  PermissionDto,
  SourceType,
} from '@/types/miniapp.types';
import { validateUrlFormat } from '@/components/ui/ValidatedUrlInput';

export interface ValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
  detectedPermissions?: PermissionDto[];
}

/**
 * Derives a standardized Dart package name from a Git repository URL or subfolder path.
 * e.g., "git@git.example.com:partner/sample-miniapp.git" -> "sample_miniapp"
 */
export function inferPackageNameFromGitUrl(
  url?: string,
  gitPath?: string,
): string {
  if (gitPath && gitPath.trim()) {
    const segments = gitPath.trim().replace(/\/+$/, '').split('/');
    const lastSeg = segments[segments.length - 1];
    if (lastSeg) {
      return lastSeg.toLowerCase().replace(/[^a-z0-9_]/g, '_');
    }
  }

  if (!url || !url.trim()) return '';
  const cleanUrl = url.trim().replace(/\.git\/?$/, '');

  const sshMatch = cleanUrl.match(
    /^[a-zA-Z0-9._-]+@[^:]+:(?:[^/]+\/)*([^/]+)$/,
  );
  if (sshMatch && sshMatch[1]) {
    return sshMatch[1].toLowerCase().replace(/[^a-z0-9_]/g, '_');
  }

  const httpMatch = cleanUrl.match(/^https?:\/\/[^/]+(?:\/[^/]+)*\/([^/?#]+)/);
  if (httpMatch && httpMatch[1]) {
    return httpMatch[1].toLowerCase().replace(/[^a-z0-9_]/g, '_');
  }

  const lastPart = cleanUrl.split(/[/:]/).filter(Boolean).pop() || '';
  return lastPart.toLowerCase().replace(/[^a-z0-9_]/g, '_');
}

/**
 * Validates form step data for MiniApp registration and editing
 */
export async function validateMiniAppStep(
  currentStep: number,
  formData: Partial<CreateMiniAppDto>
): Promise<ValidationResult> {
  const errors: Record<string, string> = {};
  let isValid = true;
  let detectedPermissions: PermissionDto[] | undefined = undefined;

  if (currentStep === 1) {
    const hasValidName = Boolean(formData.name && formData.name.trim().length >= 2);
    if (!hasValidName) {
      errors.name = 'MiniApp Name must be at least 2 characters';
      isValid = false;
    } else {
      const slugVal = formData.slug || formData.appId;
      if (!slugVal) {
        errors.slug = 'MiniApp Slug is required';
        isValid = false;
      } else if (!/^[a-z0-9_.-]+$/.test(slugVal)) {
        errors.slug = 'MiniApp Slug can only contain lowercase letters, numbers, and dashes (e.g. staff-portal-attendance)';
        isValid = false;
      }
    }
    const orgName =
      typeof formData.organization === 'string'
        ? formData.organization.trim()
        : (formData.organization as any)?.name?.trim() || '';
    if (!orgName && !formData.organizationId && !formData.organizationCode) {
      errors.organization = 'Organization is required';
      isValid = false;
    }
    if (!formData.logo || !formData.logo.trim()) {
      errors.logo = 'Logo is required';
      isValid = false;
    } else if (
      !formData.logo.startsWith('http') &&
      !formData.logo.startsWith('data:image/') &&
      !formData.logo.startsWith('/')
    ) {
      errors.logo = 'Logo must be an uploaded image or valid URL';
      isValid = false;
    }
  }

  if (currentStep === 2) {
    if (formData.termsUrl && formData.termsUrl.trim()) {
      const termsRes = validateUrlFormat(formData.termsUrl, 'Terms of Service URL', true);
      if (!termsRes.valid && termsRes.error) {
        errors.termsUrl = termsRes.error;
        isValid = false;
      }
    }
    if (formData.privacyPolicyUrl && formData.privacyPolicyUrl.trim()) {
      const privacyRes = validateUrlFormat(formData.privacyPolicyUrl, 'Privacy Policy URL', true);
      if (!privacyRes.valid && privacyRes.error) {
        errors.privacyPolicyUrl = privacyRes.error;
        isValid = false;
      }
    }
  }

  if (currentStep === 3) {
    if (formData.integrationMethod === IntegrationMethod.WEBVIEW) {
      const prodUrl = formData.integrationConfigWebView?.productionUrl;
      if (!prodUrl) {
        errors['integrationConfigWebView.productionUrl'] = 'Production URL is required';
        isValid = false;
      } else {
        const envVal = (
          process.env.NEXT_PUBLIC_ENVIRONMENT ||
          process.env.ENVIRONMENT ||
          process.env.NODE_ENV ||
          ''
        ).toUpperCase();
        const isDev =
          envVal !== 'PROD' &&
          (envVal === 'DEV' ||
            (typeof window !== 'undefined' &&
              (window.location.hostname === 'localhost' ||
                window.location.hostname === '127.0.0.1' ||
                window.location.hostname.endsWith('.local') ||
                window.location.hostname.endsWith('.orb.local') ||
                /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(window.location.hostname))));

        if (!isDev && !prodUrl.startsWith('https://')) {
          errors['integrationConfigWebView.productionUrl'] = 'Production URL must use HTTPS in PROD mode';
          isValid = false;
        }

        if (isValid) {
          const isDomainVerified =
            Boolean(formData.isDomainVerified) ||
            Boolean((formData as any).integrationConfigWebView?.domainVerified) ||
            Boolean((formData as any).domainVerifiedAt);

          // If domain ownership is already verified, do not block on reachability probe
          if (!isDomainVerified) {
            try {
              const data = await miniappsApi.checkUrl(prodUrl);
              let reachable = Boolean(data?.reachable);

              // Client-side browser reachability fallback if backend is in isolated subnet
              if (!reachable && typeof window !== 'undefined') {
                try {
                  await fetch(prodUrl, { method: 'HEAD', mode: 'no-cors' });
                  reachable = true;
                } catch {
                  // Fall through
                }
              }

              if (!reachable) {
                errors['integrationConfigWebView.productionUrl'] = 'Production URL is not reachable';
                isValid = false;
              }
            } catch (e) {
              errors['integrationConfigWebView.productionUrl'] = 'Error checking URL reachability';
              isValid = false;
            }
          }
        }
      }

      // Domain ownership verification is strictly required for WebView integration
      if (!formData.isDomainVerified) {
        errors['integrationConfigWebView.domainVerification'] =
          'Domain ownership has not been verified. Please host the verification association file and verify domain ownership before proceeding to the next step.';
        isValid = false;
      }
    }

    if (formData.integrationMethod === IntegrationMethod.DEEP_LINK) {
      const conf = formData.integrationConfigDeepLink;
      if (!conf?.urlScheme || conf.urlScheme.trim() === '') {
        errors['integrationConfigDeepLink.urlScheme'] =
          'URL Scheme is required (e.g. trustregulator:// or myapp://open)';
        isValid = false;
      } else {
        // Same rule as the scheme audit at submit: catch it here instead of
        // letting the app be created with a failing scan (found on prod).
        const scheme = conf.urlScheme.trim().split(':')[0].toLowerCase();
        const RESERVED = ['http', 'https', 'file', 'ftp', 'data', 'javascript', 'content', 'intent', 'about', 'blob'];
        if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(conf.urlScheme.trim())) {
          errors['integrationConfigDeepLink.urlScheme'] =
            'URL Scheme must look like myapp://open (letters first, then "://").';
          isValid = false;
        } else if (RESERVED.includes(scheme)) {
          errors['integrationConfigDeepLink.urlScheme'] =
            `"${scheme}" is a reserved system scheme. Use your app's own scheme (e.g. myapp://open).`;
          isValid = false;
        }
      }
      const webFallback = conf?.webFallbackUrl || (conf as any)?.fallbackUrl;
      if (webFallback && webFallback.trim() !== '') {
        if (!webFallback.trim().startsWith('https://')) {
          errors['integrationConfigDeepLink.webFallbackUrl'] =
            'Universal web fallback URL must use secure HTTPS (https://).';
          isValid = false;
        }
      }
      const bundle = conf?.bundleId || conf?.iosBundleId;
      if (bundle && bundle.trim() !== '') {
        if (!/^[a-zA-Z0-9.-]+$/.test(bundle.trim())) {
          errors['integrationConfigDeepLink.bundleId'] =
            'iOS Bundle Identifier contains invalid characters (must use alphanumeric, dots or dashes).';
          isValid = false;
        }
      }
      const pkg = conf?.packageName;
      if (pkg && pkg.trim() !== '') {
        if (!/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/.test(pkg.trim())) {
          errors['integrationConfigDeepLink.packageName'] =
            'Android Package Name must be a valid dotted identifier (e.g. com.example.myapp).';
          isValid = false;
        }
      }
      if (conf?.playStoreUrl && conf.playStoreUrl.trim() !== '' && !conf.playStoreUrl.trim().startsWith('https://')) {
        errors['integrationConfigDeepLink.playStoreUrl'] =
          'Google Play Store URL must use secure HTTPS (https://).';
        isValid = false;
      }
      if (conf?.appStoreUrl && conf.appStoreUrl.trim() !== '' && !conf.appStoreUrl.trim().startsWith('https://')) {
        errors['integrationConfigDeepLink.appStoreUrl'] =
          'Apple App Store URL must use secure HTTPS (https://).';
        isValid = false;
      }
    }

    // The uploaded file a Flutter package artifact / Native SDK needs (same rule on the detail page)
    const missingFiles = missingArtifactFiles(formData, {
      archive: (formData as any)?.pendingArchiveFile,
      ios: (formData as any)?.pendingIosFile,
      android: (formData as any)?.pendingAndroidFile,
    });
    if (Object.keys(missingFiles).length > 0) {
      Object.assign(errors, missingFiles);
      isValid = false;
    }

    if (formData.integrationMethod === IntegrationMethod.FLUTTER_PACKAGE) {
      const conf = formData.integrationConfigFlutter;
      if (isFlutterArtifact(conf)) {

        if (!conf?.packageName || !conf.packageName.trim()) {
          errors['integrationConfigFlutter.packageName'] =
            'Package Name is required. Upload a package archive containing manifest or pubspec.';
          isValid = false;
        }
        if (!conf?.versionConstraint || !conf.versionConstraint.trim()) {
          errors['integrationConfigFlutter.versionConstraint'] = 'Version Constraint is required';
          isValid = false;
        }
      } else {
        if (!conf?.gitUrl || !conf.gitUrl.trim()) {
          errors['integrationConfigFlutter.gitUrl'] = 'Git URL is required';
          isValid = false;
        } else {
          if (
            conf?.isPrivateRepo &&
            conf?.authMethod === 'token' &&
            !conf?.gitAccessToken?.trim()
          ) {
            errors['integrationConfigFlutter.gitAccessToken'] =
              'Access Token is required for private repositories when Token authentication is selected.';
            isValid = false;
          }

          if (!conf?.gitTag?.trim()) {
            const sha = conf?.commitSha?.trim() || '';
            if (!sha) {
              errors['integrationConfigFlutter.commitSha'] =
                'Commit SHA is required when deploying from a branch.';
              isValid = false;
            } else if (!/^[0-9a-f]{40}$/i.test(sha)) {
              errors['integrationConfigFlutter.commitSha'] =
                'Commit SHA must be a 40-character hexadecimal hash.';
              isValid = false;
            }
          }

          const isDeployKey =
            (Boolean(conf?.isPrivateRepo) && conf?.authMethod !== 'token') ||
            Boolean(conf?.gitUrl?.trim().startsWith('git@'));

          // Infer package name if missing
          const inferredPkg = inferPackageNameFromGitUrl(
            conf.gitUrl,
            conf.gitPath,
          );
          if (inferredPkg && (!conf.packageName || !conf.packageName.trim())) {
            conf.packageName = inferredPkg;
          }

          try {
            const data = await integrationsApi.validateGit({
              url: conf.gitUrl,
              ref: conf.gitBranch,
              token: conf.isPrivateRepo ? conf.gitAccessToken : undefined,
              path: conf.gitPath,
              isPrivate: conf.isPrivateRepo,
              authMethod: conf.authMethod,
              deployKey: conf.deployKey,
            });
            if (data && data.validation) {
              if (data.validation.packageName) {
                conf.packageName = data.validation.packageName;
              }

              if (!data.validation.isValid) {
                if (!isDeployKey) {
                  const is404NotFound =
                    data.validation.error?.toLowerCase().includes('not found') ||
                    data.validation.error?.includes('404');
                  if (is404NotFound) {
                    errors['integrationConfigFlutter.gitUrl'] =
                      `File 'pubspec.yaml' not found or repository is private. If this repository is private, please select '🔒 Private Repository' and configure an SSH Deploy Key or Access Token.`;
                  } else {
                    errors['integrationConfigFlutter.gitUrl'] =
                      data.validation.error ||
                      'Git repository or pubspec.yaml could not be verified.';
                  }
                  isValid = false;
                }
              } else {
                // Auto-detect required native permissions from dependencies
                const deps = data.validation.dependencies || {};
                const currentPerms = [...(formData.permissions || [])];
                const pluginMap: Record<string, { type: string; reason: string }> = {
                  nfc_manager: { type: 'NFC', reason: 'to read NFC smart cards and contactless security tokens' },
                  camera: { type: 'Camera', reason: 'to scan codes and capture verification photos' },
                  qr_code_scanner: { type: 'Camera', reason: 'to scan QR codes and barcodes' },
                  mobile_scanner: { type: 'Camera', reason: 'to scan QR codes and barcodes' },
                  image_picker: { type: 'Camera', reason: 'to select and upload verification photos' },
                  geolocator: { type: 'Location', reason: 'to verify geographic location and provide localized services' },
                  location: { type: 'Location', reason: 'to verify geographic location and provide localized services' },
                  local_auth: { type: 'Biometrics', reason: 'to securely authenticate the user and authorize operations' },
                  record: { type: 'Microphone', reason: 'to capture audio recordings and voice input' },
                  audioplayers: { type: 'Microphone', reason: 'to capture audio recordings and voice input' },
                  flutter_secure_storage: { type: 'Storage', reason: 'to securely persist encrypted keys, credentials, and offline data' },
                  webview_flutter: { type: 'Webview_runtime', reason: 'to host sandboxed web content and interactive hybrid experiences' },
                  flutter_blue_plus: { type: 'Bluetooth', reason: 'to communicate with nearby peripheral devices' },
                  contacts_service: { type: 'Contacts', reason: 'to access address book contacts for recipient selection' },
                  flutter_contacts: { type: 'Contacts', reason: 'to access address book contacts for recipient selection' },
                };

                let added = false;
                const appLabel = formData.name?.trim() || '$(PRODUCT_NAME)';
                Object.keys(deps).forEach((dep) => {
                  const mapped = pluginMap[dep.toLowerCase()];
                  if (mapped) {
                    const permType = mapped.type;
                    const existingIdx = currentPerms.findIndex(
                      (p) => p.type.toLowerCase() === permType.toLowerCase()
                    );
                    const defaultPurpose = `${appLabel} requires ${permType.toLowerCase()} access ${mapped.reason}.`;
                    if (existingIdx === -1) {
                      currentPerms.push({
                        type: permType,
                        purpose: defaultPurpose,
                        termsUrl: '',
                      });
                      added = true;
                    } else if (!currentPerms[existingIdx].purpose) {
                      currentPerms[existingIdx].purpose = defaultPurpose;
                      added = true;
                    }
                  }
                });

                if (added) {
                  detectedPermissions = currentPerms;
                }
              }
            }
          } catch {
            // non-blocking if offline or network error
          }
        }
      }

      // Entry Widget (entryPoint) validation: required, must be a valid Dart class/typedef name
      const rawEntry = conf?.entryPoint?.trim() || '';
      if (!rawEntry) {
        errors['integrationConfigFlutter.entryPoint'] =
          'Entry Widget Class is required (e.g. MiniAppEntry or YourWidgetClass).';
        isValid = false;
      } else if (!/^[A-Z][A-Za-z0-9_]*$/.test(rawEntry)) {
        errors['integrationConfigFlutter.entryPoint'] =
          'Entry Widget must be a valid Dart class or typedef name (e.g. MiniAppEntry or TrustRegulatorAppEntry).';
        isValid = false;
      } else {
        const entryCandidates = isFlutterArtifact(conf)
          ? conf?.entryPointCandidates
          : conf?.gitEntryPointCandidates;
        const pkgLabel = conf?.packageName?.trim() || 'your_package';
        if (conf?.mainLibraryExists === false && Array.isArray(entryCandidates)) {
          errors['integrationConfigFlutter.entryPoint'] =
            `Main library lib/${pkgLabel}.dart was not found in the package. The MiniApp package must export MiniAppEntry (or a root Widget).`;
          isValid = false;
        } else if (Array.isArray(entryCandidates)) {
          if (!entryCandidates.includes(rawEntry)) {
            if (entryCandidates.length > 0) {
              errors['integrationConfigFlutter.entryPoint'] =
                `Entry widget '${rawEntry}' was not found in lib/${pkgLabel}.dart. Detected: ${entryCandidates.join(', ')}. Select a detected widget or ask the MiniApp developer to export 'typedef MiniAppEntry = ${entryCandidates[0]};'.`;
            } else {
              errors['integrationConfigFlutter.entryPoint'] =
                `No exported Widget found in lib/${pkgLabel}.dart. The MiniApp package must export 'MiniAppEntry' (e.g. typedef MiniAppEntry = YourEntryWidget;).`;
            }
            isValid = false;
          }
        }
      }
    }

    if (formData.integrationMethod === IntegrationMethod.NATIVE_SDK) {
      const conf = formData.integrationConfigNativeSdk;
      const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
      const DOTTED_PACKAGE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;
      const MAVEN_COORD = /^[A-Za-z0-9_.-]+$/;

      // An SDK may ship iOS, Android or both. The file decides: the names are
      // auto-filled for both platforms, so they say nothing about what ships.
      // With no file at all, the Android checks ask for one.
      const sendsIos = nativeSdkShipsIos(conf, (formData as any)?.pendingIosFile);
      const sendsAndroid = nativeSdkShipsAndroid(conf, (formData as any)?.pendingAndroidFile);
      const targetPlatform = conf?.targetPlatform as 'both' | 'android' | 'ios' | undefined;
      const requireIos =
        targetPlatform === 'both' || targetPlatform === 'ios' || (!targetPlatform && sendsIos);
      const requireAndroid =
        targetPlatform === 'both' ||
        targetPlatform === 'android' ||
        (!targetPlatform && (sendsAndroid || !sendsIos));

      if (requireIos) {
        if (!conf?.iosModuleName || !conf.iosModuleName.trim()) {
          errors['integrationConfigNativeSdk.iosModuleName'] = 'iOS Module Name is required';
          isValid = false;
        } else if (!IDENTIFIER.test(conf.iosModuleName.trim())) {
          errors['integrationConfigNativeSdk.iosModuleName'] = 'iOS Module Name must be a valid identifier (letters, digits, _)';
          isValid = false;
        }

        if (!conf?.iosTypeName || !conf.iosTypeName.trim()) {
          errors['integrationConfigNativeSdk.iosTypeName'] = 'iOS Type Name is required';
          isValid = false;
        } else if (!IDENTIFIER.test(conf.iosTypeName.trim())) {
          errors['integrationConfigNativeSdk.iosTypeName'] = 'iOS Type Name must be a valid identifier';
          isValid = false;
        }

        const hasIosFile = hasIosSdkFile(conf, (formData as any)?.pendingIosFile);
        if (!hasIosFile) {
          errors['integrationConfigNativeSdk.iosArtifactFilename'] = 'Please upload an iOS framework (.xcframework.zip)';
          isValid = false;
        }
      }

      if (requireAndroid) {
        if (!conf?.androidPackageName || !conf.androidPackageName.trim()) {
          errors['integrationConfigNativeSdk.androidPackageName'] = 'Android Package Name is required';
          isValid = false;
        } else if (!DOTTED_PACKAGE.test(conf.androidPackageName.trim())) {
          errors['integrationConfigNativeSdk.androidPackageName'] = 'Android Package Name must be a valid dotted identifier (e.g. com.example.sdk)';
          isValid = false;
        }

        if (!conf?.androidObjectName || !conf.androidObjectName.trim()) {
          errors['integrationConfigNativeSdk.androidObjectName'] = 'Android Object / Class Name is required';
          isValid = false;
        } else if (!IDENTIFIER.test(conf.androidObjectName.trim())) {
          errors['integrationConfigNativeSdk.androidObjectName'] = 'Android Object Name must be a valid identifier';
          isValid = false;
        }

        if (!conf?.androidMavenGroupId || !conf.androidMavenGroupId.trim()) {
          errors['integrationConfigNativeSdk.androidMavenGroupId'] = 'Maven Group ID is required';
          isValid = false;
        } else if (!MAVEN_COORD.test(conf.androidMavenGroupId.trim())) {
          errors['integrationConfigNativeSdk.androidMavenGroupId'] = 'Maven Group ID may only contain letters, digits, _, ., -';
          isValid = false;
        }

        if (!conf?.androidMavenArtifactId || !conf.androidMavenArtifactId.trim()) {
          errors['integrationConfigNativeSdk.androidMavenArtifactId'] = 'Maven Artifact ID is required';
          isValid = false;
        } else if (!MAVEN_COORD.test(conf.androidMavenArtifactId.trim())) {
          errors['integrationConfigNativeSdk.androidMavenArtifactId'] = 'Maven Artifact ID may only contain letters, digits, _, ., -';
          isValid = false;
        }

        if (!conf?.androidMavenVersion || !conf.androidMavenVersion.trim()) {
          errors['integrationConfigNativeSdk.androidMavenVersion'] = 'Maven Version is required';
          isValid = false;
        }

        const hasAndroidFile = hasAndroidSdkFile(conf, (formData as any)?.pendingAndroidFile);
        if (!hasAndroidFile) {
          errors['integrationConfigNativeSdk.androidArtifactFilename'] = 'Please upload an Android AAR (.aar)';
          isValid = false;
        }
      }
    }
  }

    // Home widget: mirrors the backend's validation (messages included). The
    // allowed-domain check for WEBVIEW stays server-side.
    if (formData.homeWidget != null && formData.integrationMethod) {
      const method = formData.integrationMethod;
      const field = HOME_WIDGET_FIELD[method];
      const raw = field ? formData.homeWidget[field.key] : undefined;
      const value = typeof raw === 'string' ? raw.trim() : '';
      if (field) {
        if (!value) {
          errors.homeWidget = `Home widget: "${field.label}" is required for ${method} apps.`;
          isValid = false;
        } else if (field.key === 'widgetClass') {
          if (!/^[A-Z][A-Za-z0-9_]*$/.test(value)) {
            errors.homeWidget = 'Home widget: Widget class must be a Dart class name (e.g. HrHomeWidget).';
            isValid = false;
          } else {
            const candidates = formData.integrationConfigFlutter?.widgetCandidates;
            if (Array.isArray(candidates) && !candidates.includes(value)) {
              errors.homeWidget = `Home widget: ${value} was not found in your uploaded package.`;
              isValid = false;
            }
          }
        } else if (field.key === 'viewId') {
          if (!/^[a-z][a-z0-9_]*$/.test(value)) {
            errors.homeWidget =
              'Home widget: Widget view ID must use lowercase letters, digits and underscores (e.g. spa_booking_widget).';
            isValid = false;
          }
        } else if (!value.startsWith('https://')) {
          errors.homeWidget = 'Home widget: Widget URL must start with https://.';
          isValid = false;
        }
      }
    }

  if (currentStep === 4) {
    if (formData.permissions && formData.permissions.length > 0) {
      formData.permissions.forEach((p) => {
        if (!p.purpose || p.purpose.trim() === '') {
          errors[`permission_${p.type}_purpose`] = 'Purpose is required';
          isValid = false;
        }
      });
    }
  }

  if (currentStep === 5) {
    if (!formData.securityChecks || formData.securityChecks.length === 0) {
      errors.securityChecks = 'Please select at least one security validation check before proceeding.';
      isValid = false;
    }
  }

  return { isValid, errors, detectedPermissions };
}

const filledText = (v: unknown) => typeof v === 'string' && v.trim() !== '';

/** True when an iOS SDK file was chosen or is already stored. */
export function nativeSdkShipsIos(conf: any, pendingFile?: File | null): boolean {
  return Boolean(
    pendingFile ||
      filledText(conf?.iosArtifactFilename) ||
      filledText(conf?.iosStoragePath) ||
      filledText(conf?.iosMinioKey) ||
      filledText(conf?.iosNexusZipUrl),
  );
}

/** True when an Android SDK file was chosen or is already stored. */
export function nativeSdkShipsAndroid(conf: any, pendingFile?: File | null): boolean {
  return Boolean(
    pendingFile ||
      filledText(conf?.androidArtifactFilename) ||
      filledText(conf?.androidStoragePath) ||
      filledText(conf?.androidMinioKey) ||
      filledText(conf?.androidNexusMavenUrl),
  );
}

/** The iOS SDK file is in storage, or chosen and sent on submit (a file name alone is not). */
export function hasIosSdkFile(conf: any, pendingFile?: File | null): boolean {
  return Boolean(pendingFile || filledText(conf?.iosMinioKey) || filledText(conf?.iosNexusZipUrl) || filledText(conf?.iosStoragePath));
}

/** The Android SDK file is in storage, or chosen and sent on submit (a file name alone is not). */
export function hasAndroidSdkFile(conf: any, pendingFile?: File | null): boolean {
  return Boolean(
    pendingFile || filledText(conf?.androidMinioKey) || filledText(conf?.androidNexusMavenUrl) || filledText(conf?.androidStoragePath),
  );
}

/** A Flutter package taken from an uploaded archive, not from Git (the backend's rule too). */
export function isFlutterArtifact(conf: any): boolean {
  return conf?.sourceType === SourceType.ARTIFACT || (!conf?.sourceType && !filledText(conf?.gitUrl));
}

/**
 * The uploaded file a Flutter package artifact or a Native SDK must have before it
 * is submitted. Counts only a file already stored in MinIO / Nexus, or one chosen now
 * that is sent on submit: inspecting a file fills its name and checksum without
 * storing it, so those do not count. Empty when nothing is missing.
 */
export function missingArtifactFiles(
  formData: Partial<CreateMiniAppDto>,
  pending: { archive?: File | null; ios?: File | null; android?: File | null } = {},
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (formData.integrationMethod === IntegrationMethod.FLUTTER_PACKAGE) {
    const conf: any = formData.integrationConfigFlutter || {};
    const stored =
      filledText(conf.packageStoragePath) || filledText(conf.minioKey) || filledText(conf.packageUrl);
    if (isFlutterArtifact(conf) && !stored && !pending.archive) {
      errors['integrationConfigFlutter.archiveFile'] =
        'Attach the package archive (.zip or .tar.gz). It is required for a Flutter package: it is security-scanned and published to Nexus for you.';
    }
  }
  if (formData.integrationMethod === IntegrationMethod.NATIVE_SDK) {
    const conf: any = formData.integrationConfigNativeSdk || {};
    const target = conf?.targetPlatform as 'both' | 'android' | 'ios' | undefined;
    const hasIos = hasIosSdkFile(conf, pending.ios);
    const hasAndroid = hasAndroidSdkFile(conf, pending.android);
    if (target === 'both') {
      if (!hasAndroid) {
        errors['integrationConfigNativeSdk.androidArtifactFilename'] = 'Please upload an Android library (.aar).';
      }
      if (!hasIos) {
        errors['integrationConfigNativeSdk.iosArtifactFilename'] = 'Please upload an iOS framework (.xcframework.zip).';
      }
    } else if (target === 'android') {
      if (!hasAndroid) {
        errors['integrationConfigNativeSdk.androidArtifactFilename'] = 'Please upload an Android library (.aar).';
      }
    } else if (target === 'ios') {
      if (!hasIos) {
        errors['integrationConfigNativeSdk.iosArtifactFilename'] = 'Please upload an iOS framework (.xcframework.zip).';
      }
    } else if (!hasIos && !hasAndroid) {
      errors['integrationConfigNativeSdk.androidArtifactFilename'] =
        'Attach the SDK file: an Android .aar, an iOS .xcframework.zip, or both.';
    }
  }
  return errors;
}
