'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/**
 * Canonicalises `/miniapps/{uuid}...` links to `/miniapps/{slug}...` once the
 * app is loaded, keeping child paths, query strings and hashes intact.
 */
export function useCanonicalMiniAppPath(
  identifier: string,
  app: { slug?: string | null } | null | undefined,
) {
  const pathname = usePathname();
  const router = useRouter();
  const slug = typeof app?.slug === 'string' ? app.slug.trim() : '';

  useEffect(() => {
    if (!identifier || !slug || slug === identifier || !pathname) return;
    const prefix = `/miniapps/${identifier}`;
    if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return;

    const rest = pathname.slice(prefix.length);
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    const next = `/miniapps/${slug}${rest}${search}${hash}`;
    const current = `${pathname}${search}${hash}`;
    if (next !== current) router.replace(next, { scroll: false });
  }, [identifier, slug, pathname, router]);
}
