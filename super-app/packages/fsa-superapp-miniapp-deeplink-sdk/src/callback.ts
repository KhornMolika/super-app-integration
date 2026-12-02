import { DeepLinkCallbackParams } from './types';

export const DEFAULT_SUPERAPP_CALLBACK_SCHEME = 'fsasuperapp://miniapp/callback';

/**
 * Constructs the standardized return URI to redirect back to the SuperApp host.
 * Example result:
 *   "fsasuperapp://miniapp/callback?appId=merchant_demo&status=completed&transactionId=TX_123"
 */
export function buildReturnUri(
  params: DeepLinkCallbackParams,
  baseCallbackUrl: string = DEFAULT_SUPERAPP_CALLBACK_SCHEME,
): string {
  const url = new URL(baseCallbackUrl.includes('://') ? baseCallbackUrl : `fsasuperapp://${baseCallbackUrl}`);
  
  url.searchParams.set('appId', params.appId);
  url.searchParams.set('status', params.status);

  if (params.transactionId) {
    url.searchParams.set('transactionId', params.transactionId);
  }

  if (params.error) {
    url.searchParams.set('error', params.error);
  }

  if (params.data) {
    url.searchParams.set('data', encodeURIComponent(JSON.stringify(params.data)));
  }

  return url.toString();
}

/**
 * Triggers return navigation back to the FSA SuperApp shell.
 * In a browser or webview environment, triggers window.location.href.
 */
export function returnToSuperApp(
  params: DeepLinkCallbackParams,
  callbackUrl?: string,
): string {
  const returnUri = buildReturnUri(params, callbackUrl);

  if (typeof window !== 'undefined' && window.location) {
    window.location.href = returnUri;
  }

  return returnUri;
}
