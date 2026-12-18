import { MiniAppRunsService } from '../miniapp-runs.service';
import { scanConfigOf, scanScopeOf } from '../../integrations/validation/scan-source-ticket';
import { scanSourceOf } from '../../integrations/flutter/git-source.util';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { isEmail } from 'class-validator';
import { MiniApp } from '../entities/miniapp.entity';
import { MiniAppIssue } from '../entities/miniapp-issue.entity';
import {
  buildFailureDiagnosis,
  failureNotificationMetadata,
  formatFailureMessage,
} from '../../notifications/helpers/failure-diagnosis.helper';
import {
  buildIssueNotificationModel,
  formatIssueNotificationMessage,
  issueNotificationMetadata,
} from '../../notifications/helpers/issue-notification.helper';
import {
  OPERATIONAL_ISSUE_TYPES,
  resolveOperationalIssues,
  upsertOperationalIssue,
} from './operational-issue.helper';
import { resolveBackofficeBaseUrl } from '../../common/utils/network.utils';
import { IsUrlReachableConstraint } from '../../common/validators/is-url-reachable.validator';
import { NotificationsService, MailService } from '../../notifications';
import { CapabilitiesService } from '../../capabilities/capabilities.service';
import { CapabilityProposalsService } from '../../capability-proposals/capability-proposals.service';
import { SuperAppService } from '../../super-app/super-app.service';
import { GitIntegrationService } from '../../integrations/git/git-integration.service';
import { NexusIntegrationService } from '../../integrations/nexus/nexus-integration.service';
import { DomainVerificationService } from '../../integrations/webview/domain-verification.service';
import { JenkinsService } from '../../integrations/jenkins/jenkins.service';
import {
  LocalSecurityScannerService,
  buildDynamicValidationStages,
  getDefaultChecksForMethod,
} from '../../integrations/validation/local-security-scanner.service';
import { applyLifecycle, persistAppVersions } from '../versions/miniapp-versions.service';
import { checkNativeSdkCompatibility } from '../../sdk-artifacts/native-sdk-compatibility.util';
import {
  scanWaitReason,
  waitingForExecutor,
  type JenkinsQueueView,
} from './scan-wait';

/** An app in one of these has been approved at least once: a failed check never sends it back to DRAFT. */
const POST_APPROVAL_STATUSES = new Set([
  'APPROVED',
  'APPROVED_FOR_TESTING',
  'BUILDING',
  'BUILDING_STAGE_1',
  'TESTING',
  'TEST_PASSED',
  'BUILDING_STAGE_2',
  'ACTIVE',
  'SUSPENDED',
]);

@Injectable()
export class MiniappValidationHelper {
  private readonly logger = new Logger(MiniappValidationHelper.name);

  constructor(
    @InjectRepository(MiniApp)
    private miniappRepository: Repository<MiniApp>,

    @InjectRepository(MiniAppIssue)
    private issueRepository: Repository<MiniAppIssue>,

    private mailService: MailService,
    private notificationsService: NotificationsService,
    private capabilitiesService: CapabilitiesService,
    private capabilityProposalsService: CapabilityProposalsService,
    private superAppService: SuperAppService,
    private gitService: GitIntegrationService,
    private nexusService: NexusIntegrationService,
    private domainVerificationService: DomainVerificationService,
    private jenkinsService: JenkinsService,
    private localSecurityScannerService: LocalSecurityScannerService,
    @Optional()
    private runs?: MiniAppRunsService,
  ) {}

  async validateMiniAppAsync(
    app: MiniApp,
    logActivityFn?: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const id = app.id;
    const errors: Record<string, string> = {};
    const urlValidator = new IsUrlReachableConstraint();
    const checks: Promise<void>[] = [];

    const ownerEmail =
      (app as any).ownerEmail || app.supportEmail || app.owner?.email;
    if (!ownerEmail || !isEmail(ownerEmail)) {
      errors.ownerEmail = 'ownerEmail must be a valid email address.';
    }
    if (app.supportEmail && !isEmail(app.supportEmail)) {
      errors.supportEmail = 'supportEmail must be a valid email address.';
    }

    if (app.logo && app.logo.trim() !== '') {
      if (
        app.logo.startsWith('data:image/') ||
        app.logo.startsWith('data:') ||
        app.logo.startsWith('/uploads/') ||
        app.logo.startsWith('/fsa-logo') ||
        app.logo.includes('superapp-storage') ||
        app.logo.includes('mini-app-assets') ||
        app.logo.includes('mini-app-logos') ||
        app.logo.includes('minio') ||
        app.logo.includes(':9000')
      ) {
        // Uploaded or internal storage image format is valid
      } else {
        checks.push(
          urlValidator.validate(app.logo, null as any).then((isValid) => {
            if (!isValid)
              errors.logo = 'logo must be a reachable and accessible URL.';
          }),
        );
      }
    }

    if (app.integrationMethod === 'WEBVIEW') {
      const envVal = (
        process.env.ENVIRONMENT ||
        process.env.NODE_ENV ||
        ''
      ).toUpperCase();
      const isDev =
        envVal !== 'PROD' &&
        (envVal === 'DEV' || process.env.NODE_ENV !== 'PROD');

      if (!app.integrationConfig?.productionUrl) {
        errors['integrationConfigWebView.productionUrl'] =
          'productionUrl is required for WebView integration.';
      } else {
        const prodUrl = app.integrationConfig.productionUrl;
        let isValidProdUrl = true;
        let parsedUrl: URL | null = null;

        try {
          parsedUrl = new URL(prodUrl);
        } catch {
          errors['integrationConfigWebView.productionUrl'] =
            'Production URL has an invalid URL format.';
          isValidProdUrl = false;
        }

        if (parsedUrl) {
          if (!isDev) {
            if (parsedUrl.protocol !== 'https:') {
              errors['integrationConfigWebView.productionUrl'] =
                'Production URL must use HTTPS in PROD mode.';
              isValidProdUrl = false;
            } else if (
              parsedUrl.hostname === 'localhost' ||
              parsedUrl.hostname === '127.0.0.1'
            ) {
              errors['integrationConfigWebView.productionUrl'] =
                'Production URL cannot be localhost in PROD mode.';
              isValidProdUrl = false;
            }
          }
        }

        if (isValidProdUrl) {
          const isDomainAlreadyVerified =
            Boolean(app.isDomainVerified) ||
            Boolean(app.integrationConfig?.domainVerified) ||
            Boolean(app.domainVerifiedAt);

          if (!isDomainAlreadyVerified) {
            checks.push(
              urlValidator.validate(prodUrl, null as any).then((isValid) => {
                if (!isValid)
                  errors['integrationConfigWebView.productionUrl'] =
                    'productionUrl must be a reachable and accessible URL.';
              }),
            );
          }
        }
      }

      // Check stagingUrl format and reachability if provided
      if (app.integrationConfig?.stagingUrl) {
        const stagingUrl = app.integrationConfig.stagingUrl;
        let isValidStaging = true;
        let parsedStaging: URL | null = null;

        try {
          parsedStaging = new URL(stagingUrl);
        } catch {
          errors['integrationConfigWebView.stagingUrl'] =
            'Staging URL has an invalid URL format.';
          isValidStaging = false;
        }

        if (parsedStaging && !isDev && parsedStaging.protocol !== 'https:') {
          errors['integrationConfigWebView.stagingUrl'] =
            'Staging URL must use HTTPS.';
          isValidStaging = false;
        }

        if (isValidStaging) {
          checks.push(
            urlValidator.validate(stagingUrl, null as any).then((isValid) => {
              if (!isValid)
                errors['integrationConfigWebView.stagingUrl'] =
                  'stagingUrl must be a reachable and accessible URL.';
            }),
          );
        }
      }

      // Check domain verification
      const prodUrl = app.integrationConfig?.productionUrl;
      if (!app.isDomainVerified && !isDev) {
        if (prodUrl && app.verificationToken && app.appId) {
          checks.push(
            this.domainVerificationService
              .verifyDomainOwnership(prodUrl, app.appId, app.verificationToken)
              .then((result) => {
                if (result.success) {
                  app.isDomainVerified = true;
                  app.domainVerifiedAt = result.verifiedAt || new Date();
                  if (
                    result.allowedDomains &&
                    result.allowedDomains.length > 0
                  ) {
                    const currentAllowed = Array.isArray(
                      app.integrationConfig?.allowedDomains,
                    )
                      ? app.integrationConfig.allowedDomains
                      : [];
                    app.integrationConfig = {
                      ...app.integrationConfig,
                      allowedDomains: Array.from(
                        new Set([...currentAllowed, ...result.allowedDomains]),
                      ),
                    };
                  }
                } else {
                  errors['integrationConfigWebView.domainVerification'] =
                    result.message ||
                    'Domain ownership has not been verified. Please host the verification token at /.well-known/superapp-miniapp-association.json and verify.';
                }
              })
              .catch(() => {
                errors['integrationConfigWebView.domainVerification'] =
                  'Domain ownership has not been verified. Please host the verification token at /.well-known/superapp-miniapp-association.json and verify.';
              }),
          );
        } else {
          errors['integrationConfigWebView.domainVerification'] =
            'Domain ownership has not been verified. Please host the verification token at /.well-known/superapp-miniapp-association.json and verify.';
        }
      }

      // Check allowed domains format
      if (
        app.integrationConfig?.allowedDomains &&
        Array.isArray(app.integrationConfig.allowedDomains)
      ) {
        for (const domain of app.integrationConfig.allowedDomains) {
          if (
            typeof domain !== 'string' ||
            domain.includes('/') ||
            domain.includes('://')
          ) {
            errors['integrationConfigWebView.allowedDomains'] =
              `Invalid domain "${domain}". allowedDomains must only contain valid hostnames (e.g. "api.domain.com").`;
            break;
          }
        }
      }
    } else if (app.integrationMethod === 'FLUTTER_PACKAGE') {
      const flutterConfig = app.integrationConfig || {};
      // Same rule as the Backoffice form (isFlutterArtifact): Git only with a Git URL
      const isArtifact =
        flutterConfig.sourceType === 'ARTIFACT' ||
        (!flutterConfig.sourceType && !String(flutterConfig.gitUrl || '').trim());

      if (isArtifact) {
        const packageName = flutterConfig.packageName?.trim();
        // Only a stored archive counts: inspecting a file in the form fills its
        // checksum without storing it, and the scan reads the archive from MinIO
        const hasPackageArchive = Boolean(
          flutterConfig.packageStoragePath ||
          flutterConfig.minioKey ||
          flutterConfig.packageUrl,
        );

        if (!hasPackageArchive) {
          // Required: the archive is what gets security-scanned and published to Nexus
          errors['integrationConfigFlutter.archiveFile'] =
            'Attach the package archive (.zip or .tar.gz). It is required for a Flutter package: it is security-scanned and published to Nexus for you.';
        }
        if (!packageName) {
          errors['integrationConfigFlutter.packageName'] =
            'Package name is required for Artifact integration.';
        } else if (!hasPackageArchive) {
          // reported above
        } else {
          this.logger.log(
            `Package archive detected for "${packageName}" (Storage: ${flutterConfig.packageStoragePath || 'quarantine'}). CI validation pipeline will verify and publish to Nexus on review approval.`,
          );
        }
      } else {
        const gitUrl = flutterConfig.gitUrl?.trim();
        if (!gitUrl) {
          errors['integrationConfigFlutter.gitUrl'] =
            'Git URL is required for Source Code integration.';
        } else if (
          flutterConfig.isPrivateRepo &&
          flutterConfig.authMethod === 'token' &&
          !flutterConfig.gitAccessToken &&
          !flutterConfig.token
        ) {
          errors['integrationConfigFlutter.gitAccessToken'] =
            'Access Token is required for Private repository with Token authentication.';
        } else {
          const isDeployKey =
            Boolean(
              flutterConfig.isPrivateRepo &&
              flutterConfig.authMethod !== 'token',
            ) || gitUrl.startsWith('git@');

          checks.push(
            this.gitService
              .validatePackage(
                gitUrl,
                flutterConfig.gitBranch || flutterConfig.ref,
                flutterConfig.gitProvider || flutterConfig.provider,
                flutterConfig.gitAccessToken || flutterConfig.token,
                flutterConfig.gitPath || flutterConfig.path,
              )
              .then(async (result) => {
                if (!result.validation.isValid) {
                  if (isDeployKey) {
                    this.logger.log(
                      `Private Git repository configured with Deploy Key for ${gitUrl}. Full package verification will be orchestrated via Jenkins runner.`,
                    );
                  } else {
                    const is404NotFound =
                      result.validation.error
                        ?.toLowerCase()
                        .includes('not found') ||
                      result.validation.error?.includes('404');
                    if (is404NotFound) {
                      errors['integrationConfigFlutter.gitUrl'] =
                        `File 'pubspec.yaml' not found or repository '${gitUrl}' is private. If this repository is private, please select '🔒 Private Repository' and configure an SSH Deploy Key or Access Token.`;
                    } else {
                      errors['integrationConfigFlutter.gitUrl'] =
                        result.validation.error ||
                        `Git repository or pubspec.yaml could not be verified for ${gitUrl}.`;
                    }
                  }
                } else {
                  this.logger.log(
                    `Git repository metadata verified for ${gitUrl}. Automated security scanning and build integration will be orchestrated via Jenkins.`,
                  );
                }
              })
              .catch((err) => {
                if (isDeployKey) {
                  this.logger.log(
                    `Private Git repository with Deploy Key for ${gitUrl}: REST check skipped (${err.message}). Jenkins runner will verify with deploy key.`,
                  );
                } else {
                  const is404NotFound =
                    err.message?.toLowerCase().includes('not found') ||
                    err.message?.includes('404');
                  if (is404NotFound) {
                    errors['integrationConfigFlutter.gitUrl'] =
                      `Repository '${gitUrl}' was not found or is private. If this repository is private, please select '🔒 Private Repository' and configure an SSH Deploy Key or Access Token.`;
                  } else {
                    errors['integrationConfigFlutter.gitUrl'] =
                      `Could not verify Git repository "${gitUrl}": ${err.message}`;
                  }
                }
              }),
          );
        }
      }

      // Server-side Entry Widget (entryPoint) validation
      const rawEntry = String(app.integrationConfig?.entryPoint || '').trim();
      if (rawEntry && !/^[A-Z][A-Za-z0-9_]*$/.test(rawEntry)) {
        errors['integrationConfigFlutter.entryPoint'] =
          'Entry Widget must be a valid Dart class or typedef name (e.g. MiniAppEntry).';
      } else {
        const entryCandidates =
          app.integrationConfig?.sourceType === 'GIT'
            ? app.integrationConfig?.gitEntryPointCandidates
            : app.integrationConfig?.entryPointCandidates;
        const pkgLabel = String(app.integrationConfig?.packageName || '').trim() || 'your_package';
        if (app.integrationConfig?.mainLibraryExists === false && Array.isArray(entryCandidates)) {
          errors['integrationConfigFlutter.entryPoint'] =
            `Main library lib/${pkgLabel}.dart was not found in the package.`;
        } else if (Array.isArray(entryCandidates)) {
          const effectiveEntry = rawEntry || 'MiniAppEntry';
          if (!entryCandidates.includes(effectiveEntry)) {
            errors['integrationConfigFlutter.entryPoint'] =
              entryCandidates.length > 0
                ? `Entry widget '${effectiveEntry}' was not found in lib/${pkgLabel}.dart. Detected: ${entryCandidates.join(', ')}.`
                : `No exported Widget found in lib/${pkgLabel}.dart. Package must export MiniAppEntry.`;
          }
        }
      }
    } else if (app.integrationMethod === 'DEEP_LINK') {
      const scheme = app.integrationConfig?.urlScheme?.trim();
      if (!scheme) {
        errors['integrationConfigDeepLink.urlScheme'] =
          'URL scheme is required for Deep Link integration.';
      } else {
        const cleanScheme = scheme.split(':')[0].toLowerCase();
        const reserved = ['http', 'https', 'file', 'javascript', 'data', 'about', 'vbscript', 'intent'];
        if (reserved.includes(cleanScheme)) {
          errors['integrationConfigDeepLink.urlScheme'] =
            `Scheme "${cleanScheme}" collides with a reserved system protocol.`;
        } else if (!/^[a-z][a-z0-9+.-]*$/.test(cleanScheme)) {
          errors['integrationConfigDeepLink.urlScheme'] =
            `Scheme "${cleanScheme}" violates RFC 3986 syntax requirements.`;
        }
      }
      if (
        app.integrationConfig?.appStoreUrl &&
        app.integrationConfig.appStoreUrl.trim() !== ''
      ) {
        checks.push(
          urlValidator
            .validate(app.integrationConfig.appStoreUrl, null as any)
            .then((isValid) => {
              if (!isValid)
                errors['integrationConfigDeepLink.appStoreUrl'] =
                  'App Store fallback URL must be a valid, reachable HTTPS URL.';
            }),
        );
      }
      if (
        app.integrationConfig?.playStoreUrl &&
        app.integrationConfig.playStoreUrl.trim() !== ''
      ) {
        checks.push(
          urlValidator
            .validate(app.integrationConfig.playStoreUrl, null as any)
            .then((isValid) => {
              if (!isValid)
                errors['integrationConfigDeepLink.playStoreUrl'] =
                  'Google Play Store fallback URL must be a valid, reachable HTTPS URL.';
            }),
        );
      }
      const webFallback =
        app.integrationConfig?.webFallbackUrl ||
        app.integrationConfig?.fallbackUrl;
      if (webFallback && webFallback.trim() !== '') {
        checks.push(
          urlValidator
            .validate(webFallback, null as any)
            .then((isValid) => {
              if (!isValid)
                errors['integrationConfigDeepLink.webFallbackUrl'] =
                  'Universal web fallback URL must be a valid, reachable HTTPS URL.';
            }),
        );
      }
      const bundleId =
        app.integrationConfig?.bundleId ||
        app.integrationConfig?.iosBundleId;
      if (bundleId && bundleId.trim() !== '') {
        if (!/^[a-zA-Z0-9.-]+$/.test(bundleId.trim())) {
          errors['integrationConfigDeepLink.bundleId'] =
            'iOS Bundle Identifier contains invalid characters (must use reverse-DNS alphanumeric syntax, e.g., com.example.app).';
        }
      }
    } else if (app.integrationMethod === 'NATIVE_SDK') {
      const cfg = app.integrationConfig || {};
      const hasAndroid = Boolean(
        cfg.androidPackageName || cfg.androidNexusMavenUrl || cfg.androidMinioKey,
      );
      const hasIos = Boolean(
        cfg.iosModuleName || cfg.iosNexusZipUrl || cfg.iosMinioKey,
      );
      if (!hasAndroid && !hasIos) {
        errors['integrationConfigNativeSdk.androidPackageName'] =
          'At least one Android (.aar) or iOS (.xcframework) SDK artifact must be configured.';
      }
      if (hasAndroid && !String(cfg.androidObjectName || '').trim()) {
        errors['integrationConfigNativeSdk.androidObjectName'] =
          'Android entry object class (androidObjectName) is required.';
      }
      if (hasIos && !String(cfg.iosTypeName || '').trim()) {
        errors['integrationConfigNativeSdk.iosTypeName'] =
          'iOS entry type name (iosTypeName) is required.';
      }
      const nativeCompat = checkNativeSdkCompatibility({
        androidPackageName: cfg.androidPackageName,
        minSdkVersion: cfg.minSdkVersion ?? cfg.androidMinSdkVersion,
        iosModuleName: cfg.iosModuleName,
        minIosVersion: cfg.minIosVersion ?? cfg.iosMinVersion,
      });
      if (!nativeCompat.compatible) {
        const androidFail = nativeCompat.checks.find(
          (c) => !c.passed && c.platform === 'ANDROID',
        );
        const iosFail = nativeCompat.checks.find(
          (c) => !c.passed && c.platform === 'IOS',
        );
        if (androidFail) {
          errors['integrationConfigNativeSdk.androidPackageName'] =
            androidFail.suggestion
              ? `${androidFail.message} ${androidFail.suggestion}`
              : androidFail.message;
        }
        if (iosFail) {
          errors['integrationConfigNativeSdk.iosModuleName'] =
            iosFail.suggestion
              ? `${iosFail.message} ${iosFail.suggestion}`
              : iosFail.message;
        }
      }
    }

    const termsUrl = app.legal?.termsUrl || (app as any).termsUrl;
    if (termsUrl && termsUrl.trim() !== '') {
      checks.push(
        urlValidator.validate(termsUrl, null as any).then((isValid) => {
          if (!isValid)
            errors.termsUrl =
              'The Terms & Conditions URL is unreachable. Please verify the link is publicly accessible.';
        }),
      );
    }

    const privacyPolicyUrl =
      app.legal?.privacyPolicyUrl || (app as any).privacyPolicyUrl;
    if (privacyPolicyUrl && privacyPolicyUrl.trim() !== '') {
      checks.push(
        urlValidator.validate(privacyPolicyUrl, null as any).then((isValid) => {
          if (!isValid)
            errors.privacyPolicyUrl =
              'The Privacy Policy URL is unreachable. Please verify the link is publicly accessible.';
        }),
      );
    }

    const rawCapabilities =
      (app as any).capabilities || (app as any).permissions;
    if (rawCapabilities && Array.isArray(rawCapabilities)) {
      for (let index = 0; index < rawCapabilities.length; index++) {
        const perm = rawCapabilities[index];
        const permKey = perm.type || 'unknown';

        if (!perm.purpose || perm.purpose.trim() === '') {
          errors[`permissions.${index}.purpose`] =
            `Please describe why your MiniApp requires ${permKey} access.`;
        }

        // Permission Catalog & Compatibility Check
        const permissionDef = await this.capabilitiesService.findByKey(permKey);

        if (!permissionDef) {
          // UNKNOWN PERMISSION -> create proposal in permission_proposals
          if (perm.required !== false) {
            errors[`permissions.${index}.capability`] =
              `Required capability "${permKey}" is not recognized by the SuperApp platform. Please mark it as optional or submit a capability proposal.`;
          }
          await this.createPermissionProposal(app, permKey);
        } else {
          // Known permission, check SuperApp Runtime Compatibility
          const realCaps = await this.capabilitiesService.getCapabilities();
          const supportedCaps = realCaps.map((c) => c.key.toLowerCase());

          const isSupported =
            supportedCaps.includes(permissionDef.key.toLowerCase()) ||
            supportedCaps.includes(permissionDef.name.toLowerCase());

          if (!isSupported) {
            if (perm.required !== false) {
              errors[`permissions.${index}.capability`] =
                `Required capability "${permKey}" is not supported by the current SuperApp host shell. Please either mark it as optional or wait for shell support.`;
            } else {
              this.logger.log(
                `MiniApp "${app.name}" declares optional unsupported capability "${permKey}" - permitted in degraded runtime mode.`,
              );
            }

            await this.createPermissionProposal(
              app,
              permissionDef.key,
              permissionDef.name,
            );
          }
        }
      }
    }

    await Promise.all(checks);

    // Clear old issues
    await this.issueRepository.delete({ miniAppId: id });

    // Past approval only. availabilityStatus is not a signal: it defaults to TESTING on
    // every new row, which made a brand-new app look live, so a failed check left it
    // IN_REVIEW (no scan, nothing to fix) instead of returning it to DRAFT.
    const isLive =
      POST_APPROVAL_STATUSES.has(String(app.lifecycleStatus || '').toUpperCase()) ||
      app.availabilityStatus === 'PRODUCTION' ||
      Boolean(app.pendingRevision);

    if (Object.keys(errors).length > 0) {
      try {
        if (!isLive) {
          await applyLifecycle(this.miniappRepository, id, 'DRAFT');
          app.lifecycleStatus = 'DRAFT' as any;
        } else if (app.pendingRevision) {
          app.pendingRevision = {
            ...app.pendingRevision,
            validationStatus: 'FAILED',
            validationErrors: errors,
          };
        }
        await persistAppVersions(this.miniappRepository, app);
      } catch (updErr: any) {
        this.logger.warn(
          `Could not update validationErrors directly: ${updErr.message}`,
        );
        if (!isLive) app.lifecycleStatus = 'DRAFT' as any;
        await this.miniappRepository.save(app);
        await persistAppVersions(this.miniappRepository, app);
      }
      // The failed run: the pending revision's when there is one
      app.validationStatus = 'FAILED';
      app.validationErrors = errors as any;
      await this.runs?.syncScan(app);

      // Create persistent issues
      const issues = Object.entries(errors).map(([key, value]) => {
        return this.issueRepository.create({
          miniAppId: id,
          type: 'VALIDATION_ERROR',
          severity: 'HIGH',
          description: value,
          status: 'OPEN',
          metadata: { field: key },
        });
      });
      await this.issueRepository.save(issues);

      // Create a structured notification shared by in-app, Telegram and email.
      const detailsUrl = `${resolveBackofficeBaseUrl(
        process.env.BACKOFFICE_BASE_URL || process.env.WEBAPP_URL,
      )}/miniapps/${id}`;
      const issueModel = buildIssueNotificationModel({
        appName: app.name || app.appId || 'MiniApp',
        findings: Object.entries(errors).map(([field, value]) => ({
          id: `VALIDATION_ERROR_${field}`,
          title: field
            .replace(/[._]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          description: String(value),
          category: 'VALIDATION',
          engineId: 'validation',
        })),
        detailsUrl,
        actionLabel: 'Fix validation issues',
      });

      const validationIssueTitle = `Validation failed — ${issues.length} issue${issues.length === 1 ? '' : 's'}`;
      const validationIssueMessage = formatIssueNotificationMessage(issueModel);
      const validationIssueMetadata = issueNotificationMetadata(issueModel, {
        errors,
        issueCount: issues.length,
        score: 0,
        detailsUrl,
      });
      await this.notificationsService.createNotification(
        app.ownerId || '',
        validationIssueTitle,
        validationIssueMessage,
        'VALIDATION_FAILED',
        app.id,
        validationIssueMetadata,
        false,
        'USER',
        {
          organizationId: app.organizationId ?? null,
          entityType: 'ISSUE',
          entityId: (Array.isArray(issues) ? issues[0] : undefined)?.id,
        },
      );
      await this.notificationsService?.notifyAdmins?.(
        validationIssueTitle,
        validationIssueMessage,
        'VALIDATION_FAILED',
        app.id,
        validationIssueMetadata,
        {
          excludeUserIds: [app.ownerId],
          entityType: 'ISSUE',
          entityId: (Array.isArray(issues) ? issues[0] : undefined)?.id,
        },
      );
      if (logActivityFn) {
        await logActivityFn(
          id,
          'system',
          'VALIDATION',
          'Validation Failed',
          `Found ${issues.length} issues`,
          'VALIDATE_MINI_APP',
          app,
          await this.miniappRepository.findOne({ where: { id } }),
        );
      }

      const failEmail =
        (app as any).ownerEmail || app.supportEmail || app.owner?.email;
      if (failEmail) {
        if (typeof this.mailService.sendIssueNotificationEmail === 'function') {
          try {
            await this.mailService.sendIssueNotificationEmail(
              failEmail,
              app.name || app.appId || 'Unknown App',
              '',
              issueModel,
              detailsUrl,
            );
          } catch (mailErr: any) {
            this.logger.warn(
              `Failed to deliver issue notification email for ${id}: ${mailErr?.message || mailErr}`,
            );
          }
        } else {
          await this.mailService.sendRegistrationFailureEmail(
            failEmail,
            app.name || app.appId || 'Unknown App',
            errors,
          );
        }
      }
    } else {
      const method = (app.integrationMethod || 'WEBVIEW') as
        'WEBVIEW' | 'FLUTTER_PACKAGE' | 'NATIVE_SDK' | 'DEEP_LINK';
      const initialStages = buildDynamicValidationStages(
        method,
        app.securityChecks,
      );

      if (!isLive) {
        await applyLifecycle(this.miniappRepository, id, 'SUBMITTED');
        app.lifecycleStatus = 'SUBMITTED' as any;
      } else if (app.pendingRevision) {
        app.pendingRevision = {
          ...app.pendingRevision,
          validationStatus: 'RUNNING',
          validationStages: initialStages,
        };
      }
      await persistAppVersions(this.miniappRepository, app);
      app.validationStatus = 'RUNNING';
      app.validationStages = initialStages as any;
      app.validationErrors = null;
      app.validationReport = null;
      await this.runs?.syncScan(app);

      const envVal = (process.env.ENVIRONMENT || '').toUpperCase();
      const allowLocal = envVal === 'DEV';
      // The new version's own package or repository when one is under review
      const scanScope = scanScopeOf(app);
      const cfg = scanConfigOf(app, scanScope);

      const declaredPerms = Array.isArray(
        (app as any).capabilities || (app as any).permissions,
      )
        ? ((app as any).capabilities || (app as any).permissions)
            .map((p: any) =>
              typeof p === 'string' ? p : p.name || p.id || p.type,
            )
            .filter(Boolean)
        : [];
      const requiredPerms = declaredPerms;

      // SuperApp Host Supported Capabilities whitelist (dynamically retrieved from Super Admin allowlist policy)
      let allowedCaps: string[] = [];
      if (this.capabilitiesService) {
        try {
          allowedCaps = await this.capabilitiesService.getAllowedCapabilityKeys();
        } catch (err: any) {
          this.logger.warn(`Could not fetch allowed capabilities: ${err.message}`);
        }
      }
      if (allowedCaps.length === 0) {
        allowedCaps = [
          'camera',
          'geolocator',
          'location',
          'local_auth',
          'biometrics',
        ];
      }
      const requiredCaps = requiredPerms;

      const allowedDomains = Array.isArray(cfg.allowedDomains)
        ? cfg.allowedDomains
        : typeof cfg.allowedDomains === 'string'
          ? cfg.allowedDomains.split(',')
          : [];

      // Archive in MinIO or Git repository at the locked commit (same as the build)
      const { integrationType, sourceStoragePath, repoUrl, commitSha, gitProvider } =
        scanSourceOf(cfg);
      const packageName = cfg.packageName || cfg.name || app.name;
      const packageVersion = cfg.packageVersion || cfg.version || '1.0.0';

      const useLocalScanner =
        process.env.USE_LOCAL_SECURITY_SCANNER === 'true' ||
        process.env.LOCAL_SECURITY_SCANNER === 'true';

      if (useLocalScanner) {
        this.logger.log(
          `Local Security Engine active (USE_LOCAL_SECURITY_SCANNER=true). Executing in-process scan for ${method} MiniApp ${id}...`,
        );
        this.localSecurityScannerService.scanMiniApp(id, method, {
          fallbackReason: 'Local Security Engine',
          securityChecks: app.securityChecks,
        });

        await this.notificationsService.createNotification(
          app.ownerId || '',
          'Local Security Scan Running',
          `Automated security audit running via Local Security Engine.`,
          'SCAN_STARTED',
          app.id,
        );

        return app;
      }

      this.logger.log(
        `Triggering universal Jenkins security scan for ${method} MiniApp ${id}...`,
      );

      const methodJobMap: Record<string, string> = {
        WEBVIEW: 'miniapp-validation-webview',
        FLUTTER_PACKAGE: 'miniapp-validation-flutter-package',
        NATIVE_SDK: 'miniapp-validation-native-sdk',
        DEEP_LINK: 'miniapp-validation-deep-link',
      };
      const targetJob = methodJobMap[method] || 'miniapp-validation';
      const prevBuild = await this.jenkinsService
        .getJobBuildStatus?.(targetJob)
        .catch(() => null);
      const previousBuildNumber = prevBuild?.available
        ? prevBuild.buildNumber
        : undefined;

      this.jenkinsService
        .triggerMiniAppValidation({
          miniAppId: id,
          integrationMethod: method,
          targetUrl: cfg.productionUrl || cfg.url,
          urlScheme: cfg.urlScheme,
          appStoreUrl: cfg.appStoreUrl,
          playStoreUrl: cfg.playStoreUrl,
          allowedDomains,
          allowLocal,
          packageName,
          version: packageVersion,
          integrationType,
          sourceStoragePath,
          repoUrl,
          commitSha,
          gitProvider,
          allowedCapabilities: allowedCaps,
          requiredCapabilities: requiredCaps,
          checks: app.securityChecks || getDefaultChecksForMethod(method),
          scanScope,
          isPrivateRepo: cfg.isPrivateRepo === true,
          gitAuthMethod:
            cfg.authMethod || (cfg.isPrivateRepo ? 'deploy_key' : 'none'),
          gitAccessToken: cfg.gitAccessToken || cfg.token || '',
          deployKey:
            cfg.deployKey ||
            (cfg.authMethod === 'deploy_key' ||
            (cfg.isPrivateRepo && !cfg.gitAccessToken)
              ? this.gitService.getDeployPrivateKey()
              : ''),
        })
        .then(async (res) => {
          if (!res?.success) {
            const reason =
              res?.message || 'Jenkins returned an unsuccessful status';
            this.logger.warn(
              `Jenkins unavailable (${reason}). Falling back to local security scanner for ${method}.`,
            );
            await this.localSecurityScannerService.scanMiniApp(id, method, {
              fallbackReason: reason,
              securityChecks: app.securityChecks,
            });
          } else {
            // Watchdog poller for Jenkins validation pipeline in case of Groovy/runner crash or abort
            this.monitorJenkinsValidation(id, method, previousBuildNumber);
          }
        })
        .catch(async (err) => {
          const reason = `Jenkins connection failed: ${err.message}`;
          this.logger.error(
            `Jenkins trigger error: ${err.message}. Falling back to local security scanner for ${method}.`,
          );
          await this.localSecurityScannerService.scanMiniApp(id, method, {
            fallbackReason: reason,
            securityChecks: app.securityChecks,
          });
        });

      await this.notificationsService.createNotification(
        app.ownerId || '',
        'Validation Running',
        `${app.name || 'MiniApp'} automated security scans initiated on Jenkins (${method}).`,
        'SCAN_STARTED',
        app.id,
      );
      if (logActivityFn) {
        await logActivityFn(
          id,
          'system',
          'VALIDATION',
          'Validation Running',
          `Automated ${method} validation pipeline triggered on Jenkins`,
          'VALIDATE_MINI_APP',
          app,
          await this.miniappRepository.findOne({ where: { id } }),
        );
      }
    }
  }

  async createPermissionProposal(
    app: MiniApp,
    permissionKey: string,
    permissionName?: string,
  ) {
    const cleanKey = permissionKey
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_]/g, '_');
    const [existing] =
      await this.capabilityProposalsService.findPendingByKey(cleanKey);
    if (existing) {
      return existing;
    }

    const proposal = await this.capabilityProposalsService.create({
      permissionKey: cleanKey,
      permissionName: permissionName || cleanKey,
      description: `Capability proposal for "${cleanKey}" requested by MiniApp "${app.name || app.appId}".`,
      miniApp: app,
      metadata: {
        miniAppName: app.name,
        miniAppId: app.appId || app.id,
        category: app.tagline,
        requestedSource: 'MINIAPP_REGISTRATION',
      },
    });

    await this.notificationsService.notifyAdmins(
      'New capability request',
      `MiniApp "${app.name || app.appId}" proposed a new capability: "${cleanKey}". It is waiting for your review.`,
      'PROPOSAL_CREATED',
      app.id,
      { proposalId: proposal.id, capabilityKey: cleanKey },
      { roles: ['SUPER_ADMIN'] },
    );

    return proposal;
  }

  /**
   * Watchdog poller for Jenkins validation pipelines (WebView, Flutter Package, Native SDK, Deep Link).
   * Detects early Jenkins crashes, Groovy compilation failures, or pipeline aborts.
   */
  private monitorJenkinsValidation(
    miniAppId: string,
    integrationMethod: string,
    previousBuildNumber?: number,
  ) {
    const methodJobMap: Record<string, string> = {
      WEBVIEW: 'miniapp-validation-webview',
      FLUTTER_PACKAGE: 'miniapp-validation-flutter-package',
      NATIVE_SDK: 'miniapp-validation-native-sdk',
      DEEP_LINK: 'miniapp-validation-deep-link',
    };
    const targetJob = methodJobMap[integrationMethod] || 'miniapp-validation';

    let polls = 0;
    // Real scanners (image pulls, the Trivy vulnerability database) need more than a few minutes
    const maxPolls = 300; // 300 * 3s = 15 minutes of scanning
    // Time Jenkins spends not starting the scan (queued, no executor, preparing
    // to shut down) does not count toward the 15 minutes; it is waited for up
    // to 2 hours instead of reported as a failed scan
    const maxWaitPolls = 2400; // 2 hours
    const queueCheckEvery = 20; // 1 minute
    // After Jenkins finishes, its last callback can take a moment to land
    const resultGracePolls = 10; // 30s
    let finishedPolls = 0;
    let activePolls = 0;
    let waitPolls = 0;
    let waitingReason: string | null = null;
    let queueState: JenkinsQueueView | undefined;
    let lastConsole = '';
    const interval = setInterval(async () => {
      polls++;
      try {
        if (!this.miniappRepository?.findOne) {
          clearInterval(interval);
          return;
        }
        const app = await this.miniappRepository.findOne({ where: { id: miniAppId } });
        if (app) await this.runs?.loadScanInProgress(app);
        const outOfTime = activePolls >= maxPolls || waitPolls >= maxWaitPolls;
        if (!app || app.validationStatus !== 'RUNNING' || outOfTime) {
          clearInterval(interval);
          if (app && app.validationStatus === 'RUNNING' && outOfTime) {
            await this.markValidationFailed(
              miniAppId,
              waitPolls >= maxWaitPolls && waitingReason
                ? `Jenkins did not start the scan within 2 hours. ${waitingReason} Scan again once Jenkins runs builds.`
                : finishedPolls > 0
                  ? this.lostResultMessage(lastConsole)
                  : 'Validation pipeline timed out after 15 minutes waiting for Jenkins CI.',
            );
          }
          return;
        }

        const jStatus = await this.jenkinsService.getJobBuildStatus(targetJob);

        // Has Jenkins started this scan at all? (its own build, matched by MINIAPP_ID)
        const ownBuild =
          jStatus.available &&
          jStatus.miniAppId === miniAppId &&
          !(
            previousBuildNumber !== undefined &&
            jStatus.buildNumber !== undefined &&
            jStatus.buildNumber <= previousBuildNumber
          )
            ? jStatus
            : undefined;
        if (!ownBuild?.building || waitingForExecutor(ownBuild.consoleText)) {
          if (polls === 1 || polls % queueCheckEvery === 0 || waitingReason) {
            queueState = await this.jenkinsService.getQueueState?.(
              targetJob,
              miniAppId,
            );
          }
        } else {
          queueState = undefined;
        }
        const reason = scanWaitReason({ build: ownBuild, jenkins: queueState });
        if (reason) {
          waitPolls++;
          if (reason !== waitingReason) {
            this.logger.warn(
              `Jenkins has not started the ${integrationMethod} scan for app ${miniAppId}: ${reason}`,
            );
            await this.markValidationWaiting(
              miniAppId,
              reason,
              waitingReason === null,
            );
            waitingReason = reason;
          }
          return;
        }
        if (waitingReason) {
          this.logger.log(
            `Jenkins started the ${integrationMethod} scan for app ${miniAppId}.`,
          );
          waitingReason = null;
        }
        activePolls++;
        // Ignore the stale previous build while the newly triggered build is still in the Jenkins queue
        if (
          jStatus.available &&
          previousBuildNumber !== undefined &&
          jStatus.buildNumber !== undefined &&
          jStatus.buildNumber <= previousBuildNumber
        ) {
          return;
        }
        // The job's last build may be another app's scan (or ours is still queued)
        if (jStatus.available && jStatus.miniAppId && jStatus.miniAppId !== miniAppId) return;

        // Advance live stages from Jenkins console log markers
        if (jStatus.available && jStatus.consoleText && app.validationStages) {
          const consoleText = jStatus.consoleText;
          const stages: Record<string, any> = { ...app.validationStages };
          let changed = false;

          const stageKeys = Object.keys(stages);
          for (let i = 0; i < stageKeys.length; i++) {
            const k = stageKeys[i];
            const stageNum = i + 1;
            const stageMarker = `[STAGE ${stageNum}]`;
            const nextMarker = `[STAGE ${stageNum + 1}]`;

            const hasStarted = consoleText.includes(stageMarker);
            const hasNext = consoleText.includes(nextMarker) || consoleText.includes('Finished:');

            if (hasNext && stages[k].status !== 'COMPLETED') {
              stages[k] = {
                ...stages[k],
                status: 'COMPLETED',
                details: `${stages[k].name || 'Security check'} passed and cleared on Jenkins CI.`,
                updatedAt: new Date().toISOString(),
              };
              changed = true;
            } else if (hasStarted && !hasNext && stages[k].status !== 'RUNNING') {
              stages[k] = {
                ...stages[k],
                status: 'RUNNING',
                details: `Executing security verification on Jenkins runner...`,
                updatedAt: new Date().toISOString(),
              };
              changed = true;
            }
          }

          if (changed) {
            app.validationStages = stages;
            await this.miniappRepository.save(app);
            await persistAppVersions(this.miniappRepository, app);
            await this.runs?.syncScan(app);
            this.notificationsService?.emitStageUpdate?.({
              miniAppId: app.id,
              stages: app.validationStages,
              validationStatus: 'RUNNING',
            });
          }
        }

        if (jStatus.available && !jStatus.building && jStatus.result !== 'FAILURE' && jStatus.result !== 'ABORTED') {
          // Finished without failing on Jenkins: if webhook arrived, it is already handled.
          // Otherwise, sync the successful Jenkins result instead of failing.
          finishedPolls++;
          lastConsole = jStatus.consoleText || '';
          if (finishedPolls >= resultGracePolls) {
            clearInterval(interval);
            if (/status:?\s*401\b/i.test(lastConsole)) {
              await this.markValidationFailed(miniAppId, this.lostResultMessage(lastConsole));
            } else {
              this.logger.log(`Jenkins scan for ${integrationMethod} app ${miniAppId} completed with SUCCESS on Jenkins CI. Finalizing pass.`);
              await this.markValidationPassed(miniAppId, integrationMethod, {
                ...jStatus,
                jobName: targetJob,
              });
            }
          }
          return;
        }
        if (jStatus.available && !jStatus.building) {
          clearInterval(interval);
          if (jStatus.result === 'FAILURE' || jStatus.result === 'ABORTED') {
            const errorLine =
              jStatus.consoleText
                ?.split('\n')
                .map((l) => l.trim())
                .filter(
                  (l) =>
                    l.includes('FAILURE') ||
                    l.includes('ERROR') ||
                    l.includes('Exception') ||
                    l.includes('failed') ||
                    l.includes('unexpected char'),
                )
                .slice(-3)
                .join(' | ') ||
              `Jenkins validation pipeline finished with ${jStatus.result || 'FAILURE'}.`;

            this.logger.warn(
              `Jenkins validation failure detected by watchdog for ${integrationMethod} app ${miniAppId}: ${errorLine}`,
            );
            await this.markValidationFailed(miniAppId, errorLine);
          }
        }
      } catch (err: any) {
        this.logger.debug(`Jenkins validation watchdog poll error: ${err.message}`);
      }
    }, 3000);
  }

  /**
   * The scan has not started on Jenkins: say why on the scan's stage (shown
   * live), and tell the owner and admins once. The scan keeps waiting.
   */
  private async markValidationWaiting(
    miniAppId: string,
    reason: string,
    notify: boolean,
  ) {
    const app = await this.miniappRepository.findOne({
      where: { id: miniAppId },
    });
    if (app) await this.runs?.loadScanInProgress(app);
    if (!app || app.validationStatus !== 'RUNNING') return;

    const stages: Record<string, any> = { ...(app.validationStages || {}) };
    const keys = Object.keys(stages);
    const current =
      keys.find((k) => stages[k]?.status === 'RUNNING') ||
      keys.find((k) => stages[k]?.status !== 'COMPLETED') ||
      keys[0];
    if (current) {
      stages[current] = {
        ...stages[current],
        details: `Waiting for Jenkins: ${reason}`,
        updatedAt: new Date().toISOString(),
      };
      app.validationStages = stages;
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
      await this.runs?.syncScan(app);
      this.notificationsService?.emitStageUpdate?.({
        miniAppId: app.id,
        stages: app.validationStages,
        validationStatus: 'RUNNING',
      });
    }

    if (notify && app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'Security Scan Waiting for Jenkins',
        `The security scan for "${app.name}" has not started yet. ${reason} ` +
          'It starts automatically; there is no need to submit or scan again.',
        'SCAN_DELAYED',
        app.id,
      );
    }
  }

  /** Why a finished Jenkins scan left no result, from its console. */
  private lostResultMessage(consoleText: string): string {
    if (/status:?\s*401\b/i.test(consoleText)) {
      return (
        'The scan finished on Jenkins, but the backend refused its results (HTTP 401: callback token). ' +
        'Check that RELEASE_CALLBACK_TOKEN is set on the backend and that the Jenkins job declares the ' +
        'CALLBACK_TOKEN parameter (run "pnpm sync:jenkins --prod"), then scan again.'
      );
    }
    return (
      'The scan finished on Jenkins, but its results never reached the backend. ' +
      'Check that Jenkins can reach CALLBACK_BASE_URL, then scan again.'
    );
  }

  /**
   * Transitions an active validation to FAILED if Jenkins pipeline crashed or failed.
   */
  private async markValidationFailed(miniAppId: string, errorMessage: string) {
    const app = await this.miniappRepository.findOne({ where: { id: miniAppId } });
    if (app) await this.runs?.loadScanInProgress(app);
    if (!app || app.validationStatus !== 'RUNNING') return;

    const backofficeBase = resolveBackofficeBaseUrl(
      process.env.BACKOFFICE_BASE_URL || process.env.WEBAPP_URL,
    );
    const detailsUrl = `${backofficeBase}/miniapps/${app.id}`;
    const diagnosis = buildFailureDiagnosis({
      stage: 'SCAN',
      appName: app.name || app.appId || 'MiniApp',
      version:
        (app.pendingRevision as any)?.version ||
        app.integrationConfig?.superAppTestVersion ||
        undefined,
      errorMessage,
      detailsUrl,
    });
    const friendlyDetails = `${diagnosis.title}: ${diagnosis.summary}`;

    const stages: Record<string, any> = { ...(app.validationStages || {}) };
    let hadRunning = false;
    for (const k of Object.keys(stages)) {
      if (stages[k]?.status === 'RUNNING') {
        stages[k] = {
          ...stages[k],
          status: 'FAILED',
          details: friendlyDetails,
          diagnosisCode: diagnosis.code,
          updatedAt: new Date().toISOString(),
        };
        hadRunning = true;
      }
    }
    if (!hadRunning && Object.keys(stages).length > 0) {
      const firstKey = Object.keys(stages)[0];
      stages[firstKey] = {
        ...stages[firstKey],
        status: 'FAILED',
        details: friendlyDetails,
        diagnosisCode: diagnosis.code,
        updatedAt: new Date().toISOString(),
      };
    }

    app.validationStatus = 'FAILED';
    app.validationStages = stages;
    app.validationReport = {
      score: 0,
      status: 'FAILED',
      method: app.integrationMethod || 'FLUTTER_PACKAGE',
      completedAt: new Date().toISOString(),
      findings: [
        {
          id: 'JENKINS_PIPELINE_ERROR',
          severity: 'CRITICAL',
          title: diagnosis.title,
          description: diagnosis.summary,
          recommendation: diagnosis.fixes.map((fix) => fix.text).join(' '),
          technicalDetails: diagnosis.technicalDetails,
          diagnosisCode: diagnosis.code,
        },
      ],
    };

    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    await this.runs?.syncScan(app);

    try {
      await upsertOperationalIssue(this.issueRepository, {
        miniAppId: app.id,
        type: OPERATIONAL_ISSUE_TYPES.scan,
        diagnosis,
        sourceKey: 'scan',
        version:
          (app.pendingRevision as any)?.version ||
          app.integrationConfig?.superAppTestVersion ||
          undefined,
        detailsUrl,
      });
    } catch (issueErr: any) {
      this.logger.warn(
        `Could not persist scan failure issue for ${app.id}: ${issueErr?.message || issueErr}`,
      );
    }

    this.notificationsService?.emitStageUpdate?.({
      miniAppId: app.id,
      stages: app.validationStages,
      validationStatus: 'FAILED',
    });

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        diagnosis.title,
        formatFailureMessage(diagnosis),
        'SCAN_FAILED',
        app.id,
        failureNotificationMetadata(diagnosis, {
          appName: app.name || app.appId,
          score: 0,
          issueType: OPERATIONAL_ISSUE_TYPES.scan,
          detailsUrl,
        }),
      );
    }

    const targetEmail =
      app.supportEmail || app.owner?.email || (app as any).ownerEmail;
    if (targetEmail) {
      try {
        await this.mailService.sendFailureDiagnosisEmail(
          targetEmail,
          app.name || app.appId || 'MiniApp',
          (app.pendingRevision as any)?.version ||
            app.integrationConfig?.superAppTestVersion ||
            '',
          diagnosis,
          detailsUrl,
        );
      } catch (mailErr: any) {
        this.logger.warn(
          `Could not send scan failure email for ${app.id}: ${mailErr?.message || mailErr}`,
        );
      }
    }
  }

  /**
   * Transitions an active validation to PASSED when Jenkins pipeline succeeded on CI runner.
   */
  private async markValidationPassed(
    miniAppId: string,
    integrationMethod: string,
    jStatus?: any,
  ) {
    const app = await this.miniappRepository.findOne({ where: { id: miniAppId } });
    if (app) await this.runs?.loadScanInProgress(app);
    if (!app || app.validationStatus !== 'RUNNING') return;

    const stages: Record<string, any> = { ...(app.validationStages || {}) };
    for (const k of Object.keys(stages)) {
      stages[k] = {
        ...stages[k],
        status: 'COMPLETED',
        details: `${stages[k].name || 'Security check'} verified and cleared on Jenkins CI.`,
        updatedAt: new Date().toISOString(),
      };
    }

    app.validationStatus = 'PASSED';
    app.validationStages = stages;
    app.validationReport = {
      score: 100,
      status: 'PASSED',
      method: integrationMethod,
      buildNumber: jStatus?.buildNumber,
      buildUrl: jStatus?.buildUrl,
      jobName: jStatus?.jobName,
      completedAt: new Date().toISOString(),
      findings: [],
      checks: Object.fromEntries(
        Object.keys(stages).map((k) => [k, { passed: true, details: stages[k].details }]),
      ),
    };

    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    await this.runs?.syncScan(app);

    try {
      await resolveOperationalIssues(
        this.issueRepository,
        app.id,
        [OPERATIONAL_ISSUE_TYPES.scan],
        'scan-passed',
      );
    } catch (issueErr: any) {
      this.logger.warn(
        `Could not resolve scan failure issues for ${app.id}: ${issueErr?.message || issueErr}`,
      );
    }

    this.notificationsService?.emitStageUpdate?.({
      miniAppId: app.id,
      stages: app.validationStages,
      validationStatus: 'PASSED',
    });

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'Security Validation Passed',
        `Automated security scan for "${app.name}" passed all security engines on Jenkins CI.`,
        'SCAN_PASSED',
        app.id,
        { score: 100 },
      );
    }
  }
}
