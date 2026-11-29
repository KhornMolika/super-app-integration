import { NextRequest, NextResponse } from 'next/server';
import os from 'os';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

interface NetItem {
  name: string;
  address: string;
  family: string;
  isPrimary: boolean;
  score: number;
}

export async function GET(request: NextRequest) {
  const interfaces = os.networkInterfaces();
  const detectedIps: NetItem[] = [];

  // Find all non-internal IPv4 addresses
  for (const [name, nets] of Object.entries(interfaces)) {
    if (!nets) continue;
    for (const net of nets) {
      if (net.family === 'IPv4' && !net.internal) {
        const lowerName = name.toLowerCase();
        const isVirtual =
          lowerName.includes('vethernet') ||
          lowerName.includes('wsl') ||
          lowerName.includes('hyper-v') ||
          lowerName.includes('virtual') ||
          lowerName.includes('docker') ||
          lowerName.includes('vmware') ||
          lowerName.includes('vmnet');

        const isWifi =
          lowerName.includes('wi-fi') ||
          lowerName.includes('wifi') ||
          lowerName.includes('wlan') ||
          lowerName.includes('wireless');

        const isEthernet =
          lowerName.includes('ethernet') ||
          lowerName.includes('eth') ||
          lowerName.includes('en');

        let score = 10;
        if (net.address.startsWith('192.168.')) score += 50;
        else if (net.address.startsWith('10.')) score += 40;
        else if (net.address.startsWith('172.16.')) score += 20;

        if (isWifi && !isVirtual) score += 60;
        else if (isEthernet && !isVirtual) score += 40;

        if (isVirtual) score -= 50;

        detectedIps.push({
          name,
          address: net.address,
          family: net.family,
          isPrimary: false,
          score,
        });
      }
    }
  }

  // Deduplicate by IP address and sort by score descending so real Wi-Fi/Ethernet is first
  const seenAddrs = new Set<string>();
  const uniqueIps: NetItem[] = [];
  for (const item of detectedIps) {
    if (!seenAddrs.has(item.address)) {
      seenAddrs.add(item.address);
      uniqueIps.push(item);
    }
  }
  uniqueIps.sort((a, b) => b.score - a.score);

  let primaryIp = uniqueIps.length > 0 ? uniqueIps[0].address : '127.0.0.1';

  // If request host has a custom IP (e.g. user navigated to http://192.168.1.4:3002), prioritize that!
  const reqHost = request.headers.get('host') || '';
  const reqHostname = reqHost.split(':')[0];
  if (
    reqHostname &&
    reqHostname !== 'localhost' &&
    reqHostname !== '127.0.0.1' &&
    reqHostname !== '0.0.0.0'
  ) {
    primaryIp = reqHostname;
  }

  // Mark primary
  uniqueIps.forEach((item) => {
    item.isPrimary = item.address === primaryIp;
  });

  // If list is empty, provide fallback
  if (uniqueIps.length === 0) {
    uniqueIps.push({
      name: 'Loopback',
      address: '127.0.0.1',
      family: 'IPv4',
      isPrimary: true,
      score: 0,
    });
  }

  const backofficePort = reqHost.includes(':') ? reqHost.split(':')[1] : '3002';
  const backendPort = process.env.BACKEND_PORT || '3000';

  let apkExists = false;
  let apkSizeMb = '19.44 MB';
  let apkFilename = 'superapp-test.apk';
  let apkVersion = 'v0.2.0';
  let isRelease = true;
  let lastModified: string | null = null;
  let availableVersions: Array<{
    version: string;
    size: string;
    buildMode: 'release' | 'debug';
    lastModified: string;
    downloadUrl: string;
  }> = [];
  let availableReleaseVersions: Array<{
    version: string;
    size: string;
    buildMode: 'release' | 'debug';
    lastModified: string;
    downloadUrl: string;
  }> = [];

  const fetchRepoVersions = async (
    nexusBase: string,
    repo: 'apk-test-builds' | 'apk-releases',
    type: 'test' | 'release',
    headers: Record<string, string>,
  ) => {
    const ctrl = new AbortController();
    const timeoutId = setTimeout(() => ctrl.abort(), 2500);
    try {
      const res = await fetch(
        `${nexusBase}/service/rest/v1/search/assets?repository=${repo}`,
        { headers, signal: ctrl.signal, cache: 'no-store' },
      );
      if (!res.ok) return null;
      const nexusData = await res.json();
      const assets = (nexusData.items || []).filter((item: any) =>
        item.path?.endsWith('.apk'),
      );
      const versionMap = new Map<string, any>();
      for (const asset of assets) {
        const match = (asset.path || '').match(
          /(?:\/|^)superapp\/(v?\d+\.\d+\.\d+|latest)\/([^/]+\.apk)$/i,
        );
        if (!match) continue;
        const ver = match[1].startsWith('v') ? match[1] : `v${match[1]}`;
        const apkName = match[2];
        const mode: 'release' | 'debug' = apkName.includes('debug') ? 'debug' : 'release';
        const sizeBytes = asset.fileSize || 0;
        const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(2) + ' MB';
        const isRel = mode === 'release' || sizeBytes < 50 * 1024 * 1024;
        const isArm64 = apkName.includes('arm64-v8a');
        const existing = versionMap.get(ver);
        if (!existing || isArm64 || (!existing.isArm64 && isRel)) {
          const standardizedName =
            type === 'release'
              ? `superapp-release-${ver}.apk`
              : `superapp-test-${ver}-arm64-v8a.apk`;
          versionMap.set(ver, {
            version: ver,
            filename: standardizedName,
            size: sizeMb,
            sizeBytes,
            isArm64,
            buildMode: isRel ? 'release' : 'debug',
            lastModified: asset.lastModified || asset.blobUpdated,
          });
        }
      }
      const verList = Array.from(versionMap.values()).filter((v) => v.version !== 'latest');
      verList.sort((a, b) => {
        const vA = a.version.replace(/^v/, '').split('.').map(Number);
        const vB = b.version.replace(/^v/, '').split('.').map(Number);
        for (let i = 0; i < 3; i++) {
          if ((vB[i] || 0) !== (vA[i] || 0)) return (vB[i] || 0) - (vA[i] || 0);
        }
        return new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime();
      });
      return verList;
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  // 1. Query Sonatype Nexus directly for live, accurate APK releases
  const nexusCandidates = [
    process.env.NEXUS_INTERNAL_URL,
    process.env.NEXUS_BASE_URL,
    process.env.NEXUS_URL,
    process.env.INTERNAL_NEXUS_URL,
    process.env.NEXT_PUBLIC_NEXUS_URL,
    'http://nexus:8081',
    'http://localhost:8081',
  ]
    .filter(Boolean)
    .map((u) => (u as string).replace(/\/+$/, ''));

  const adminUser = process.env.NEXUS_ADMIN_USER || 'admin';
  const adminPass = process.env.NEXUS_ADMIN_PASSWORD || process.env.NEXUS_PASSWORD || '';
  const b64 = adminPass ? Buffer.from(`${adminUser}:${adminPass}`).toString('base64') : '';

  for (const nexusBase of nexusCandidates) {
    if (apkExists && availableReleaseVersions.length > 0) break;
    const headers: Record<string, string> = { cache: 'no-store' };
    if (b64) headers['Authorization'] = `Basic ${b64}`;

    const [testList, releaseList] = await Promise.all([
      !apkExists ? fetchRepoVersions(nexusBase, 'apk-test-builds', 'test', headers) : Promise.resolve(null),
      availableReleaseVersions.length === 0
        ? fetchRepoVersions(nexusBase, 'apk-releases', 'release', headers)
        : Promise.resolve(null),
    ]);

    if (testList && testList.length > 0) {
      const top = testList[0];
      apkExists = true;
      apkVersion = top.version;
      apkFilename = top.filename;
      apkSizeMb = top.size;
      isRelease = top.buildMode === 'release';
      lastModified = top.lastModified;
      availableVersions = testList.map((v) => ({
        version: v.version,
        size: v.size,
        buildMode: v.buildMode,
        lastModified: v.lastModified,
        downloadUrl: `/api/download-apk?version=${v.version}&type=test&appName=superapp`,
      }));
    }

    if (releaseList && releaseList.length > 0) {
      availableReleaseVersions = releaseList.map((v) => ({
        version: v.version,
        size: v.size,
        buildMode: v.buildMode,
        lastModified: v.lastModified,
        downloadUrl: `/api/download-apk?version=${v.version}&type=release&appName=superapp`,
      }));
    }
  }

  // 1b. Fallback: Query Backend ecosystem status for latest host shell test & release versions
  if (!apkExists || availableReleaseVersions.length === 0) {
    const backendCandidates = [
      process.env.BACKEND_INTERNAL_URL,
      process.env.BACKEND_BASE_URL,
      process.env.NEXT_PUBLIC_API_URL,
      'http://backend:3000',
      'http://localhost:3000',
      'https://app.fintechcenterfsa.com',
    ]
      .filter(Boolean)
      .map((u) => (u as string).replace(/\/+$/, '').replace(/\/api$/, ''));

    for (const backendBase of backendCandidates) {
      if (apkExists && availableReleaseVersions.length > 0) break;
      try {
        const ctrl = new AbortController();
        const tId = setTimeout(() => ctrl.abort(), 1500);
        const res = await fetch(`${backendBase}/api/super-app/ecosystem-status`, {
          signal: ctrl.signal,
          cache: 'no-store',
        });
        clearTimeout(tId);
        if (res.ok) {
          const data = await res.json();
          const testVer = data?.superAppTestVersion || data?.superAppVersion;
          if (!apkExists && testVer && testVer !== 'v0.0.1') {
            const normVer = testVer.startsWith('v') ? testVer : `v${testVer}`;
            apkExists = true;
            apkVersion = normVer;
            apkFilename = `superapp-test-${normVer}-arm64-v8a.apk`;
            apkSizeMb = data?.apkSizeMb || '';
            availableVersions = [
              {
                version: normVer,
                size: apkSizeMb,
                buildMode: 'release',
                lastModified: new Date().toISOString(),
                downloadUrl: `/api/download-apk?version=${normVer}&type=test&appName=superapp`,
              },
            ];
          }
          const relVer = data?.superAppVersion;
          if (availableReleaseVersions.length === 0 && relVer && relVer !== 'v0.0.1') {
            const normRel = relVer.startsWith('v') ? relVer : `v${relVer}`;
            availableReleaseVersions = [
              {
                version: normRel,
                size: '',
                buildMode: 'release',
                lastModified: new Date().toISOString(),
                downloadUrl: `/api/download-apk?version=${normRel}&type=release&appName=superapp`,
              },
            ];
          }
        }
      } catch (_) {}
    }
  }

  // 2. Fallback: Scan public directory for latest local APK build
  if (!apkExists) {
    const publicDir = path.resolve(process.cwd(), 'public');
    try {
      if (fs.existsSync(publicDir)) {
        const files = fs.readdirSync(publicDir);
        const apkFiles = files.filter(
          (f) => f.endsWith('.apk') && f.startsWith('superapp-'),
        );

        const apkDetails = apkFiles
          .map((fn) => {
            try {
              const fullPath = path.join(publicDir, fn);
              const stats = fs.statSync(fullPath);
              const match = fn.match(/v(\d+\.\d+\.\d+)/);
              const ver = match ? `v${match[1]}` : 'v0.2.3';
              // Releases are typically <50MB because of AOT compilation and tree-shaking
              const isRel = fn.includes('release') || stats.size < 50 * 1024 * 1024;
              const standardizedName = `superapp-test-${ver}-arm64-v8a.apk`;
              return {
                filename: standardizedName,
                version: ver,
                sizeBytes: stats.size,
                sizeMb: (stats.size / (1024 * 1024)).toFixed(2) + ' MB',
                mtime: stats.mtime,
                isRelease: isRel,
              };
            } catch (_) {
              return null;
            }
          })
          .filter(Boolean) as Array<{
          filename: string;
          version: string | null;
          sizeBytes: number;
          sizeMb: string;
          mtime: Date;
          isRelease: boolean;
        }>;

        if (apkDetails.length > 0) {
          apkDetails.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
          const latest = apkDetails[0];
          apkExists = true;
          apkFilename = latest.filename;
          apkVersion = latest.version || 'v0.2.0';
          apkSizeMb = latest.sizeMb;
          isRelease = latest.isRelease;
          lastModified = latest.mtime.toISOString();
          availableVersions = apkDetails.map((d) => ({
            version: d.version || 'v0.2.3',
            size: d.sizeMb,
            buildMode: d.isRelease ? ('release' as const) : ('debug' as const),
            lastModified: d.mtime.toISOString(),
            downloadUrl: `/api/download-apk?version=${d.version || 'v0.2.3'}&type=test&appName=superapp`,
          }));
        }
      }
    } catch (_) {}
  }

  const proto = request.headers.get('x-forwarded-proto') || (reqHost.includes('fintechcenterfsa.com') ? 'https' : 'http');
  const isDomain = reqHostname.includes('fintechcenterfsa.com');
  const isHttps = proto === 'https' || isDomain;

  const cloudBase = 'https://app.fintechcenterfsa.com';
  const lanBase = `http://${primaryIp}:${backofficePort}`;
  const effectiveBase = isHttps ? cloudBase : lanBase;

  return NextResponse.json({
    primaryIp,
    port: backofficePort,
    backendPort,
    isProduction: isDomain || isHttps,
    protocol: proto,
    interfaces: detectedIps.map(({ name, address, family, isPrimary }) => ({
      name,
      address,
      family,
      isPrimary,
    })),
    environments: {
      cloud: {
        label: 'Production Cloud',
        domain: 'app.fintechcenterfsa.com',
        backendUrl: 'https://app.fintechcenterfsa.com/api',
        directUrl: `${cloudBase}/${apkFilename}`,
        apiDownloadUrl: `${cloudBase}/api/download-apk?version=${apkVersion}&type=${isRelease ? 'release' : 'test'}`,
        description: 'Accessible from any phone anywhere (4G / 5G / Wi-Fi). No LAN pairing needed.',
      },
      localLan: {
        label: 'Local Dev LAN',
        host: primaryIp,
        backendUrl: `http://${primaryIp}:${backendPort}`,
        directUrl: `${lanBase}/${apkFilename}`,
        apiDownloadUrl: `${lanBase}/api/download-apk?version=${apkVersion}&type=${isRelease ? 'release' : 'test'}`,
        description: 'Physical phone must be on the same office Wi-Fi as your development machine.',
      },
    },
    apk: {
      exists: apkExists,
      version: apkVersion,
      size: apkSizeMb,
      buildMode: isRelease ? 'release' : 'debug',
      filename: apkFilename,
      lastModified,
      downloadPath: `/api/download-apk?version=${apkVersion}&type=${isRelease ? 'release' : 'test'}`,
      staticPath: `/${apkFilename}`,
      directUrl: `${effectiveBase}/${apkFilename}`,
      apiDownloadUrl: `${effectiveBase}/api/download-apk?version=${apkVersion}&type=${isRelease ? 'release' : 'test'}`,
      availableVersions,
      availableReleaseVersions,
    },
    availableVersions,
    availableReleaseVersions,
    backend: {
      port: backendPort,
      baseUrl: isHttps ? 'https://app.fintechcenterfsa.com/api' : `http://${primaryIp}:${backendPort}`,
      mobileAuthUrl: isHttps ? 'https://app.fintechcenterfsa.com/api/mobile/auth/login' : `http://${primaryIp}:${backendPort}/api/mobile/auth/login`,
    },
    clientRequestHost: reqHost,
  });
}
