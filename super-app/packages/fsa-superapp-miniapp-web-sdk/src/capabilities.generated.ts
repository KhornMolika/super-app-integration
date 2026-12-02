// GENERATED from packages/contract/capabilities.json by packages/contract/generate.mjs. Do not edit by hand.
// Mini App Contract version 2.0.0.

export const CONTRACT_VERSION = '2.0.0';

/** Every capability key the Super App offers. */
export const CAPABILITY_KEYS = [
  'get_location',
  'scan_qr_code',
  'take_photo',
  'photo_library',
  'biometric_auth',
  'nfc',
  'secure_storage',
] as const;
export type CapabilityKey = (typeof CAPABILITY_KEYS)[number];

/** Error codes a capability call can fail with. */
export const CapabilityErrorCode = {
  /** This Super App version has no handler for the capability. */
  unsupported: 'CAPABILITY_UNSUPPORTED',
  /** The mini app was not approved for the capability in the Backoffice. */
  notApproved: 'CAPABILITY_NOT_APPROVED',
  /** The user or the OS refused the device permission. */
  permissionDenied: 'PERMISSION_DENIED',
  /** The user closed the scanner, prompt or picker without a result. */
  cancelled: 'CANCELLED',
  /** The device cannot do it right now (no NFC chip, location services off...). */
  unavailable: 'CAPABILITY_UNAVAILABLE',
  /** Bad or missing parameters. */
  invalidParams: 'INVALID_PARAMS',
  /** Anything else that went wrong. */
  error: 'CAPABILITY_ERROR',
} as const;
export type CapabilityErrorCodeValue = (typeof CapabilityErrorCode)[keyof typeof CapabilityErrorCode];

/** Input of `get_location`. */
export interface GetLocationParams {
  /** Default high. */
  accuracy?: 'high' | 'balanced' | 'low';
  /** 1000 to 60000. Default 15000. */
  timeoutMs?: number;
}

/** Input of `scan_qr_code`. */
export type ScanQrCodeParams = Record<string, never>;

/** Input of `take_photo`. */
export interface TakePhotoParams {
  /** 100 to 4000 pixels. Default 1600. */
  maxWidth?: number;
  /** 10 to 100. Default 80. */
  quality?: number;
}

/** Input of `photo_library`. */
export interface PhotoLibraryParams {
  /** 100 to 4000 pixels. Default 1600. */
  maxWidth?: number;
  /** 10 to 100. Default 80. */
  quality?: number;
}

/** Input of `biometric_auth`. */
export interface BiometricAuthParams {
  /** Shown to the user. */
  reason?: string;
  /** Do not allow the device PIN. */
  biometricOnly?: boolean;
}

/** Input of `nfc`. */
export interface NfcParams {
  /** 3000 to 120000. Default 30000. */
  timeoutMs?: number;
  /** Shown on iOS while scanning. */
  message?: string;
}

/** Input of `secure_storage`. */
export interface SecureStorageParams {
  action: 'get' | 'set' | 'delete';
  /** 1 to 128 characters: letters, digits, _ . - */
  key: string;
  /** For set. Up to 64 KB. */
  value?: string;
}

export interface GetLocationResult {
  latitude: number;
  longitude: number;
  /** Meters. */
  accuracy: number;
  altitude: number;
  /** ISO 8601, UTC. */
  timestamp: string;
}

export interface ScanQrCodeResult {
  /** The text in the code. */
  value: string;
  /** qrCode, ean13, code128... */
  format: string;
}

export interface PhotoResult {
  name: string;
  mimeType: string;
  /** Bytes. */
  size: number;
  /** The image, base64 encoded. At most 5 MB before encoding. */
  base64: string;
}

export interface BiometricAuthResult {
  authenticated: boolean;
}

export interface NfcResult {
  /** Raw tag data; byte arrays are hex strings. */
  tag: Record<string, unknown>;
}

export interface SecureStorageResult {
  /** For get: the value, or null when not set. */
  value?: string | null;
  /** For set and delete. */
  ok?: boolean | null;
}

/** Input and output of each capability: requestCapability(key, params) is typed by this. */
export interface CapabilityContract {
  /** The device's current position. */
  get_location: { params: GetLocationParams; result: GetLocationResult };
  /** Opens a full-screen scanner and returns the first code it reads. */
  scan_qr_code: { params: ScanQrCodeParams; result: ScanQrCodeResult };
  /** Opens the camera and returns the photo. */
  take_photo: { params: TakePhotoParams; result: PhotoResult };
  /** Lets the user choose an existing photo. */
  photo_library: { params: PhotoLibraryParams; result: PhotoResult };
  /** Asks the user to confirm with fingerprint, face or device PIN. A refusal is an error, never authenticated: false. */
  biometric_auth: { params: BiometricAuthParams; result: BiometricAuthResult };
  /** Reads one NFC tag or contactless card. */
  nfc: { params: NfcParams; result: NfcResult };
  /** Encrypted key/value storage (Keychain / Keystore), separate for each mini app. */
  secure_storage: { params: SecureStorageParams; result: SecureStorageResult };
}

/** Sample results, used by the browser dev mock. */
export const CAPABILITY_EXAMPLES: { [K in CapabilityKey]: CapabilityContract[K]['result'] } = {
  get_location: {"latitude":11.5564,"longitude":104.9282,"accuracy":5,"altitude":12,"timestamp":"2026-01-01T00:00:00.000Z"},
  scan_qr_code: {"value":"00020101021229370016A000000727010701000010100060000015303840540510.005802KH5912MerchantDemo6010Phnom Penh6304E8A2","format":"qrCode"},
  take_photo: {"name":"photo.jpg","mimeType":"image/jpeg","size":68,"base64":"/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2Q=="},
  photo_library: {"name":"photo.jpg","mimeType":"image/jpeg","size":68,"base64":"/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2Q=="},
  biometric_auth: {"authenticated":true},
  nfc: {"tag":{"nfca":{"identifier":"04a224b2c35e80"}}},
  secure_storage: {"ok":true},
};
