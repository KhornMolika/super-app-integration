/**
 * Which mini app fields are edited where. Mirror of the backend's
 * superapp_backend/src/miniapps/miniapp-field-registry.ts (a separate
 * repository, so the lists are copied). The backend is the authority:
 * PATCH /mini-apps/:id/info refuses any field that is not listing info, so a
 * difference here can only show up as an error, never as an unreviewed change.
 *
 * - Locked: shown, never edited (App ID and slug come from the name at
 *   registration and stay the same when the app is renamed).
 * - Info (Edit info page): live on save, no review.
 * - Environment (Update environment page): starts a new version on a live app.
 */

export const LOCKED_FIELDS = ['appId', 'slug', 'organizationId', 'integrationMethod'] as const;

export const INFO_FIELDS = [
  'name',
  'shortDescription',
  'fullDescription',
  'logo',
  'supportEmail',
  'teamTelegramChatId',
  'termsUrl',
  'termsDescription',
  'privacyPolicyUrl',
  'privacyPolicyDescription',
] as const;
export type InfoField = (typeof INFO_FIELDS)[number];

export type IntegrationMethodKey = 'WEBVIEW' | 'FLUTTER_PACKAGE' | 'NATIVE_SDK' | 'DEEP_LINK';

export interface EnvironmentFieldDef {
  key: string;
  label: string;
}

/** Runtime fields per method, as they appear in the change summary. */
export const ENVIRONMENT_FIELDS: Record<IntegrationMethodKey, EnvironmentFieldDef[]> = {
  WEBVIEW: [
    { key: 'productionUrl', label: 'Production URL' },
    { key: 'stagingUrl', label: 'Staging URL' },
    { key: 'allowedDomains', label: 'Allowed domains' },
    { key: 'verificationToken', label: 'Verification token' },
    { key: 'bridgeApiVersion', label: 'Bridge API version' },
  ],
  FLUTTER_PACKAGE: [
    { key: 'sourceType', label: 'Source' },
    { key: 'gitUrl', label: 'Repository URL' },
    { key: 'gitBranch', label: 'Branch' },
    { key: 'gitTag', label: 'Tag' },
    { key: 'commitSha', label: 'Commit' },
    { key: 'gitPath', label: 'Package path' },
    { key: 'authMethod', label: 'Repository access' },
    { key: 'packageName', label: 'Package name' },
    { key: 'versionConstraint', label: 'Version' },
    { key: 'archiveFilename', label: 'Archive' },
    { key: 'archiveChecksum', label: 'Archive checksum' },
    { key: 'entryPoint', label: 'Entry point' },
  ],
  NATIVE_SDK: [
    { key: 'androidArtifactFilename', label: 'Android library (AAR)' },
    { key: 'androidMavenGroupId', label: 'Maven group' },
    { key: 'androidMavenArtifactId', label: 'Maven artifact' },
    { key: 'androidMavenVersion', label: 'Maven version' },
    { key: 'androidPackageName', label: 'Android package' },
    { key: 'androidObjectName', label: 'Bridge class' },
    { key: 'androidMinSdkVersion', label: 'Min Android SDK' },
    { key: 'iosArtifactFilename', label: 'iOS framework' },
    { key: 'iosModuleName', label: 'iOS module' },
    { key: 'iosTypeName', label: 'iOS type' },
  ],
  DEEP_LINK: [
    { key: 'urlScheme', label: 'URL scheme' },
    { key: 'packageName', label: 'Android package' },
    { key: 'iosBundleId', label: 'iOS bundle ID' },
    { key: 'playStoreUrl', label: 'Google Play URL' },
    { key: 'appStoreUrl', label: 'App Store URL' },
    { key: 'webFallbackUrl', label: 'Web fallback URL' },
  ],
};

/** Methods that are compiled into the Super App: a new version needs a test build. */
export const COMPILED_METHODS: IntegrationMethodKey[] = ['FLUTTER_PACKAGE', 'NATIVE_SDK'];

const CONFIG_FIELD_OF: Record<IntegrationMethodKey, string> = {
  WEBVIEW: 'integrationConfigWebView',
  FLUTTER_PACKAGE: 'integrationConfigFlutter',
  NATIVE_SDK: 'integrationConfigNativeSdk',
  DEEP_LINK: 'integrationConfigDeepLink',
};

const AUDIENCE_LABEL: Record<string, string> = {
  PUBLIC: 'Public',
  ALL_FSA_STAFF: 'All FSA staff',
  ORGANIZATION_ONLY: 'Own organization only',
};

const show = (v: unknown): string => {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean).join(', ');
  return String(v).trim();
};
const comparable = (key: string, v: unknown): string => {
  if (key === 'allowedDomains') {
    const list = Array.isArray(v) ? v : String(v ?? '').split(',');
    return list.map((x) => String(x).trim()).filter(Boolean).sort().join(',');
  }
  return show(v);
};

export interface EnvironmentChange {
  label: string;
  from: string;
  to: string;
}

/** The environment changes between the loaded app and the edited form, for the summary. */
export function environmentChanges(live: any, draft: any): EnvironmentChange[] {
  if (!live || !draft) return [];
  const method = String(draft.integrationMethod || live.integrationMethod || '').toUpperCase() as IntegrationMethodKey;
  const changes: EnvironmentChange[] = [];
  const cfgKey = CONFIG_FIELD_OF[method];
  if (cfgKey) {
    const a = live[cfgKey] || {};
    const b = draft[cfgKey] || {};
    for (const f of ENVIRONMENT_FIELDS[method]) {
      if (comparable(f.key, a[f.key]) !== comparable(f.key, b[f.key])) {
        changes.push({ label: f.label, from: show(a[f.key]) || 'none', to: show(b[f.key]) || 'none' });
      }
    }
  }
  const types = (list: any) =>
    (Array.isArray(list) ? list : []).map((p: any) => (typeof p === 'string' ? p : p?.type)).filter(Boolean) as string[];
  const before = new Set(types(live.permissions));
  const after = new Set(types(draft.permissions));
  const added = [...after].filter((t) => !before.has(t));
  const removed = [...before].filter((t) => !after.has(t));
  if (added.length || removed.length) {
    changes.push({
      label: 'Capabilities',
      from: removed.length ? `- ${removed.join(', ')}` : '',
      to: added.length ? `+ ${added.join(', ')}` : '',
    });
  }
  const widget = (w: any) => (w && w.widgetClass ? String(w.widgetClass) : '');
  if (widget(live.homeWidget) !== widget(draft.homeWidget)) {
    changes.push({ label: 'Home widget', from: widget(live.homeWidget) || 'none', to: widget(draft.homeWidget) || 'none' });
  }
  const audience = (v: any) => String(v || 'PUBLIC').toUpperCase();
  if (audience(live.targetAudience) !== audience(draft.targetAudience)) {
    changes.push({
      label: 'Audience',
      from: AUDIENCE_LABEL[audience(live.targetAudience)] || audience(live.targetAudience),
      to: AUDIENCE_LABEL[audience(draft.targetAudience)] || audience(draft.targetAudience),
    });
  }
  return changes;
}
