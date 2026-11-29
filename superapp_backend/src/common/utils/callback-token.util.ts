const PLACEHOLDER_CALLBACK_TOKENS = new Set([
  'CHANGE_ME_JENKINS_CALLBACK_TOKEN',
  'dev-jenkins-callback-token',
  'your_release_callback_token',
]);

/**
 * Returns true when RELEASE_CALLBACK_TOKEN is one of the public example/dev
 * placeholder values that must never be accepted in production.
 */
export function isPlaceholderCallbackToken(token?: string | null): boolean {
  const trimmed = (token || '').trim();
  if (!trimmed) return false;
  return trimmed.startsWith('CHANGE_ME') || PLACEHOLDER_CALLBACK_TOKENS.has(trimmed);
}
