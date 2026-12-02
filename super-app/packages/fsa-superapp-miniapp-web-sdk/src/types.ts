/**
 * Type definitions for @fsasuperapp/miniapp-web-sdk.
 * Capability inputs and outputs come from the Mini App Contract
 * (capabilities.generated.ts); this file holds the rest of the bridge shape.
 */
import type {
  BiometricAuthResult,
  CapabilityErrorCodeValue,
  GetLocationParams,
  GetLocationResult,
  NfcParams,
  NfcResult,
  PhotoResult,
  ScanQrCodeResult,
  TakePhotoParams,
} from './capabilities.generated';

export interface AuthTokenResult {
  accessToken: string;
  expiresIn: number;
  tokenType?: string;
  scope?: string;
}

export interface UserProfileResult {
  id: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  organizationName?: string;
  position?: string;
}

export type BiometricResult = BiometricAuthResult;

export interface QRCodeResult extends ScanQrCodeResult {
  /** @deprecated Use `value`. */
  data: string;
}

export interface LocationOptions extends GetLocationParams {
  /** @deprecated Use `accuracy`: true means 'high', false 'balanced'. */
  enableHighAccuracy?: boolean;
}

export type GeoCoordinates = GetLocationResult;

export interface PaymentRequest {
  amount: number;
  currency: string;
  orderId: string;
  merchantId?: string;
  description?: string;
  metadata?: Record<string, any>;
}

export interface PaymentResult {
  success: boolean;
  transactionId: string;
  amount: number;
  currency: string;
  timestamp: string;
}

/** What the Super App sends back when a capability call fails. */
export interface CapabilityRejectionEnvelope {
  code: CapabilityErrorCodeValue;
  capability: string;
  message: string;
  hostVersion?: string;
  supportedCapabilities?: string[];
}

/**
 * Global window object shape injected by the SuperApp native container.
 * Unified as FSASuperApp (with FSASuperAppBridge & FSASuperAppNativeBridge aliases).
 */
export interface FSASuperAppNativeBridge {
  __initialized?: boolean;
  sdkVersion?: string;
  hostVersion?: string;
  _supportedCapabilities?: string[];
  canIUse(capabilityKey: string): Promise<boolean>;
  getAuthToken(): Promise<AuthTokenResult>;
  getUserProfile(): Promise<UserProfileResult>;
  close(): void;
  requestCapability<T = any>(capabilityKey: string, params?: any): Promise<T>;
  authenticateBiometric?(prompt?: string): Promise<BiometricResult>;
  scanQRCode?(): Promise<ScanQrCodeResult>;
  getLocation?(options?: GetLocationParams): Promise<GeoCoordinates>;
  takePhoto?(options?: TakePhotoParams): Promise<PhotoResult>;
  pickPhoto?(options?: TakePhotoParams): Promise<PhotoResult>;
  readNfc?(options?: NfcParams): Promise<NfcResult>;
  getSecureStorage?(key: string): Promise<string | null>;
  setSecureStorage?(key: string, value: string): Promise<void>;
  removeSecureStorage?(key: string): Promise<void>;
  requestPayment?(request: PaymentRequest): Promise<PaymentResult>;
  showToast?(message: string, duration?: 'short' | 'long'): void;
}

/**
 * Type aliases so developers can use the same clean name `FSASuperApp` everywhere
 */
export type FSASuperAppBridge = FSASuperAppNativeBridge;

declare global {
  interface Window {
    FSASuperApp?: FSASuperAppNativeBridge;
    FSASuperAppChannel?: {
      postMessage(message: string): void;
    };
  }
}
