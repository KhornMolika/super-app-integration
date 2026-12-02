import {
  CAPABILITY_EXAMPLES,
  CAPABILITY_KEYS,
  CapabilityContract,
  CapabilityErrorCode,
  CapabilityErrorCodeValue,
  CapabilityKey,
  GetLocationResult,
  NfcParams,
  NfcResult,
  PhotoResult,
  TakePhotoParams,
} from './capabilities.generated';
import {
  AuthTokenResult,
  UserProfileResult,
  BiometricResult,
  QRCodeResult,
  LocationOptions,
  PaymentRequest,
  PaymentResult,
  CapabilityRejectionEnvelope,
  FSASuperAppNativeBridge,
} from './types';

export * from './capabilities.generated';
export * from './types';

/**
 * A capability call the Super App refused or that failed.
 * `code` is one of {@link CapabilityErrorCode}.
 */
export class CapabilityError extends Error implements CapabilityRejectionEnvelope {
  public readonly code: CapabilityErrorCodeValue;
  public readonly capability: string;
  public readonly hostVersion: string;
  public readonly supportedCapabilities: string[];

  constructor(payload: {
    code?: CapabilityErrorCodeValue;
    capability: string;
    message?: string;
    hostVersion?: string;
    supportedCapabilities?: string[];
  }) {
    super(payload.message || `Could not complete "${payload.capability}".`);
    this.name = 'CapabilityError';
    this.code = payload.code || CapabilityErrorCode.error;
    this.capability = payload.capability;
    this.hostVersion = payload.hostVersion || '1.0.0';
    this.supportedCapabilities = payload.supportedCapabilities || [];
  }
}

/**
 * The capability is not in this Super App version (CAPABILITY_UNSUPPORTED) or
 * not approved for this mini app (CAPABILITY_NOT_APPROVED).
 */
export class CapabilityUnsupportedError extends CapabilityError {
  constructor(payload: {
    capability: string;
    code?: typeof CapabilityErrorCode.unsupported | typeof CapabilityErrorCode.notApproved;
    message?: string;
    hostVersion?: string;
    supportedCapabilities?: string[];
  }) {
    super({
      ...payload,
      code: payload.code || CapabilityErrorCode.unsupported,
      message: payload.message || `The Super App does not offer "${payload.capability}" to this mini app.`,
    });
    this.name = 'CapabilityUnsupportedError';
  }
}

const CAPABILITY_ALIASES: Record<string, string> = {
  camera: 'take_photo',
  photo: 'photo_library',
  gallery: 'photo_library',
  location: 'get_location',
  geo: 'get_location',
  biometrics: 'biometric_auth',
  biometric: 'biometric_auth',
  nfc_reader: 'nfc',
  qr: 'scan_qr_code',
  qr_code: 'scan_qr_code',
  qrcode: 'scan_qr_code',
  storage: 'secure_storage',
};

/** "Get Location" / "get-location" -> "get_location" (as the Super App does). */
const normalizeKey = (key: string) => {
  const normalized = (key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return CAPABILITY_ALIASES[normalized] || normalized;
};

/** Turns whatever the bridge rejected with into a CapabilityError. */
function toCapabilityError(capability: string, err: any): CapabilityError {
  const e = err?.error ?? err ?? {};
  const payload = {
    capability,
    message: typeof e.message === 'string' ? e.message : undefined,
    hostVersion: e.hostVersion,
    supportedCapabilities: e.supportedCapabilities,
  };
  if (e.code === CapabilityErrorCode.unsupported || e.code === CapabilityErrorCode.notApproved) {
    return new CapabilityUnsupportedError({ ...payload, code: e.code });
  }
  const known = Object.values(CapabilityErrorCode) as string[];
  return new CapabilityError({ ...payload, code: known.includes(e.code) ? e.code : CapabilityErrorCode.error });
}

/**
 * Official FSASuperApp SDK Client
 * Asynchronous JS-to-Native bridge client for WebView MiniApps.
 */
export class FSASuperAppClient {
  public static readonly SDK_VERSION = '1.1.0';

  private bridgePromise: Promise<FSASuperAppNativeBridge> | null = null;

  /**
   * Completes the startup handshake with the SuperApp host shell.
   * Resolves when the bridge is initialized and ready for calls.
   */
  public async ready(): Promise<FSASuperAppNativeBridge> {
    return this.getBridge();
  }

  /**
   * Safe asynchronous resolver for the host-injected window.FSASuperApp bridge
   */
  public async getBridge(): Promise<FSASuperAppNativeBridge> {
    if (typeof window === 'undefined') {
      throw new Error(
        'FSASuperApp SDK can only be executed in a browser/WebView environment.',
      );
    }

    if (window.FSASuperApp && window.FSASuperApp.__initialized) {
      return window.FSASuperApp;
    }

    if (!this.bridgePromise) {
      this.bridgePromise = new Promise<FSASuperAppNativeBridge>(
        (resolve, reject) => {
          if (window.FSASuperApp && window.FSASuperApp.__initialized) {
            resolve(window.FSASuperApp);
            return;
          }

          const onReady = () => {
            window.removeEventListener('FSASuperAppBridgeReady', onReady);
            if (window.FSASuperApp) {
              resolve(window.FSASuperApp);
            } else {
              reject(
                new Error(
                  'FSASuperApp bridge ready event fired but window.FSASuperApp is undefined.',
                ),
              );
            }
          };

          window.addEventListener('FSASuperAppBridgeReady', onReady);

          // 1.5s timeout for non-SuperApp environments (e.g. standalone desktop browser debugging)
          setTimeout(() => {
            window.removeEventListener('FSASuperAppBridgeReady', onReady);
            if (window.FSASuperApp) {
              resolve(window.FSASuperApp);
            } else {
              // Return mock fallback for offline web development
              console.warn(
                '[FSASuperApp SDK] Running outside SuperApp host container. In-memory dev stub active.',
              );
              resolve(this.createDevMockBridge());
            }
          }, 1500);
        },
      );
    }

    return this.bridgePromise;
  }

  /**
   * Pretend Super App for testing in a desktop browser: every capability in the
   * Mini App Contract, answering with the contract's sample results.
   */
  private createDevMockBridge(): FSASuperAppNativeBridge {
    const supported: string[] = [...CAPABILITY_KEYS];
    const storage = new Map<string, string>();
    return {
      __initialized: true,
      sdkVersion: FSASuperAppClient.SDK_VERSION,
      hostVersion: '1.0.0',
      _supportedCapabilities: supported,
      canIUse: async (cap: string) => supported.includes(normalizeKey(cap)),
      getAuthToken: async () => ({
        accessToken: 'fsa_dev_token_debug_' + Date.now(),
        expiresIn: 3600,
        tokenType: 'Bearer',
      }),
      getUserProfile: async () => ({
        id: 'dev_user_001',
        displayName: 'Dev Sandbox User',
        email: 'developer@fintechcenterfsa.com',
      }),
      close: () => {
        console.info('[FSASuperApp SDK] close() invoked in developer preview.');
      },
      requestCapability: async <T>(cap: string, params?: any): Promise<T> => {
        const key = normalizeKey(cap);
        if (!supported.includes(key)) {
          throw { code: CapabilityErrorCode.unsupported, message: `Dev mode: "${key}" is not in the Mini App Contract.` };
        }
        if (key === 'secure_storage') {
          if (params?.action === 'get') return { value: storage.get(params.key) ?? null } as T;
          if (params?.action === 'set') storage.set(params.key, String(params.value));
          if (params?.action === 'delete') storage.delete(params.key);
          return { ok: true } as T;
        }
        return CAPABILITY_EXAMPLES[key as CapabilityKey] as T;
      },
    };
  }

  /**
   * Whether this mini app can use a capability here (in this Super App AND
   * approved for it). Check before showing a button for the feature.
   *
   * @param capabilityKey a contract key, e.g. 'get_location', 'scan_qr_code'
   */
  public async canIUse(capabilityKey: CapabilityKey | (string & {})): Promise<boolean> {
    try {
      const bridge = await this.getBridge();
      if (typeof bridge.canIUse === 'function') {
        return await bridge.canIUse(normalizeKey(capabilityKey));
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * A token only this mini app accepts (about 10 minutes). Verify it on your
   * server against the Super App JWKS, checking aud = your app id.
   */
  public async getAuthToken(): Promise<AuthTokenResult> {
    const bridge = await this.getBridge();
    return bridge.getAuthToken();
  }

  /** The signed-in user, as named in that token. */
  public async getUserProfile(): Promise<UserProfileResult> {
    const bridge = await this.getBridge();
    return bridge.getUserProfile();
  }

  /**
   * Exits the MiniApp container and returns the user to the SuperApp home screen.
   */
  public async close(): Promise<void> {
    const bridge = await this.getBridge();
    bridge.close();
  }

  /**
   * Calls any capability. Typed for the keys in the Mini App Contract.
   * Throws {@link CapabilityError} (or {@link CapabilityUnsupportedError}).
   */
  public async requestCapability<K extends CapabilityKey>(
    capabilityKey: K,
    params?: CapabilityContract[K]['params'],
  ): Promise<CapabilityContract[K]['result']>;
  public async requestCapability<T = unknown>(capabilityKey: string, params?: Record<string, unknown>): Promise<T>;
  public async requestCapability(capabilityKey: string, params?: Record<string, unknown>): Promise<unknown> {
    const key = normalizeKey(capabilityKey);
    const bridge = await this.getBridge();
    try {
      return await bridge.requestCapability(key, params ?? {});
    } catch (err) {
      throw toCapabilityError(key, err);
    }
  }

  /** Fingerprint, face or device PIN. A refusal throws (code CANCELLED etc.). */
  public async authenticateBiometric(reason?: string): Promise<BiometricResult> {
    return this.requestCapability('biometric_auth', reason ? { reason } : {});
  }

  /** Opens the scanner. `value` is the text in the code. */
  public async scanQRCode(): Promise<QRCodeResult> {
    const r = await this.requestCapability('scan_qr_code', {});
    return { ...r, data: r.value };
  }

  /** The device's current position. */
  public async getLocation(options: LocationOptions = {}): Promise<GetLocationResult> {
    const { enableHighAccuracy, ...params } = options;
    if (params.accuracy === undefined && enableHighAccuracy !== undefined) {
      params.accuracy = enableHighAccuracy ? 'high' : 'balanced';
    }
    return this.requestCapability('get_location', params);
  }

  /** Opens the camera. */
  public async takePhoto(options: TakePhotoParams = {}): Promise<PhotoResult> {
    return this.requestCapability('take_photo', options);
  }

  /** Lets the user choose an existing photo. */
  public async pickPhoto(options: TakePhotoParams = {}): Promise<PhotoResult> {
    return this.requestCapability('photo_library', options);
  }

  /** Reads one NFC tag or contactless card. */
  public async readNfc(options: NfcParams = {}): Promise<NfcResult> {
    return this.requestCapability('nfc', options);
  }

  /** Keychain / Keystore storage, visible only to this mini app. Null when not set. */
  public async getSecureStorage(key: string): Promise<string | null> {
    const reply = await this.requestCapability('secure_storage', { action: 'get', key });
    return reply?.value ?? null;
  }

  public async setSecureStorage(key: string, value: string): Promise<void> {
    await this.requestCapability('secure_storage', { action: 'set', key, value });
  }

  public async removeSecureStorage(key: string): Promise<void> {
    await this.requestCapability('secure_storage', { action: 'delete', key });
  }

  /**
   * Payment. Not in the Mini App Contract yet, so the Super App answers
   * CAPABILITY_UNSUPPORTED until a payment handler ships.
   */
  public async requestPayment(request: PaymentRequest): Promise<PaymentResult> {
    return this.requestCapability<PaymentResult>('payment', { ...request });
  }

  /**
   * Displays native non-blocking system toast inside the SuperApp shell
   */
  public async showToast(
    message: string,
    duration: 'short' | 'long' = 'short',
  ): Promise<void> {
    const bridge = await this.getBridge();
    if (typeof bridge.showToast === 'function') {
      bridge.showToast(message, duration);
    } else {
      console.info(`[FSASuperApp Toast]: ${message}`);
    }
  }
}

/**
 * Singleton instance export & unified type
 */
export const FSASuperApp = new FSASuperAppClient();
export type FSASuperApp = FSASuperAppClient;
export default FSASuperApp;
