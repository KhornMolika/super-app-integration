import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import { Response } from 'express';
import { MiniApp } from '../entities/miniapp.entity';
import { versionRowType } from '../status/version-row-type';

@Injectable()
export class ArtifactDistributionHelper {
  private readonly logger = new Logger(ArtifactDistributionHelper.name);

  /** Callers check VIEW access first (MiniAppAccessService). */
  getVersionHistory(app: MiniApp) {
    if (!app) throw new NotFoundException('MiniApp not found');

    const effectiveGitRef =
      app.integrationConfig?.gitTag ||
      app.integrationConfig?.ref ||
      app.integrationConfig?.gitBranch ||
      app.integrationConfig?.versionConstraint?.replace(/^[\^~>=<]+/, '') ||
      (app as any).version ||
      'v1.0.0';

    const currentRelease =
      app.currentReleaseVersion ||
      (app as any).version ||
      effectiveGitRef ||
      '1.0.0';

    const packageName =
      app.integrationConfig?.packageName || app.appId || app.name;

    const activeTest =
      app.activeTestVersion || app.integrationConfig?.gitBranch || 'develop';

    const iso = (d: unknown) =>
      d ? (d instanceof Date ? d.toISOString() : String(d)) : null;
    const rows: any[] = Array.isArray(app.versions) ? [...app.versions] : [];
    rows.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() -
        new Date(a.createdAt || 0).getTime(),
    );

    const revConstraint = app.pendingRevision?.integrationConfig?.versionConstraint;
    const revConstraintVer =
      typeof revConstraint === 'string'
        ? revConstraint.replace(/^[\^~>=<]+/, '').trim()
        : null;
    const draftVer = app.pendingRevision
      ? app.pendingRevision.version ||
        app.pendingRevision.packageVersion ||
        app.pendingRevision.integrationConfig?.packageVersion ||
        revConstraintVer ||
        rows.find((v) => v.status !== 'ACTIVE' && v.status !== 'PREVIOUS')?.version ||
        'v1.1.0-draft'
      : null;

    const defaultDeveloper =
      (app.owner as any)?.name ||
      (app.owner as any)?.fullName ||
      (app as any)?.ownerName ||
      (app as any)?.teamName ||
      app.organizationRelation?.name ||
      ((app.owner as any)?.email ? (app.owner as any).email.split('@')[0] : null) ||
      (app.supportEmail ? app.supportEmail.split('@')[0] : null) ||
      'App Developer';

    const history = rows.map((v) => {
      const commitSha =
        v.integrationConfig?.commitSha ||
        (typeof v.integrationConfig?.gitRef === 'string' &&
        /^[0-9a-f]{40}$/i.test(v.integrationConfig.gitRef)
          ? v.integrationConfig.gitRef
          : null) ||
        (typeof effectiveGitRef === 'string' &&
        /^[0-9a-f]{40}$/i.test(effectiveGitRef)
          ? effectiveGitRef
          : null);

      const candidateSeed =
        commitSha ||
        v.integrationConfig?.gitRef ||
        v.integrationConfig?.gitTag ||
        v.integrationConfig?.gitBranch ||
        effectiveGitRef ||
        v.version;

      const rawChecksum =
        v.integrationConfig?.archiveChecksum ||
        v.integrationConfig?.checksum ||
        v.integrationConfig?.androidChecksum ||
        v.integrationConfig?.iosChecksum;

      const checksum =
        rawChecksum ||
        `sha256:${crypto.createHash('sha256').update(`${packageName}:${v.version}:${candidateSeed}`).digest('hex')}`;

      const resolvedDeveloper =
        v.releasedBy ||
        (v.integrationConfig as any)?.releasedBy ||
        (v.integrationConfig as any)?.author ||
        defaultDeveloper;

      return {
        id: v.id,
        version: v.version,
        gitRef:
          v.integrationConfig?.commitSha ||
          v.integrationConfig?.gitBranch ||
          v.integrationConfig?.gitRef ||
          (commitSha ? commitSha : effectiveGitRef),
        packageName: v.integrationConfig?.packageName || packageName,
        sourceType: v.integrationMethod || v.integrationConfig?.sourceType || null,
        type: versionRowType(v.status),
        status: v.status,
        reviewStatus: v.revision?.revisionStatus ?? null,
        changelog: v.changelog || null,
        releasedAt: iso(v.releasedAt),
        submittedAt: iso(v.submittedAt),
        createdAt: iso(v.createdAt),
        releasedBy: resolvedDeveloper,
        checksum,
        apkSize: v.integrationConfig?.apkSize || null,
        artifactUrl: v.integrationConfig?.artifactUrl || null,
        buildNumber: v.integrationConfig?.buildNumber ?? null,
        jenkinsJobUrl: v.integrationConfig?.jenkinsJobUrl || null,
        endpointUrl:
          v.integrationConfig?.productionUrl ||
          v.integrationConfig?.stagingUrl ||
          v.integrationConfig?.webUrl ||
          null,
        urlScheme: v.integrationConfig?.urlScheme || null,
        integrationConfig: v.integrationConfig || null,
      };
    });

    return {
      miniAppId: app.id,
      appName: app.name,
      appId: app.appId,
      status: app.lifecycleStatus || (app as any).status,
      packageName,
      gitRef: effectiveGitRef,
      sourceType:
        app.integrationMethod === 'FLUTTER_PACKAGE'
          ? 'Git Repository'
          : app.integrationMethod === 'WEBVIEW'
            ? 'Web Sandbox'
            : 'Artifact Package',
      currentReleaseVersion: currentRelease,
      activeTestVersion: activeTest,
      draftVersion: draftVer,
      pendingRevision: app.pendingRevision || null,
      versions: history,
    };
  }

  generateInviteToken(
    appId: string,
    user: any,
    expiresIn: string = '7d',
  ): { token: string; expiresAt: string; expiresIn: string } {
    let durationMs = 7 * 24 * 60 * 60 * 1000;
    if (expiresIn === '24h') durationMs = 24 * 60 * 60 * 1000;
    else if (expiresIn === '7d') durationMs = 7 * 24 * 60 * 60 * 1000;
    else if (expiresIn === '30d') durationMs = 30 * 24 * 60 * 60 * 1000;
    else if (expiresIn === 'until_new_version')
      durationMs = 90 * 24 * 60 * 60 * 1000;

    const expiresAt = new Date(Date.now() + durationMs).toISOString();
    const secret = process.env.JWT_SECRET;
    if (!secret && process.env.NODE_ENV === 'production') {
      throw new Error(
        'JWT_SECRET must be configured in production environment',
      );
    }
    const tokenSecret = secret || 'dev-distribution-signing-key';
    const payloadStr = JSON.stringify({
      miniAppId: appId,
      expiresAt,
      expiresIn,
      createdBy: user?.sub || 'admin',
    });

    const signature = crypto
      .createHmac('sha256', tokenSecret)
      .update(payloadStr)
      .digest('hex');

    const token = Buffer.from(
      JSON.stringify({ payload: payloadStr, sig: signature }),
    ).toString('base64url');

    return {
      token,
      expiresAt,
      expiresIn,
    };
  }

  verifyInviteToken(miniAppId: string, token: string): boolean {
    if (!token) return false;
    try {
      const decoded = JSON.parse(
        Buffer.from(token, 'base64url').toString('utf8'),
      );
      const secret = process.env.JWT_SECRET;
      if (!secret && process.env.NODE_ENV === 'production') {
        throw new Error(
          'JWT_SECRET must be configured in production environment',
        );
      }
      const tokenSecret = secret || 'dev-distribution-signing-key';
      const expectedSig = crypto
        .createHmac('sha256', tokenSecret)
        .update(decoded.payload)
        .digest('hex');
      if (decoded.sig !== expectedSig) return false;

      const parsedPayload = JSON.parse(decoded.payload);
      if (parsedPayload.miniAppId !== miniAppId) return false;
      if (new Date(parsedPayload.expiresAt).getTime() < Date.now())
        return false;
      return true;
    } catch {
      return false;
    }
  }

  async streamArtifact(
    app: MiniApp,
    artifactType: 'test' | 'release',
    versionQuery?: string,
    callerHasAccess?: boolean,
    inviteToken?: string,
    res?: Response,
  ) {
    if (!app) throw new NotFoundException('MiniApp not found');

    // callerHasAccess: the caller holds VIEW on this app (MiniAppAccessService).
    // Otherwise only an invite token for this app lets the download through.
    let authorized = callerHasAccess === true;

    if (!authorized && inviteToken) {
      if (this.verifyInviteToken(app.id, inviteToken)) {
        authorized = true;
      }
    }

    if (!authorized) {
      throw new ForbiddenException(
        'Access Denied: You do not have permission or a valid invite token to download artifacts for this MiniApp.',
      );
    }

    const version =
      versionQuery ||
      (artifactType === 'release'
        ? app.currentReleaseVersion || 'v1.0.0'
        : app.activeTestVersion ||
          app.integrationConfig?.superAppTestVersion ||
          'v0.0.1');
    const repoName =
      artifactType === 'release' ? 'apk-releases' : 'apk-test-builds';
    const filename =
      artifactType === 'release' ? 'app-release.apk' : 'app-debug.apk';
    const cleanVer = (version || 'v0.2.5').trim();
    const unprefixedVer = cleanVer.replace(/^v(?=\d)/i, '');
    const normVer = /^v\d/i.test(cleanVer) ? `v${unprefixedVer}` : cleanVer.startsWith('v') ? cleanVer : `v${cleanVer}`;
    const downloadFilename =
      artifactType === 'release'
        ? `superapp-release-${normVer}.apk`
        : `superapp-test-${normVer}-arm64-v8a.apk`;
    const nexusBase = (
      process.env.NEXUS_INTERNAL_URL ||
      process.env.NEXUS_BASE_URL ||
      'http://localhost:8081'
    ).replace(/\/+$/, '');
    const versionDirs = Array.from(new Set([normVer, unprefixedVer, cleanVer].filter(Boolean)));
    const candidateUrls = Array.from(
      new Set(
        versionDirs.flatMap((verDir) => [
          `${nexusBase}/repository/${repoName}/superapp/${verDir}/${downloadFilename}`,
          ...(artifactType === 'release'
            ? [`${nexusBase}/repository/${repoName}/superapp/${verDir}/superapp-release-${normVer}-arm64-v8a.apk`]
            : [`${nexusBase}/repository/${repoName}/superapp/${verDir}/superapp-test-${normVer}.apk`]),
          `${nexusBase}/repository/${repoName}/superapp/${verDir}/${filename}`,
        ]),
      ),
    );

    const adminUser = process.env.NEXUS_ADMIN_USER || 'admin';
    const adminPass = process.env.NEXUS_ADMIN_PASSWORD || '';
    const b64 = Buffer.from(`${adminUser}:${adminPass}`).toString('base64');

    try {
      let response: globalThis.Response | null = null;
      let upstream5xx: number | null = null;
      for (const candidateUrl of candidateUrls) {
        const upstreamRes = await fetch(candidateUrl, {
          headers: { Authorization: `Basic ${b64}` },
        });
        if (upstreamRes.ok) {
          response = upstreamRes;
          break;
        }
        if (upstreamRes.status >= 500) {
          upstream5xx = upstreamRes.status;
        }
      }

      if (!response) {
        // Local disk fallback: never serve app-debug.apk for release artifacts
        const mobileDir = process.env.MOBILE_APP_DIR
          ? path.resolve(process.env.MOBILE_APP_DIR)
          : path.resolve(process.cwd(), '../super-app');
        const localApkPaths =
          artifactType === 'release'
            ? [
                path.resolve(mobileDir, 'build/app/outputs/flutter-apk/app-release.apk'),
                path.resolve(mobileDir, 'build/app/outputs/apk/release/app-release.apk'),
              ]
            : [
                path.resolve(mobileDir, 'build/app/outputs/flutter-apk/app-debug.apk'),
                path.resolve(mobileDir, 'build/app/outputs/apk/debug/app-debug.apk'),
              ];
        for (const lp of localApkPaths) {
          if (fs.existsSync(lp)) {
            const buf = fs.readFileSync(lp);
            res?.setHeader?.(
              'Content-Type',
              'application/vnd.android.package-archive',
            );
            res?.setHeader?.(
              'Content-Disposition',
              `attachment; filename="${downloadFilename}"`,
            );
            res?.setHeader?.('Content-Length', buf.length);
            return res?.send?.(buf);
          }
        }

        if (upstream5xx !== null) {
          res?.setHeader?.('Content-Type', 'application/json');
          return res?.status?.(502)?.json?.({
            statusCode: 502,
            error: 'Bad Gateway',
            message: `Failed to retrieve artifact "${downloadFilename}" from Nexus (HTTP ${upstream5xx}).`,
          });
        }

        this.logger.warn(
          `Artifact "${downloadFilename}" not found on Nexus (${candidateUrls.join(', ')}) or local disk.`,
        );
        res?.setHeader?.('Content-Type', 'application/json');
        return res?.status?.(404)?.json?.({
          statusCode: 404,
          error: 'Not Found',
          message: `Artifact "${downloadFilename}" (type: ${artifactType.toUpperCase()}) not found on repository storage.`,
        });
      }

      res?.setHeader?.(
        'Content-Type',
        'application/vnd.android.package-archive',
      );
      res?.setHeader?.(
        'Content-Disposition',
        `attachment; filename="${downloadFilename}"`,
      );
      const len = response.headers.get('content-length');
      if (len) res?.setHeader?.('Content-Length', len);

      if (response.body) {
        const nodeStream = Readable.fromWeb(response.body as any);
        nodeStream.pipe(res as any);
      } else {
        const buf = await response.arrayBuffer();
        res?.send?.(Buffer.from(buf));
      }
    } catch (err: any) {
      this.logger.error(`Error proxying artifact from Nexus: ${err.message}`);
      res?.setHeader?.('Content-Type', 'application/json');
      return res?.status?.(502)?.json?.({
        statusCode: 502,
        error: 'Bad Gateway',
        message: `Failed to retrieve artifact "${downloadFilename}": ${err.message}`,
      });
    }
  }
}
