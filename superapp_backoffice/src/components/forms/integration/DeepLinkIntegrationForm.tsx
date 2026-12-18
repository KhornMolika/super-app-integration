'use client';

import React, { useState } from 'react';
import { Input, Label, Select } from '@/components/ui/inputs';
import { AlertCircle, CheckCircle2, ExternalLink, Info, Smartphone } from 'lucide-react';
import { AndroidIcon, AppleIcon } from '@/components/ui/Icons';

export interface DeepLinkIntegrationFormProps {
  formData: any;
  allErrors?: Record<string, string>;
  handleDeepLinkChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  isEditable?: boolean;
}

type PlatformTab = 'both' | 'android' | 'ios';

export default function DeepLinkIntegrationForm({
  formData,
  allErrors = {},
  handleDeepLinkChange,
  isEditable = true,
}: DeepLinkIntegrationFormProps) {
  const config = formData.integrationConfigDeepLink || {};
  const [platformTab, setPlatformTab] = useState<PlatformTab>('both');

  // Backend validation errors
  const schemeBackendError = allErrors['integrationConfigDeepLink.urlScheme'];
  const packageBackendError = allErrors['integrationConfigDeepLink.packageName'];
  const bundleBackendError = allErrors['integrationConfigDeepLink.bundleId'] || allErrors['integrationConfigDeepLink.iosBundleId'];
  const appStoreBackendError = allErrors['integrationConfigDeepLink.appStoreUrl'];
  const playStoreBackendError = allErrors['integrationConfigDeepLink.playStoreUrl'];
  const webFallbackBackendError = allErrors['integrationConfigDeepLink.webFallbackUrl'] || allErrors['integrationConfigDeepLink.fallbackUrl'];

  // Real-time scheme validation
  const scheme = (config.urlScheme || '').trim();
  const schemeFeedback = React.useMemo(() => {
    if (!scheme) {
      return { valid: false, error: 'URL scheme is required.' };
    }
    const cleanScheme = scheme.split(':')[0].toLowerCase();
    const reserved = ['http', 'https', 'file', 'javascript', 'data', 'about', 'vbscript', 'intent'];
    if (reserved.includes(cleanScheme)) {
      return {
        valid: false,
        error: `Scheme "${cleanScheme}" is a reserved protocol. Custom schemes must use a private protocol (e.g. myapp://).`,
      };
    }
    if (!/^[a-z][a-z0-9+.-]*$/i.test(cleanScheme)) {
      return {
        valid: false,
        error: `Scheme "${cleanScheme}" violates RFC 3986 (must start with a letter and contain only letters, numbers, +, -, .).`,
      };
    }
    if (!scheme.includes('://')) {
      return {
        valid: false,
        error: 'Scheme must include "://" (e.g. myapp://open or myapp://).',
      };
    }
    return { valid: true, error: null };
  }, [scheme]);

  // Real-time Play Store validation
  const playStoreUrl = (config.playStoreUrl || '').trim();
  const playStoreFeedback = React.useMemo(() => {
    if (!playStoreUrl) return { valid: true, error: null };
    if (!playStoreUrl.startsWith('https://')) {
      return { valid: false, error: 'Store link must enforce secure HTTPS transport (https://).' };
    }
    return { valid: true, error: null };
  }, [playStoreUrl]);

  // Real-time App Store validation
  const appStoreUrl = (config.appStoreUrl || '').trim();
  const appStoreFeedback = React.useMemo(() => {
    if (!appStoreUrl) return { valid: true, error: null };
    if (!appStoreUrl.startsWith('https://')) {
      return { valid: false, error: 'Store link must enforce secure HTTPS transport (https://).' };
    }
    return { valid: true, error: null };
  }, [appStoreUrl]);

  // Real-time Web Fallback validation
  const webFallbackUrl = (config.webFallbackUrl || config.fallbackUrl || '').trim();
  const webFallbackFeedback = React.useMemo(() => {
    if (!webFallbackUrl) return { valid: true, error: null };
    if (!webFallbackUrl.startsWith('https://')) {
      return { valid: false, error: 'Web fallback link must enforce secure HTTPS transport (https://).' };
    }
    return { valid: true, error: null };
  }, [webFallbackUrl]);

  // Real-time Package Name & Bundle ID validation
  const packageName = (config.packageName || '').trim();
  const packageFeedback = React.useMemo(() => {
    if (!packageName) return { valid: true, error: null };
    if (!/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/.test(packageName)) {
      return {
        valid: false,
        error: 'Android Package Name must be a valid dotted identifier (e.g. com.example.myapp).',
      };
    }
    return { valid: true, error: null };
  }, [packageName]);

  const bundleId = (config.bundleId || config.iosBundleId || '').trim();
  const bundleFeedback = React.useMemo(() => {
    if (!bundleId) return { valid: true, error: null };
    if (!/^[a-zA-Z0-9.-]+$/.test(bundleId)) {
      return {
        valid: false,
        error: 'iOS Bundle Identifier contains invalid characters (must use alphanumeric, dots or dashes).',
      };
    }
    return { valid: true, error: null };
  }, [bundleId]);

  const effectiveSchemeError = schemeBackendError || (scheme ? schemeFeedback.error : null);
  const effectivePackageError = packageBackendError || packageFeedback.error;
  const effectiveBundleError = bundleBackendError || bundleFeedback.error;
  const effectivePlayStoreError = playStoreBackendError || playStoreFeedback.error;
  const effectiveAppStoreError = appStoreBackendError || appStoreFeedback.error;
  const effectiveWebFallbackError = webFallbackBackendError || webFallbackFeedback.error;

  return (
    <div className="space-y-6">
      {/* 1. Core Scheme Field */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="dl-scheme" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Link that opens your app {isEditable && <span className="text-rose-500">*</span>}
          </Label>
          {scheme && schemeFeedback.valid && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Valid scheme
            </span>
          )}
        </div>
        <Input
          id="dl-scheme"
          name="urlScheme"
          disabled={!isEditable}
          value={config.urlScheme || ''}
          onChange={handleDeepLinkChange}
          placeholder="myapp://open or cambodia-tax://open"
          className={
            effectiveSchemeError
              ? 'border-rose-500 dark:border-rose-600 focus:border-rose-500 focus:ring-rose-500/20'
              : scheme && schemeFeedback.valid
              ? 'border-emerald-500'
              : ''
          }
        />
        {effectiveSchemeError ? (
          <p className="flex items-center gap-1.5 mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {effectiveSchemeError}
          </p>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            RFC 3986 custom URI scheme format (e.g. <code className="text-slate-700 dark:text-slate-200 font-mono">myapp://open</code>).
            Reserved system schemes (<code className="font-mono">http</code>, <code className="font-mono">https</code>, <code className="font-mono">file</code>) are not allowed.
          </p>
        )}
      </div>

      {/* 2. Platform Selection Tabs */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-slate-500" />
              Platform Store Fallbacks
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure where to redirect users if your external app is not yet installed.
            </p>
          </div>
          <div className="w-full sm:w-64 shrink-0">
            <Select
              aria-label="Platform Store Fallbacks"
              value={platformTab}
              onChange={(e) => setPlatformTab(e.target.value as PlatformTab)}
              disabled={!isEditable}
            >
              <option value="both">Both Platforms (Android &amp; iOS)</option>
              <option value="android">Android Only</option>
              <option value="ios">iOS Only</option>
            </Select>
          </div>
        </div>

        {/* Platform Grid — flat hairline sections, no heavy nested boxes */}
        <div className={`grid grid-cols-1 ${platformTab === 'both' ? 'md:grid-cols-2 md:divide-x' : ''} divide-y md:divide-y-0 divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800 pt-4`}>
          {/* Android Section */}
          {(platformTab === 'both' || platformTab === 'android') && (
            <div className={`space-y-4 ${platformTab === 'both' ? 'pb-4 md:pb-0 md:pr-6' : ''}`}>
              <div className="flex items-center gap-2">
                <AndroidIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Android
                </span>
              </div>

              <div>
                <Label htmlFor="dl-package" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Package Name <span className="text-xs font-normal text-slate-400">Optional</span>
                </Label>
                <Input
                  id="dl-package"
                  name="packageName"
                  disabled={!isEditable}
                  value={config.packageName || ''}
                  onChange={handleDeepLinkChange}
                  placeholder="com.example.myapp"
                  className={effectivePackageError ? 'border-rose-500 dark:border-rose-600 focus:border-rose-500 focus:ring-rose-500/20' : ''}
                />
                {effectivePackageError && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {effectivePackageError}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="dl-playstore" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Google Play Store URL <span className="text-xs font-normal text-slate-400">Optional</span>
                </Label>
                <Input
                  id="dl-playstore"
                  name="playStoreUrl"
                  disabled={!isEditable}
                  value={config.playStoreUrl || ''}
                  onChange={handleDeepLinkChange}
                  type="url"
                  placeholder="https://play.google.com/store/apps/details?id=..."
                  className={effectivePlayStoreError ? 'border-rose-500 dark:border-rose-600 focus:border-rose-500 focus:ring-rose-500/20' : ''}
                />
                {effectivePlayStoreError && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {effectivePlayStoreError}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* iOS Section */}
          {(platformTab === 'both' || platformTab === 'ios') && (
            <div className={`space-y-4 ${platformTab === 'both' ? 'pt-4 md:pt-0 md:pl-6' : ''}`}>
              <div className="flex items-center gap-2">
                <AppleIcon className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  iOS
                </span>
              </div>

              <div>
                <Label htmlFor="dl-bundleid" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Bundle ID <span className="text-xs font-normal text-slate-400">Optional</span>
                </Label>
                <Input
                  id="dl-bundleid"
                  name="bundleId"
                  disabled={!isEditable}
                  value={config.bundleId || config.iosBundleId || ''}
                  onChange={handleDeepLinkChange}
                  placeholder="kh.gov.tax.etax"
                  className={effectiveBundleError ? 'border-rose-500 dark:border-rose-600 focus:border-rose-500 focus:ring-rose-500/20' : ''}
                />
                {effectiveBundleError && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {effectiveBundleError}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="dl-appstore" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Apple App Store URL <span className="text-xs font-normal text-slate-400">Optional</span>
                </Label>
                <Input
                  id="dl-appstore"
                  name="appStoreUrl"
                  disabled={!isEditable}
                  value={config.appStoreUrl || ''}
                  onChange={handleDeepLinkChange}
                  type="url"
                  placeholder="https://apps.apple.com/app/id123456789"
                  className={effectiveAppStoreError ? 'border-rose-500 dark:border-rose-600 focus:border-rose-500 focus:ring-rose-500/20' : ''}
                />
                {effectiveAppStoreError && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {effectiveAppStoreError}
                  </p>
                )}
              </div>

              {config.appStoreUrl && config.appStoreUrl.includes('play.google.com') && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    This link points to Google Play. Use an <code className="font-mono">apps.apple.com</code> link here.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Universal Web Fallback */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <Label htmlFor="dl-webfallback" className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            Web Fallback URL <span className="text-xs font-normal text-slate-400">Optional</span>
          </Label>
          <Input
            id="dl-webfallback"
            name="webFallbackUrl"
            disabled={!isEditable}
            value={config.webFallbackUrl || config.fallbackUrl || ''}
            onChange={handleDeepLinkChange}
            type="url"
            placeholder="https://tax.gov.kh/app"
            className={effectiveWebFallbackError ? 'border-rose-500 dark:border-rose-600 focus:border-rose-500 focus:ring-rose-500/20' : ''}
          />
          {effectiveWebFallbackError && (
            <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {effectiveWebFallbackError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
