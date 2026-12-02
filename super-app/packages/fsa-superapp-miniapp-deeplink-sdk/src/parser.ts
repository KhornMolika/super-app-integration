import { DeepLinkLaunchParams } from './types';

/**
 * Parses an incoming SuperApp launch URI string or URL search string.
 * Example:
 *   "merchantapp://fsa-superapp/open?appId=merchant_demo&token=eyJ...&userId=usr_123&callbackUrl=fsasuperapp://miniapp/callback"
 */
export function parseLaunchUri(uriString: string): DeepLinkLaunchParams {
  if (!uriString || typeof uriString !== 'string') {
    throw new Error('Launch URI string must be a non-empty string.');
  }

  // Handle custom schemes by extracting query part safely
  const queryIndex = uriString.indexOf('?');
  const queryString = queryIndex !== -1 ? uriString.substring(queryIndex + 1) : '';
  const searchParams = new URLSearchParams(queryString);

  const appId = searchParams.get('appId') || '';
  const token = searchParams.get('token') || undefined;
  const userId = searchParams.get('userId') || undefined;
  const callbackUrl = searchParams.get('callbackUrl') || undefined;
  const action = searchParams.get('action') || undefined;
  const timestampStr = searchParams.get('timestamp');
  const timestamp = timestampStr ? parseInt(timestampStr, 10) : undefined;

  let payload: Record<string, any> | undefined;
  const rawPayload = searchParams.get('payload');
  if (rawPayload) {
    try {
      payload = JSON.parse(decodeURIComponent(rawPayload));
    } catch (_) {
      payload = { raw: rawPayload };
    }
  }

  return {
    appId,
    token,
    userId,
    callbackUrl,
    action,
    payload,
    timestamp,
  };
}

/**
 * Validates that an incoming deep link contains the required SuperApp fields.
 */
export function isValidSuperAppIntent(params: DeepLinkLaunchParams): boolean {
  return Boolean(params && params.appId && params.appId.length > 0);
}
