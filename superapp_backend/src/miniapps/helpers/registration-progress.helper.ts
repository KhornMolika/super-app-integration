export type RegistrationStepState =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'NEEDS_ATTENTION';

export interface StructuredStepError {
  step: number;
  field: string;
  message: string;
}

export interface StepValidationSummary {
  step: number;
  key: 'method' | 'setup' | 'capabilities' | 'profile' | 'review';
  title: string;
  state: RegistrationStepState;
  errors: Array<{ field: string; message: string }>;
}

export interface RegistrationStateResponse {
  id: string;
  lifecycleStatus: string;
  integrationMethod: string;
  registrationStep: number;
  registrationProgress: number;
  canSubmit: boolean;
  stepValidation: StepValidationSummary[];
  errors: StructuredStepError[];
}

function mapFieldToStepKey(
  field: string,
  method: string,
): 'method' | 'setup' | 'capabilities' | 'profile' {
  if (field === 'integrationMethod') return 'method';
  if (
    field.startsWith('integrationConfig') ||
    field === 'isDomainVerified' ||
    field === 'productionUrl' ||
    field === 'packageName' ||
    field === 'urlScheme'
  ) {
    return 'setup';
  }
  if (
    method !== 'DEEP_LINK' &&
    (field.startsWith('capabilities') || field.startsWith('permissions'))
  ) {
    return 'capabilities';
  }
  return 'profile';
}

export function collectRegistrationFieldErrors(
  app: Record<string, any>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const method = String(app.integrationMethod || '');
  const cfg = app.integrationConfig || {};

  if (!method) {
    errors.integrationMethod = 'Integration method is required.';
  } else if (method === 'WEBVIEW') {
    if (!cfg.productionUrl || !String(cfg.productionUrl).startsWith('http')) {
      errors['integrationConfigWebView.productionUrl'] =
        'Production HTTPS URL is required.';
    }
    if (!app.isDomainVerified && !cfg.isDomainVerified) {
      errors.isDomainVerified =
        'Domain ownership must be verified via /.well-known/superapp-miniapp-association.json.';
    }
  } else if (method === 'FLUTTER_PACKAGE') {
    if (cfg.sourceType === 'GIT') {
      if (!cfg.gitUrl) {
        errors['integrationConfigFlutter.gitUrl'] = 'Git repository URL is required.';
      }
      if (!cfg.gitBranch && !cfg.gitTag) {
        errors['integrationConfigFlutter.gitBranch'] = 'Git branch or tag is required.';
      }
    } else if (!cfg.packageName) {
      errors['integrationConfigFlutter.packageName'] =
        'Flutter package name is required.';
    }
  } else if (method === 'NATIVE_SDK') {
    const hasAndroid = Boolean(
      cfg.androidPackageName || cfg.androidNexusMavenUrl || cfg.androidMinioKey,
    );
    const hasIos = Boolean(
      cfg.iosModuleName || cfg.iosNexusZipUrl || cfg.iosMinioKey,
    );
    if (!hasAndroid && !hasIos) {
      errors['integrationConfigNativeSdk.androidPackageName'] =
        'Configure at least one Android (.aar) or iOS (.xcframework) SDK.';
    }
    if (hasAndroid && !String(cfg.androidObjectName || '').trim()) {
      errors['integrationConfigNativeSdk.androidObjectName'] =
        'Android entry object class (androidObjectName) is required.';
    }
    if (hasIos && !String(cfg.iosTypeName || '').trim()) {
      errors['integrationConfigNativeSdk.iosTypeName'] =
        'iOS entry type name (iosTypeName) is required.';
    }
  } else if (method === 'DEEP_LINK') {
    const scheme = String(cfg.urlScheme || '').trim();
    if (!scheme) {
      errors['integrationConfigDeepLink.urlScheme'] =
        'Custom URI scheme is required.';
    } else if (/^(https?|file|javascript):/i.test(scheme)) {
      errors['integrationConfigDeepLink.urlScheme'] =
        'http, https, file, and javascript schemes are prohibited.';
    }
  }

  if (!String(app.name || '').trim()) {
    errors.name = 'MiniApp name is required.';
  }
  if (!String(app.appId || '').trim()) {
    errors.appId = 'MiniApp appId is required.';
  }
  const termsUrl = app.legal?.termsUrl || app.termsUrl;
  const termsDesc = app.legal?.termsDescription || app.termsDescription;
  if (!String(termsUrl || '').trim() && !String(termsDesc || '').trim()) {
    errors.termsUrl = 'Terms of Service URL or hosted text is required.';
  }
  const privacyUrl = app.legal?.privacyPolicyUrl || app.privacyPolicyUrl;
  const privacyDesc =
    app.legal?.privacyPolicyDescription || app.privacyPolicyDescription;
  if (!String(privacyUrl || '').trim() && !String(privacyDesc || '').trim()) {
    errors.privacyPolicyUrl = 'Privacy Policy URL or hosted text is required.';
  }

  return errors;
}

export function computeRegistrationState(
  app: Record<string, any>,
  validationErrors?: Record<string, string>,
): RegistrationStateResponse {
  const effectiveErrors = validationErrors ?? collectRegistrationFieldErrors(app);
  const method = String(app.integrationMethod || 'WEBVIEW');
  const isDeepLink = method === 'DEEP_LINK';

  const defs: Array<{
    key: 'method' | 'setup' | 'capabilities' | 'profile' | 'review';
    title: string;
  }> = [
    { key: 'method', title: 'Integration Method' },
    { key: 'setup', title: 'Integration Setup' },
    ...(isDeepLink
      ? []
      : [{ key: 'capabilities' as const, title: 'Capabilities & Security' }]),
    { key: 'profile', title: 'App Profile & Legal' },
    { key: 'review', title: 'Review & Submit' },
  ];

  const stepNumByKey = new Map<string, number>();
  defs.forEach((d, idx) => stepNumByKey.set(d.key, idx + 1));

  const groupedErrors: Record<string, Array<{ field: string; message: string }>> =
    {
      method: [],
      setup: [],
      capabilities: [],
      profile: [],
      review: [],
    };
  const flatErrors: StructuredStepError[] = [];

  for (const [field, message] of Object.entries(effectiveErrors)) {
    const key = mapFieldToStepKey(field, method);
    const step = stepNumByKey.get(key) ?? 1;
    groupedErrors[key].push({ field, message });
    flatErrors.push({ step, field, message });
  }

  const cfg = app.integrationConfig || {};
  const setupTouched = Boolean(
    cfg.productionUrl ||
      cfg.packageName ||
      cfg.gitUrl ||
      cfg.androidPackageName ||
      cfg.iosModuleName ||
      cfg.urlScheme,
  );
  const profileTouched = Boolean(
    app.name || app.appId || app.termsUrl || app.privacyPolicyUrl,
  );
  const caps = Array.isArray(app.capabilities)
    ? app.capabilities
    : Array.isArray(app.permissions)
      ? app.permissions
      : [];

  const stepValidation: StepValidationSummary[] = defs.map((d, idx) => {
    const step = idx + 1;
    const errs = groupedErrors[d.key] || [];
    let state: RegistrationStepState = 'NOT_STARTED';

    if (d.key === 'method') {
      state = app.integrationMethod ? 'COMPLETED' : 'NOT_STARTED';
    } else if (d.key === 'setup') {
      state =
        errs.length === 0 && setupTouched
          ? 'COMPLETED'
          : setupTouched
            ? 'NEEDS_ATTENTION'
            : 'NOT_STARTED';
    } else if (d.key === 'capabilities') {
      state =
        errs.length > 0
          ? 'NEEDS_ATTENTION'
          : caps.length > 0
            ? 'COMPLETED'
            : 'IN_PROGRESS';
    } else if (d.key === 'profile') {
      state =
        errs.length === 0 && profileTouched
          ? 'COMPLETED'
          : profileTouched
            ? 'IN_PROGRESS'
            : 'NOT_STARTED';
    } else {
      state = flatErrors.length === 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
    }

    return { step, key: d.key, title: d.title, state, errors: errs };
  });

  const completedCount = stepValidation.filter(
    (s) => s.state === 'COMPLETED',
  ).length;
  const registrationProgress = Math.round(
    (completedCount / stepValidation.length) * 100,
  );

  const firstPending = stepValidation.find(
    (s) => s.state === 'NEEDS_ATTENTION' || s.state === 'NOT_STARTED' || s.state === 'IN_PROGRESS',
  );

  return {
    id: app.id,
    lifecycleStatus: app.lifecycleStatus || 'DRAFT',
    integrationMethod: method,
    registrationStep: firstPending?.step ?? stepValidation.length,
    registrationProgress,
    canSubmit: flatErrors.length === 0,
    stepValidation,
    errors: flatErrors,
  };
}
