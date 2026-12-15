export interface MiniAppRouteTarget {
  id?: string | null;
  slug?: string | null;
  appId?: string | null;
}

/** The public URL segment for a MiniApp: slug when present, row id as fallback. */
export function miniAppPathKey(app?: MiniAppRouteTarget | null): string {
  const slug = typeof app?.slug === 'string' ? app.slug.trim() : '';
  if (slug) return slug;
  const id = typeof app?.id === 'string' ? app.id.trim() : '';
  if (id) return id;
  return typeof app?.appId === 'string' ? app.appId.trim() : '';
}

/** Builds `/miniapps/{slug}` (or a child path/query) for any MiniApp-like object. */
export function miniAppPath(app?: MiniAppRouteTarget | null, suffix = ''): string {
  const key = miniAppPathKey(app);
  if (!key) return '/miniapps';
  if (!suffix) return `/miniapps/${key}`;
  if (suffix.startsWith('/') || suffix.startsWith('?') || suffix.startsWith('#')) {
    return `/miniapps/${key}${suffix}`;
  }
  return `/miniapps/${key}/${suffix}`;
}
