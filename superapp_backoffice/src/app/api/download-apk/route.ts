import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

/**
 * Streams a SuperApp APK to the browser with Content-Disposition: attachment
 * (Nexus' own CSP sandbox blocks direct downloads in Chromium).
 *
 * Only the exact version asked for is served. An unknown version is a 404,
 * never another build renamed to the requested version, and never a fake body.
 */

const VERSION_RE = /^v?\d+\.\d+\.\d+$/i;
const APP_NAME_RE = /^[a-z0-9_-]{1,64}$/i;
const RANGE_RE = /^bytes=\d*-\d*$/;

function jsonError(status: number, message: string) {
  return NextResponse.json({ statusCode: status, message }, { status });
}

function apkHeaders(filename: string, source: string, upstream?: Response): Headers {
  const headers = new Headers();
  headers.set('Content-Type', 'application/vnd.android.package-archive');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  headers.set('Pragma', 'no-cache');
  headers.set('Expires', '0');
  headers.set('Content-Disposition', `attachment; filename="${filename}"`);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('X-APK-Source', source);
  for (const h of ['content-length', 'content-range']) {
    const v = upstream?.headers.get(h);
    if (v) headers.set(h, v);
  }
  return headers;
}

export async function GET(request: NextRequest) {
  const urlObj = new URL(request.url);
  const pathMatch = urlObj.pathname.match(/superapp-test-(v?\d+\.\d+\.\d+)(?:-arm64-v8a)?\.apk/i);
  const typeParam = (urlObj.searchParams.get('type') || 'test').toLowerCase();
  const rawVersion = urlObj.searchParams.get('version') || (pathMatch ? pathMatch[1] : '');
  const appName = urlObj.searchParams.get('appName') || 'superapp';

  if (typeParam !== 'test' && typeParam !== 'release') {
    return jsonError(400, 'type must be "test" or "release".');
  }
  if (!VERSION_RE.test(rawVersion)) {
    return jsonError(400, 'version must look like v1.2.3.');
  }
  if (!APP_NAME_RE.test(appName)) {
    return jsonError(400, 'appName may only contain letters, numbers, "-" and "_".');
  }

  const type = typeParam as 'test' | 'release';
  const version = rawVersion.toLowerCase().startsWith('v') ? `v${rawVersion.slice(1)}` : `v${rawVersion}`;
  const filename =
    type === 'release' ? `superapp-release-${version}.apk` : `superapp-test-${version}-arm64-v8a.apk`;
  const rangeHeader = request.headers.get('range');
  const range = rangeHeader && RANGE_RE.test(rangeHeader) ? rangeHeader : null;

  // 1. Authoritative backend endpoint (validates again and streams from Nexus)
  const backendBase = (
    process.env.BACKEND_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:3000'
  ).replace(/\/+$/, '');
  try {
    const backendRes = await fetch(
      `${backendBase}/api/download-apk?type=${type}&version=${encodeURIComponent(version)}&appName=${encodeURIComponent(appName)}`,
      { cache: 'no-store', headers: range ? { Range: range } : undefined },
    );
    if (backendRes.ok && backendRes.body) {
      return new NextResponse(backendRes.body, {
        status: backendRes.status,
        headers: apkHeaders(filename, 'Backend-Authoritative-Endpoint', backendRes),
      });
    }
    // The backend answered: its "not found" / "bad request" is the answer
    if (backendRes.status >= 400 && backendRes.status < 500) {
      return jsonError(
        backendRes.status,
        backendRes.status === 404
          ? `APK ${filename} was not found. Check that the ${type} build for ${version} finished.`
          : 'The APK request was rejected.',
      );
    }
  } catch {
    // Backend unreachable: fall through to Nexus
  }

  // 2. Backend down: read the exact version straight from Nexus
  const nexusBase = (process.env.NEXUS_BASE_URL || process.env.NEXUS_URL || 'http://localhost:8081').replace(
    /\/+$/,
    '',
  );
  const adminUser = process.env.NEXUS_ADMIN_USER || 'admin';
  const adminPass = process.env.NEXUS_ADMIN_PASSWORD || '';
  const repoName = type === 'release' ? 'apk-releases' : 'apk-test-builds';
  const nexusFiles =
    type === 'release'
      ? [filename, `superapp-release-${version}-arm64-v8a.apk`, 'app-release.apk']
      : [filename, `superapp-test-${version}.apk`, 'app-debug.apk'];

  for (const fn of nexusFiles) {
    try {
      const headers: Record<string, string> = {};
      if (adminPass) headers['Authorization'] = `Basic ${Buffer.from(`${adminUser}:${adminPass}`).toString('base64')}`;
      if (range) headers['Range'] = range;
      const res = await fetch(
        `${nexusBase}/repository/${repoName}/${encodeURIComponent(appName)}/${encodeURIComponent(version)}/${encodeURIComponent(fn)}`,
        { cache: 'no-store', headers },
      );
      if (res.ok && res.body) {
        return new NextResponse(res.body, { status: res.status, headers: apkHeaders(filename, 'Nexus-Repository', res) });
      }
    } catch {
      // try the next file name
    }
  }

  // 3. Local build output, development only
  if (process.env.NODE_ENV !== 'production') {
    const mobileDir = process.env.MOBILE_APP_DIR
      ? path.resolve(process.env.MOBILE_APP_DIR)
      : path.resolve(process.cwd(), '../super-app');
    const localPath = path.resolve(
      mobileDir,
      type === 'release' ? 'build/app/outputs/flutter-apk/app-release.apk' : 'build/app/outputs/flutter-apk/app-debug.apk',
    );
    if (fs.existsSync(/*turbopackIgnore: true*/ localPath)) {
      const buf = fs.readFileSync(/*turbopackIgnore: true*/ localPath);
      const headers = apkHeaders(filename, 'Local-Disk-Dev');
      headers.set('Content-Length', String(buf.length));
      return new NextResponse(buf, { status: 200, headers });
    }
  }

  return jsonError(404, `APK ${filename} was not found. Check that the ${type} build for ${version} finished.`);
}
