const ANSI_RE = /\x1b\[[0-9;]*[A-Za-z]/g;

function clip(text: string, max = 700): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** True when a failed-build message only says "it failed" without the cause. */
export function isGenericJenkinsBuildError(message?: string | null): boolean {
  const m = String(message || '').trim();
  if (!m) return true;
  if (/script returned exit code/i.test(m)) return true;
  if (/see the jenkins console/i.test(m)) return true;
  if (/skipped due to earlier failure/i.test(m)) return true;
  if (/^super\s*app fastlane ci build pipeline failed/i.test(m)) return true;
  if (/^jenkins pipeline build ended with/i.test(m)) return true;
  if (/^stage .+ failed\.?$/i.test(m)) return true;
  if (/^super\s*app build failed\.?$/i.test(m)) return true;
  return false;
}

/**
 * Turns a Jenkins console log into the concrete reason an admin can act on:
 * the preflight `ERROR:` line, the Gradle task/dependency/connection failure,
 * or the Dart/pub solver error. Generic "script returned exit code 1" lines
 * are ignored whenever a real cause exists.
 */
export function extractJenkinsFailureReason(
  consoleText?: string | null,
  fallback?: string | null,
): string {
  const cleaned = String(consoleText || '')
    .replace(ANSI_RE, '')
    .replace(/\r/g, '');
  const all = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const useful = all.filter(
    (l) =>
      !l.startsWith('+') &&
      !l.startsWith('[Pipeline]') &&
      !l.startsWith('Finished:') &&
      !l.startsWith('Started by ') &&
      !/^at\s+[\w.$]+\(/.test(l) &&
      !/^ERROR:\s*script returned exit code/i.test(l),
  );

  // 1. Explicit error lines (Jenkins error(...) calls, sync_miniapps tool errors)
  const explicitErrors = useful
    .map((line, index) => ({ line, index }))
    .filter(
      ({ line }) =>
        /^(?:ERROR|sync_miniapps):\s+\S/i.test(line) &&
        !/script returned exit code/i.test(line),
    );
  if (explicitErrors.length) {
    const { line, index } = explicitErrors[explicitErrors.length - 1];
    const parts = [line];
    if (line.endsWith(':')) {
      for (let i = index + 1; i < useful.length && parts.length < 4; i++) {
        const next = useful[i];
        if (/^(ERROR:|Finished:|\[Pipeline\])/i.test(next)) break;
        parts.push(next);
      }
    }
    return clip(parts.join(' | '));
  }

  // 2. Gradle failure block (image_cropper/JitPack, compile errors, ...)
  const gradleStart = useful.findIndex((line) =>
    /^(?:FAILURE: Build failed with an exception|\*\s*What went wrong:)/i.test(line),
  );
  if (gradleStart >= 0) {
    const block = useful.slice(
      gradleStart,
      Math.min(useful.length, gradleStart + 60),
    );
    const picked: string[] = [];
    for (const raw of block) {
      if (/^(\*\s*Try:|\*\s*Exception is:|BUILD FAILED)/i.test(raw)) break;
      const line = raw.replace(/^>+\s*/, '');
      if (
        /^(?:Execution failed for task|Could not resolve (?!all files)[A-Za-z0-9_.:-]+|Could not GET |Could not get resource |Got socket exception|Connection reset|UnknownHostException|Could not download|Could not find )/i.test(
          line,
        )
      ) {
        if (!picked.includes(line)) picked.push(line);
      }
    }
    if (picked.length) return clip(picked.slice(0, 5).join(' | '));

    const whatWrong = block.findIndex((l) => /^(?:\*\s*)?What went wrong:/i.test(l));
    if (whatWrong >= 0) {
      const reason = block
        .slice(whatWrong + 1, whatWrong + 4)
        .map((l) => l.replace(/^>+\s*/, ''))
        .join(' ');
      if (reason) return clip(reason);
    }
  }

  // 3. Dart / pub solver and network errors
  const specificPatterns = [
    /version solving failed/i,
    /^Because .+ depends on/i,
    /^So, because /i,
    /requires SDK version/i,
    /pub get failed/i,
    /Could not (?:resolve|find|fetch|download|GET|get resource)/i,
    /^Error:\s+/,
    /^Target .* failed/i,
    /Got socket error|SocketException|HandshakeException|Failed host lookup|CERTIFICATE_VERIFY_FAILED|Connection refused/i,
    /Connection reset|UnknownHostException|timed out|No route to host|No matching version found/i,
  ];
  const specific = useful.filter((line) =>
    specificPatterns.some((re) => re.test(line)),
  );
  if (specific.length) {
    const unique = Array.from(new Set(specific));
    return clip(unique.slice(-4).join(' | '));
  }

  if (fallback && !isGenericJenkinsBuildError(fallback)) {
    return clip(fallback);
  }

  const generic = useful.filter(
    (line) =>
      /(?:FAILURE|ERROR|Exception|failed)/i.test(line) &&
      !/script returned exit code/i.test(line),
  );
  if (generic.length) return clip(Array.from(new Set(generic)).slice(-2).join(' | '));

  return clip(fallback || 'Jenkins build failed.');
}
