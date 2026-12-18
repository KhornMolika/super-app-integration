import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifySameOrigin } from '@/lib/csrf';

const BACKEND_URL = process.env.BACKEND_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

// Deduplicate concurrent silent refreshes per refresh_token within the BFF process
const inFlightRefreshes = new Map<
  string,
  Promise<{ status: number; accessToken?: string; refreshToken?: string }>
>();

async function refreshSessionOnce(refreshToken: string) {
  const existing = inFlightRefreshes.get(refreshToken);
  if (existing) return existing;

  const promise = (async () => {
    const refreshRes = await fetch(`${BACKEND_URL}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `refresh_token=${refreshToken}`,
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!refreshRes.ok) {
      return { status: refreshRes.status };
    }
    const refreshData = await refreshRes.json().catch(() => null);
    return {
      status: refreshRes.status,
      accessToken: refreshData?.access_token as string | undefined,
      refreshToken: refreshData?.refresh_token as string | undefined,
    };
  })().finally(() => {
    inFlightRefreshes.delete(refreshToken);
  });

  inFlightRefreshes.set(refreshToken, promise);
  return promise;
}


// Allowlist of base routes allowed through the proxy
const ALLOWED_ROUTES = [
  'mini-apps',
  'miniapps',
  'banners',
  'announcements',
  'superapp-web',
  'sdk-artifacts',
  'capabilities',
  'permissions',
  'capability-proposals',
  'permission-proposals',
  'users',
  'roles',
  'organizations',
  'super-app',
  'super-app-builds',
  'audit-logs',
  'integrations',
  'release-assembly',
  'security',
  'storage',
  'backoffice-user-media',
  'mini-app-assets',
  'telegram',
  'mail',
  'settings',
  'notifications',
  'auth',
  'api',
  'pubspec',
  'mobile',
  'health',
  'download-apk',
  'pub',
];

async function handleProxy(request: Request, { params }: { params: Promise<{ proxy: string[] }> }) {
  const originError = verifySameOrigin(request);
  if (originError) return originError;

  try {
    const proxyParams = await params;
    let pathParts = proxyParams.proxy || [];
    // /api/bff/<route>: same as /api/<route>. The client uses it for routes the
    // production ingress would otherwise send straight to the backend (see apiClient).
    if (pathParts[0] === 'bff') pathParts = pathParts.slice(1);
    
    // Check allowlist
    const baseRoute = pathParts[0];
    if (!ALLOWED_ROUTES.includes(baseRoute)) {
      return NextResponse.json({ error: 'Forbidden route' }, { status: 403 });
    }

    const path = pathParts.join('/');
    const url = new URL(request.url);
    const searchParams = url.search;
    
    // Get the auth token
    const cookieStore = await cookies();
    let token = cookieStore.get('auth_token')?.value;
    const refreshToken = cookieStore.get('refresh_token')?.value;
    const clientAuth = request.headers.get('authorization');
    let newRefreshedToken: string | null = null;
    let newRefreshToken: string | null = null;

    // Check if current cookie token is expired or missing
    let isStale = false;
    if (token) {
      try {
        const parts = token.split('.');
        if (parts.length === 3) {
          const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
          if (payload.exp && Math.floor(Date.now() / 1000) >= payload.exp - 30) {
            isStale = true;
          }
        } else {
          isStale = true;
        }
      } catch {
        isStale = true;
      }
    } else {
      isStale = true;
    }

    // If token is stale/missing and refresh token exists, attempt single-flight silent refresh with backend first
    if (isStale && refreshToken && !clientAuth) {
      try {
        const refreshed = await refreshSessionOnce(refreshToken);
        if (refreshed.accessToken) {
          token = refreshed.accessToken;
          newRefreshedToken = refreshed.accessToken;
          if (refreshed.refreshToken) {
            newRefreshToken = refreshed.refreshToken;
          }
          isStale = false;
        } else if (refreshed.status === 401) {
          const unauth = NextResponse.json({ error: 'Session expired' }, { status: 401 });
          unauth.cookies.delete('auth_token');
          unauth.cookies.delete('refresh_token');
          return unauth;
        }
      } catch (_) {}
    }

    // For session identification (/users/me), return 401 with cleared cookies if still unauthenticated
    if (path === 'users/me' && !token && !clientAuth) {
      const unauth = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      unauth.cookies.delete('auth_token');
      unauth.cookies.delete('refresh_token');
      return unauth;
    }

    // Prepare headers (never fall back to internal secrets for client proxy calls)
    const headers = new Headers();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    } else if (clientAuth) {
      headers.set('Authorization', clientAuth);
    }
    
    // Forward Content-Type if present
    const contentType = request.headers.get('content-type');
    if (contentType) {
      headers.set('Content-Type', contentType);
    }

    // Prepare body if applicable
    let body: BodyInit | undefined = undefined;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      try {
        const arrayBuffer = await request.arrayBuffer();
        if (arrayBuffer && arrayBuffer.byteLength > 0) {
          body = Buffer.from(arrayBuffer);
        }
      } catch (_) {
        // Body might be empty or already consumed
      }
    }

    // Forward the request to the backend with an appropriate timeout
    const isLongRunningRequest =
      contentType?.includes('multipart/form-data') ||
      /^(integrations|pubspec|miniapps\/[^/]+\/(build|scan|upload)|builds|scans)\b/i.test(path);
    const timeoutMs = isLongRunningRequest ? 120_000 : 30_000;

    let res: Response;
    try {
      res = await fetch(`${BACKEND_URL}/${path}${searchParams}`, {
        method: request.method,
        headers,
        body,
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (fetchErr: any) {
      const isTimeout =
        fetchErr?.name === 'TimeoutError' ||
        fetchErr?.name === 'AbortError' ||
        String(fetchErr?.message || '').toLowerCase().includes('timeout');
      if (isTimeout) {
        return NextResponse.json(
          {
            statusCode: 504,
            code: 'GATEWAY_TIMEOUT',
            message: `Request timed out after ${Math.round(timeoutMs / 1000)}s while waiting for the backend.`,
          },
          { status: 504 },
        );
      }
      return NextResponse.json(
        {
          statusCode: 503,
          code: 'BACKEND_SERVICE_DOWN',
          message: `Backend service is currently unreachable (${fetchErr.message || 'Connection Refused'}). It may be starting up or restarting.`,
        },
        { status: 503 },
      );
    }

    // If unauthorized and refreshToken exists, attempt a silent token refresh and retry once
    if (res.status === 401 && !clientAuth && refreshToken && !newRefreshedToken) {
      try {
        const refreshRes = await fetch(`${BACKEND_URL}/auth/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: `refresh_token=${refreshToken}`,
          },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          if (refreshData?.access_token) {
            newRefreshedToken = refreshData.access_token;
            if (refreshData?.refresh_token) {
              newRefreshToken = refreshData.refresh_token;
            }
            headers.set('Authorization', `Bearer ${refreshData.access_token}`);
            try {
              res = await fetch(`${BACKEND_URL}/${path}${searchParams}`, {
                method: request.method,
                headers,
                body,
                signal: AbortSignal.timeout(10000),
              });
            } catch (_) {}
          }
        } else {
          const unauth = NextResponse.json({ error: 'Session expired' }, { status: 401 });
          unauth.cookies.delete('auth_token');
          unauth.cookies.delete('refresh_token');
          return unauth;
        }
      } catch (_) {}
    }

    const applyAuthCookie = (response: NextResponse) => {
      if (newRefreshedToken) {
        const envVal = (
          process.env.NEXT_PUBLIC_ENVIRONMENT ||
          process.env.ENVIRONMENT ||
          process.env.NODE_ENV ||
          ''
        ).toUpperCase();
        const isProd = envVal === 'PROD' || envVal === 'PRODUCTION';
        response.cookies.set('auth_token', newRefreshedToken, {
          httpOnly: true,
          secure: isProd,
          sameSite: 'lax',
          path: '/',
          maxAge: 60 * 60 * 24,
        });
        if (newRefreshToken) {
          response.cookies.set('refresh_token', newRefreshToken, {
            httpOnly: true,
            secure: isProd,
            sameSite: 'lax',
            path: '/',
            maxAge: 7 * 24 * 60 * 60,
          });
        }
      }
      return response;
    };

    // The session was just renewed and this call is still refused: the session
    // is fine, this route will not accept it. Answer 403 and keep the cookies,
    // so the page shows an error instead of signing the user out mid-task.
    if (res.status === 401 && !clientAuth && newRefreshedToken) {
      const forbidden = NextResponse.json(
        {
          statusCode: 403,
          code: 'REFUSED_AFTER_SESSION_REFRESH',
          message: 'The server refused this request although your session is valid. Please try again or contact support.',
        },
        { status: 403 },
      );
      return applyAuthCookie(forbidden);
    }

    // If still 401 after retry or without refresh token, clear dead cookies
    if (res.status === 401 && !clientAuth) {
      const unauth = NextResponse.json({ error: 'Session expired' }, { status: 401 });
      unauth.cookies.delete('auth_token');
      unauth.cookies.delete('refresh_token');
      return unauth;
    }


    // If the response has no content
    if (res.status === 204) {
      return applyAuthCookie(new NextResponse(null, { status: 204 }));
    }

    const contentTypeHeader = res.headers.get('content-type');

    // If the response is binary (APK, octet-stream, zip, or attachment)
    const isBinary =
      contentTypeHeader &&
      (contentTypeHeader.includes('application/vnd.android.package-archive') ||
        contentTypeHeader.includes('application/octet-stream') ||
        contentTypeHeader.includes('application/zip') ||
        contentTypeHeader.includes('application/gzip') ||
        contentTypeHeader.includes('image/'));

    const contentDisposition = res.headers.get('content-disposition');

    if (isBinary || contentDisposition) {
      const respHeaders = new Headers();
      if (contentTypeHeader) respHeaders.set('Content-Type', contentTypeHeader);
      if (contentDisposition) respHeaders.set('Content-Disposition', contentDisposition);
      const contentLength = res.headers.get('content-length');
      if (contentLength) respHeaders.set('Content-Length', contentLength);

      return applyAuthCookie(new NextResponse(res.body, {
        status: res.status,
        headers: respHeaders,
      }));
    }

    // Try to get response as JSON, fallback to text
    if (contentTypeHeader && contentTypeHeader.includes('application/json')) {
      const data = await res.json().catch(() => null);
      return applyAuthCookie(
        NextResponse.json(data, {
          status: res.status,
          headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
        }),
      );
    } else {
      const text = await res.text();
      return applyAuthCookie(
        new NextResponse(text, {
          status: res.status,
          headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
        }),
      );
    }

    
  } catch (error: any) {
    console.error('BFF Proxy Error:', error);
    const isConnRefused =
      error?.code === 'ECONNREFUSED' ||
      error?.cause?.code === 'ECONNREFUSED' ||
      error?.message?.includes('fetch failed');
    const status = isConnRefused ? 503 : 502;
    const message = isConnRefused
      ? 'Backend service is currently unreachable. It may be starting up or restarting. Please try again shortly.'
      : (error?.message || 'Upstream gateway error encountered while communicating with backend.');

    return NextResponse.json(
      {
        statusCode: status,
        error: isConnRefused ? 'Service Unavailable' : 'Bad Gateway',
        message,
        code: isConnRefused ? 'BACKEND_SERVICE_DOWN' : 'GATEWAY_ERROR',
        timestamp: new Date().toISOString(),
      },
      { status },
    );
  }
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
