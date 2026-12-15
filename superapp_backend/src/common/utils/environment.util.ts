/**
 * Runtime environment classification. Production is strict: never treat a
 * production process as local/dev, even if a local-only flag is present.
 */
export function isProductionRuntime(
  env: NodeJS.ProcessEnv = process.env,
  configEnvironment?: string | null,
): boolean {
  const nodeEnv = String(env.NODE_ENV || '').trim().toLowerCase();
  if (nodeEnv === 'production') return true;
  const appEnv = String(
    configEnvironment ?? env.ENVIRONMENT ?? '',
  )
    .trim()
    .toUpperCase();
  return appEnv === 'PROD' || appEnv === 'PRODUCTION';
}

export function isLocalDevelopmentRuntime(
  env: NodeJS.ProcessEnv = process.env,
  configEnvironment?: string | null,
): boolean {
  if (isProductionRuntime(env, configEnvironment)) return false;
  const nodeEnv = String(env.NODE_ENV || '').trim().toLowerCase();
  const appEnv = String(
    configEnvironment ?? env.ENVIRONMENT ?? '',
  )
    .trim()
    .toUpperCase();
  return (
    nodeEnv === 'development' ||
    nodeEnv === 'local' ||
    appEnv === 'DEV' ||
    appEnv === 'LOCAL' ||
    appEnv === 'DEVELOPMENT'
  );
}
