/**
 * Parameters passed by the FSA SuperApp when launching an external MiniApp via Deep Link.
 */
export interface DeepLinkLaunchParams {
  /** Registered MiniApp ID */
  appId: string;
  /** Transient SSO JWT token issued by the SuperApp for this user session */
  token?: string;
  /** Verified SuperApp user identifier */
  userId?: string;
  /** Deep link return URL to bring user back to SuperApp (default: fsasuperapp://miniapp/callback) */
  callbackUrl?: string;
  /** Optional target action within the external app (e.g. "checkout", "verify", "view_order") */
  action?: string;
  /** Optional custom contextual payload encoded as JSON */
  payload?: Record<string, any>;
  /** Timestamp of launch intent */
  timestamp?: number;
}

/**
 * Parameters returned by the external MiniApp back to the SuperApp.
 */
export interface DeepLinkCallbackParams {
  /** Registered MiniApp ID */
  appId: string;
  /** Execution status */
  status: 'completed' | 'cancelled' | 'error';
  /** Optional transaction or order identifier */
  transactionId?: string;
  /** Optional error message if status is 'error' */
  error?: string;
  /** Optional result data payload to pass back to SuperApp */
  data?: Record<string, any>;
}

/**
 * SuperApp Deep Link configuration registered in Backoffice
 */
export interface DeepLinkConfig {
  /** OS URL scheme (e.g. "merchantapp://fsa-superapp/open") */
  urlScheme: string;
  /** Android application package name (e.g. "com.merchant.app") */
  androidPackageName?: string;
  /** Apple App Store fallback link if app is not installed */
  appStoreUrl?: string;
  /** Google Play Store fallback link if app is not installed */
  playStoreUrl?: string;
}
