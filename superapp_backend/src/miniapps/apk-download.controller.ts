import {
  Controller,
  Get,
  Query,
  Param,
  Res,
  Logger,
  Headers,
} from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'stream';
import * as fs from 'fs';
import * as path from 'path';
import { BypassTransform } from '../common/decorators/bypass-transform.decorator';

@BypassTransform()
@Controller(['download-apk', 'api/download-apk'])
export class ApkDownloadController {
  private readonly logger = new Logger(ApkDownloadController.name);

  @Get()
  async downloadApkByQuery(
    @Query('type') typeQuery: string,
    @Query('version') versionQuery: string,
    @Query('appName') appNameQuery: string,
    @Res() res: Response,
    @Headers('range') range?: string,
  ) {
    return this.handleStreamApk(typeQuery, versionQuery, res, range);
  }

  @Get(':filename')
  async downloadApkByFilename(
    @Param('filename') filenameParam: string,
    @Res() res: Response,
    @Headers('range') range?: string,
  ) {
    const match = filenameParam?.match(
      /superapp-(test|release)-(v?\d+\.\d+\.\d+)\.apk/i,
    );
    const type = match ? match[1].toLowerCase() : 'test';
    const version = match ? match[2] : 'v0.2.5';
    return this.handleStreamApk(type, version, res, range);
  }

  private async handleStreamApk(
    typeQuery: string | undefined,
    versionQuery: string | undefined,
    res: Response,
    range?: string,
  ) {
    const isRelease = typeQuery?.trim().toLowerCase() === 'release';
    const repoName = isRelease ? 'apk-releases' : 'apk-test-builds';
    const rawVer = (versionQuery || 'v0.2.5').trim();
    // Only plain semantic versions reach the Nexus URL
    if (!/^v?\d+\.\d+\.\d+$/i.test(rawVer)) {
      return res.status(400).json({
        statusCode: 400,
        error: 'Bad Request',
        message: 'version must look like v1.2.3',
      });
    }
    const unprefixedVer = rawVer.replace(/^v(?=\d)/i, '');
    const normVer =
      rawVer.startsWith('v') || rawVer.startsWith('V')
        ? `v${unprefixedVer}`
        : `v${unprefixedVer}`;
    const standardizedFilename = isRelease
      ? `superapp-release-${normVer}.apk`
      : `superapp-test-${normVer}-arm64-v8a.apk`;

    const nexusBase = (
      process.env.NEXUS_INTERNAL_URL ||
      process.env.NEXUS_BASE_URL ||
      process.env.NEXUS_URL ||
      'http://localhost:8081'
    ).replace(/\/+$/, '');

    const nexusUser =
      process.env.NEXUS_ADMIN_USER ||
      process.env.NEXUS_USER ||
      process.env.NEXUS_USERNAME ||
      'admin';
    const nexusPass =
      process.env.NEXUS_ADMIN_PASSWORD || process.env.NEXUS_PASSWORD || '';
    const b64 = nexusPass
      ? Buffer.from(`${nexusUser}:${nexusPass}`).toString('base64')
      : '';

    const versionDirs = Array.from(
      new Set([normVer, unprefixedVer].filter(Boolean)),
    );
    const candidateUrls = isRelease
      ? Array.from(
          new Set(
            versionDirs.flatMap((verDir) => [
              `${nexusBase}/repository/${repoName}/superapp/${verDir}/${standardizedFilename}`,
              `${nexusBase}/repository/${repoName}/superapp/${verDir}/superapp-release-${normVer}-arm64-v8a.apk`,
              `${nexusBase}/repository/${repoName}/superapp/${verDir}/app-release.apk`,
            ]),
          ),
        )
      : [
          `${nexusBase}/repository/${repoName}/superapp/${normVer}/${standardizedFilename}`,
          `${nexusBase}/repository/${repoName}/superapp/${normVer}/superapp-test-${normVer}.apk`,
          `${nexusBase}/repository/${repoName}/superapp/${normVer}/app-debug.apk`,
          // No "latest" fallback: an unknown version must 404, not serve a
          // different build under the requested version's file name.
        ];

    let upstreamFailure: { status?: number; message: string } | null = null;

    for (const url of candidateUrls) {
      try {
        const headers: Record<string, string> = { cache: 'no-store' };
        if (b64) {
          headers['Authorization'] = `Basic ${b64}`;
        }
        // Resumable downloads: pass a single byte range through to Nexus
        if (range && /^bytes=\d*-\d*$/.test(range)) headers['Range'] = range;
        const upstreamRes = await fetch(url, {
          headers,
          cache: 'no-store',
        });

        if (upstreamRes.ok) {
          res.setHeader(
            'Content-Type',
            'application/vnd.android.package-archive',
          );
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${standardizedFilename}"`,
          );

          const len = upstreamRes.headers.get('content-length');
          if (len) res.setHeader('Content-Length', len);
          res.setHeader('Accept-Ranges', 'bytes');
          if (upstreamRes.status === 206) {
            const contentRange = upstreamRes.headers.get('content-range');
            if (contentRange) res.setHeader('Content-Range', contentRange);
            res.status(206);
          }

          if (upstreamRes.body) {
            const nodeStream = Readable.fromWeb(upstreamRes.body as any);
            return nodeStream.pipe(res);
          } else {
            const buf = await upstreamRes.arrayBuffer();
            return res.send(Buffer.from(buf));
          }
        }

        if (upstreamRes.status >= 500) {
          upstreamFailure = {
            status: upstreamRes.status,
            message: `Nexus returned HTTP ${upstreamRes.status}`,
          };
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        upstreamFailure = { message: msg };
        this.logger.debug(`Could not stream from ${url}: ${msg}`);
      }
    }

    // Local disk fallback for development only: on a deployed server it would
    // hand out an arbitrary build labelled with whatever version was asked for.
    if (!isRelease && process.env.NODE_ENV !== 'production') {
      const localFallbackPath = path.resolve(
        process.cwd(),
        '../superapp_backoffice/public/superapp-test.apk',
      );
      if (fs.existsSync(localFallbackPath)) {
        const stats = fs.statSync(localFallbackPath);
        const buf = fs.readFileSync(localFallbackPath);
        res.setHeader(
          'Content-Type',
          'application/vnd.android.package-archive',
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${standardizedFilename}"`,
        );
        res.setHeader('Content-Length', stats.size);
        return res.send(buf);
      }
    }

    if (upstreamFailure) {
      this.logger.error(
        `Upstream Nexus error while fetching ${isRelease ? 'release' : 'test'} APK "${standardizedFilename}" (${normVer}): ${upstreamFailure.message}`,
      );
      res.setHeader('Content-Type', 'application/json');
      return res.status(502).json({
        statusCode: 502,
        error: 'Bad Gateway',
        message: `Failed to retrieve ${isRelease ? 'release' : 'test'} APK "${standardizedFilename}" (${normVer}) from Nexus: ${upstreamFailure.message}`,
      });
    }

    // Real artifact check: If not found on Nexus or disk, return 404
    this.logger.warn(
      `APK artifact "${standardizedFilename}" (version ${normVer}, repo ${repoName}) not found on Nexus or local storage.`,
    );
    res.setHeader('Content-Type', 'application/json');
    return res.status(404).json({
      statusCode: 404,
      error: 'Not Found',
      message: isRelease
        ? `Release APK binary "${standardizedFilename}" (version ${normVer}) was not found in Nexus repository "${repoName}". Verify the release build completed and uploaded the APK.`
        : `APK binary "${standardizedFilename}" not found on repository storage. Please verify CI/CD build completion.`,
    });
  }
}
