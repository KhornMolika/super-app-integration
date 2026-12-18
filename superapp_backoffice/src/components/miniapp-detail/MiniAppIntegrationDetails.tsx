'use client';

import React from 'react';
import { Code2, LayoutGrid } from 'lucide-react';
import { HOME_WIDGET_FIELD, IntegrationMethod } from '@/types/miniapp.types';
import {
  CopyableValue,
  DetailChip,
  DetailField,
  DetailGrid,
  DetailSection,
  LinkValue,
  MaskedValue,
  formatDateTime,
} from './MiniAppDetailFields';
import type { MiniAppDetailFormData } from './types';

const METHOD_LABELS: Record<string, string> = {
  WEBVIEW: 'WebView',
  FLUTTER_PACKAGE: 'Flutter package',
  NATIVE_SDK: 'Native SDK',
  DEEP_LINK: 'Deep link',
};

const PLATFORM_LABELS: Record<string, string> = {
  both: 'Android and iOS',
  android: 'Android',
  ios: 'iOS',
};

const AUTH_LABELS: Record<string, string> = {
  deploy_key: 'Deploy key',
  token: 'Access token',
  none: 'None',
};

function pick(...values: unknown[]): string {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

function formatBytes(value: unknown): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(
    bytes / 1024,
  )} KB`;
}

function normalizeUrl(value: unknown): string {
  const text = pick(value);
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  if (text.includes('.')) return `https://${text}`;
  return text;
}

function MethodDetails({
  method,
  data,
}: {
  method: string;
  data: any;
}) {
  if (method === 'WEBVIEW') {
    const config =
      data.integrationConfigWebView ||
      (method === 'WEBVIEW' ? data.integrationConfig : {}) ||
      {};
    const domainsRaw = config.allowedDomains;
    const domains = Array.isArray(domainsRaw)
      ? domainsRaw.join(', ')
      : pick(domainsRaw);
    const verified = Boolean(data.isDomainVerified || config.isDomainVerified);
    const verifiedAt = pick(data.domainVerifiedAt, config.domainVerifiedAt);

    return (
      <DetailGrid>
        <DetailField label="App URL" fullWidth>
          {config.productionUrl ? (
            <LinkValue href={normalizeUrl(config.productionUrl)} />
          ) : undefined}
        </DetailField>
        <DetailField label="Staging URL" fullWidth>
          {config.stagingUrl ? <LinkValue href={normalizeUrl(config.stagingUrl)} /> : undefined}
        </DetailField>
        <DetailField label="Other domains it can open" fullWidth value={domains} mono />
        <DetailField label="Verification token">
          <MaskedValue value={pick(config.verificationToken, data.verificationToken)} />
        </DetailField>
        <DetailField label="Bridge API version" value={pick(config.bridgeApiVersion)} mono />
        <DetailField label="Domain verification">
          <DetailChip tone={verified ? 'success' : 'warning'}>
            {verified ? 'Verified' : 'Not verified'}
          </DetailChip>
        </DetailField>
        {verified && verifiedAt ? (
          <DetailField label="Verified at" value={formatDateTime(verifiedAt)} />
        ) : null}
      </DetailGrid>
    );
  }

  if (method === 'FLUTTER_PACKAGE') {
    const config =
      data.integrationConfigFlutter ||
      (method === 'FLUTTER_PACKAGE' ? data.integrationConfig : {}) ||
      {};
    const sourceType = pick(config.sourceType).toUpperCase();
    const isGit =
      sourceType === 'GIT' ||
      (!sourceType && Boolean(config.gitUrl || config.repoUrl));
    const repositoryUrl = pick(config.gitUrl, config.repoUrl);
    const folder = pick(config.gitPath, config.packagePath, config.path);
    const branch = pick(config.gitBranch);
    const tag = pick(config.gitTag);
    const commit = pick(config.commitSha, config.ref);
    const isPrivate = Boolean(config.isPrivateRepo);
    const auth = AUTH_LABELS[pick(config.authMethod).toLowerCase()] || pick(config.authMethod);
    const access = isPrivate ? `Private${auth ? ` · ${auth}` : ''}` : 'Public';
    const archiveFilename = pick(
      config.archiveFilename,
      config.packageArtifactFilename,
      config.archive?.filename,
    );
    const archiveChecksum = pick(config.archiveChecksum, config.packageChecksum, config.archive?.sha256);
    const archiveSize = formatBytes(pick(config.archiveSize, config.archive?.size));
    const packageName = pick(config.packageName);
    const version = pick(config.versionConstraint, config.packageVersion, config.version);
    const entryPoint = pick(config.entryPoint);

    return (
      <div className="space-y-6">
        <DetailGrid>
          <DetailField
            label="Source"
            value={isGit || sourceType === 'GIT' ? 'Git repository' : 'Package archive'}
          />
          <DetailField
            label="Package name"
            value={packageName ? <CopyableValue value={packageName} /> : undefined}
          />
          <DetailField label="Version" value={version} mono />
          <DetailField label="Entry widget class" value={entryPoint} mono />
          <DetailField
            label="Archive checksum"
            fullWidth
            value={archiveChecksum ? <CopyableValue value={archiveChecksum} /> : undefined}
          />
        </DetailGrid>

        {isGit ? (
          <div className="border-t border-slate-200/70 pt-5 dark:border-slate-800">
            <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Git repository
            </h4>
            <DetailGrid className="mt-3">
              <DetailField label="Repository URL" fullWidth>
                {repositoryUrl ? (
                  <LinkValue href={normalizeUrl(repositoryUrl)} />
                ) : undefined}
              </DetailField>
              <DetailField label="Folder" value={folder} mono />
              <DetailField label="Repository access" value={access} />
              <DetailField label="Branch" value={branch} mono />
              <DetailField label="Tag" value={tag} mono />
              <DetailField label="Commit">
                {commit ? <CopyableValue value={commit} /> : undefined}
              </DetailField>
            </DetailGrid>
          </div>
        ) : (
          <div className="border-t border-slate-200/70 pt-5 dark:border-slate-800">
            <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Package archive
            </h4>
            <DetailGrid className="mt-3">
              <DetailField label="Archive file" value={archiveFilename} mono />
              <DetailField label="Archive size" value={archiveSize} />
            </DetailGrid>
          </div>
        )}
      </div>
    );
  }

  if (method === 'NATIVE_SDK') {
    const config =
      data.integrationConfigNativeSdk ||
      (method === 'NATIVE_SDK' ? data.integrationConfig : {}) ||
      {};
    const hasAndroid = Boolean(
      pick(
        config.androidArtifactFilename,
        config.androidPackageName,
        config.androidMavenGroupId,
        config.androidStoragePath,
      ),
    );
    const hasIos = Boolean(
      pick(
        config.iosArtifactFilename,
        config.iosModuleName,
        config.iosTypeName,
        config.iosStoragePath,
      ),
    );
    const platform =
      pick(config.targetPlatform) ||
      (hasAndroid && !hasIos ? 'android' : hasIos && !hasAndroid ? 'ios' : 'both');
    const maven = [
      pick(config.androidMavenGroupId),
      pick(config.androidMavenArtifactId),
      pick(config.androidMavenVersion),
    ]
      .filter(Boolean)
      .join(':');

    return (
      <div className="space-y-6">
        <DetailGrid>
          <DetailField label="Target platform" value={PLATFORM_LABELS[platform] || platform} />
        </DetailGrid>

        {(platform === 'both' || platform === 'android') && (
          <div className="border-t border-slate-200/70 pt-5 dark:border-slate-800">
            <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Android SDK
            </h4>
            <DetailGrid className="mt-3">
              <DetailField label="Artifact file" value={pick(config.androidArtifactFilename)} mono />
              <DetailField label="Package" value={pick(config.androidPackageName)} mono />
              <DetailField label="Entry class" value={pick(config.androidObjectName)} mono />
              <DetailField label="Min SDK" value={pick(config.androidMinSdkVersion)} />
              <DetailField label="Maven coordinate" value={maven} mono fullWidth />
            </DetailGrid>
          </div>
        )}

        {(platform === 'both' || platform === 'ios') && (
          <div className="border-t border-slate-200/70 pt-5 dark:border-slate-800">
            <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">iOS SDK</h4>
            <DetailGrid className="mt-3">
              <DetailField label="Artifact file" value={pick(config.iosArtifactFilename)} mono />
              <DetailField label="Module" value={pick(config.iosModuleName)} mono />
              <DetailField label="Entry class" value={pick(config.iosTypeName)} mono />
              <DetailField label="Version" value={pick(config.iosVersion)} mono />
            </DetailGrid>
          </div>
        )}
      </div>
    );
  }

  if (method === 'DEEP_LINK') {
    const config =
      data.integrationConfigDeepLink ||
      (method === 'DEEP_LINK' ? data.integrationConfig : {}) ||
      {};
    const bundleId = pick(config.bundleId, config.iosBundleId);
    const fallback = pick(config.webFallbackUrl, config.fallbackUrl);

    return (
      <DetailGrid>
        <DetailField label="Link that opens your app" value={pick(config.urlScheme)} mono />
        <DetailField label="Android package name" value={pick(config.packageName)} mono />
        <DetailField label="iOS Bundle ID" value={bundleId} mono />
        <DetailField label="Google Play Store URL" fullWidth>
          {config.playStoreUrl ? <LinkValue href={normalizeUrl(config.playStoreUrl)} /> : undefined}
        </DetailField>
        <DetailField label="Apple App Store URL" fullWidth>
          {config.appStoreUrl ? <LinkValue href={normalizeUrl(config.appStoreUrl)} /> : undefined}
        </DetailField>
        <DetailField label="Web Fallback URL" fullWidth>
          {fallback ? <LinkValue href={normalizeUrl(fallback)} /> : undefined}
        </DetailField>
      </DetailGrid>
    );
  }

  return null;
}

export function MiniAppIntegrationDetails({ formData }: { formData: MiniAppDetailFormData }) {
  const data = formData as any;
  const method = pick(data.integrationMethod, 'WEBVIEW').toUpperCase();
  const methodLabel = METHOD_LABELS[method] || method;
  const widget = data.homeWidget;
  const hasWidget = widget !== null && widget !== undefined;
  const widgetField = HOME_WIDGET_FIELD[method as IntegrationMethod];
  const widgetValue =
    hasWidget && widgetField ? pick(widget?.[widgetField.key]) : '';
  const widgetIsLink = widgetField?.key === 'url';

  return (
    <div className="space-y-6">
      <DetailSection title="Runtime" icon={<Code2 className="h-4 w-4" />}>
        <DetailGrid>
          <DetailField label="Integration method" value={methodLabel} />
        </DetailGrid>
        <div className="mt-5 border-t border-slate-200/70 pt-5 dark:border-slate-800">
          <MethodDetails method={method} data={data} />
        </div>
      </DetailSection>

      <DetailSection title="Home widget" icon={<LayoutGrid className="h-4 w-4" />}>
        <DetailGrid>
          <DetailField label="Has Home widget">
            <DetailChip tone={hasWidget ? 'success' : 'neutral'}>
              {hasWidget ? 'Yes' : 'No'}
            </DetailChip>
          </DetailField>
          {hasWidget && widgetField ? (
            <DetailField label={widgetField.label}>
              {widgetValue ? (
                widgetIsLink ? (
                  <LinkValue href={normalizeUrl(widgetValue)} />
                ) : (
                  <CopyableValue value={widgetValue} />
                )
              ) : undefined}
            </DetailField>
          ) : null}
        </DetailGrid>
      </DetailSection>
    </div>
  );
}

export default MiniAppIntegrationDetails;
