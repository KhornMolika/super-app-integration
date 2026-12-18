import {
  extractJenkinsFailureReason,
  isGenericJenkinsBuildError,
} from './jenkins-failure.util';

describe('jenkins-failure.util', () => {
  it('extracts the preflight skipped mini app reason instead of the exit code', () => {
    const consoleText = `
[Pipeline] sh
+ set -e +x
ERROR: debug build skipped mini app for unexpected reason: {"appId":"ma_flutter_trust_regulator","reason":"package registry URL is not valid: \\"http://localhost:8081/repository/pub-group\\""}
[Pipeline] }
ERROR: script returned exit code 1
Finished: FAILURE
`;
    const reason = extractJenkinsFailureReason(consoleText);
    expect(reason).toContain('ma_flutter_trust_regulator');
    expect(reason).toContain('package registry URL is not valid');
    expect(reason).not.toContain('script returned exit code');
  });

  it('extracts the Gradle task and JitPack dependency cause', () => {
    const consoleText = `
* What went wrong:
Execution failed for task ':image_cropper:compileReleaseJavaWithJavac'.
> Could not resolve all files for configuration ':image_cropper:releaseCompileClasspath'.
   > Could not resolve com.github.Yalantis:ucrop:2.2.11.
      > Could not GET 'https://jitpack.io/com/github/Yalantis/ucrop/2.2.11/ucrop-2.2.11.pom'.
         > Got socket exception during request. It might be caused by SSL misconfiguration
            > Connection reset
* Try:
> Run with --stacktrace option to get the stack trace.
BUILD FAILED in 7m 43s
`;
    const reason = extractJenkinsFailureReason(consoleText);
    expect(reason).toContain("Execution failed for task ':image_cropper:compileReleaseJavaWithJavac'");
    expect(reason).toContain('com.github.Yalantis:ucrop:2.2.11');
    expect(reason).toContain('Connection reset');
  });

  it('extracts a Dart dependency solver conflict', () => {
    const consoleText = `
Because fsa_hr_miniapp depends on flutter_html ^3.0.0 which depends on csslib ^1.0.0, csslib ^1.0.0 is required.
So, because fsa_hr_miniapp depends on both csslib ^1.0.0 and csslib ^0.14.0, version solving failed.
pub get failed (1; So, because fsa_hr_miniapp depends on both csslib ^1.0.0 and csslib ^0.14.0, version solving failed.)
`;
    const reason = extractJenkinsFailureReason(consoleText);
    expect(reason).toContain('Because fsa_hr_miniapp depends on flutter_html');
    expect(reason).toContain('csslib');
    expect(reason).toContain('version solving failed');
  });

  it('extracts a Dart pub network failure', () => {
    const consoleText = `
Resolving dependencies...
Got socket error trying to find package fsa_hr_miniapp at https://192.168.10.28:8443/repository/pub-group/.
Failed to update packages.
ERROR: script returned exit code 69
Finished: FAILURE
`;
    const reason = extractJenkinsFailureReason(consoleText);
    expect(reason).toContain('Got socket error trying to find package fsa_hr_miniapp');
    expect(reason).not.toContain('script returned exit code');
  });

  it('extracts the sync_miniapps tool error', () => {
    const consoleText = `
[Pipeline] sh
+ set -e +x
sync_miniapps: fsa_hr_miniapp: unsupported registry URL
[Pipeline] }
ERROR: script returned exit code 1
Finished: FAILURE
`;
    const reason = extractJenkinsFailureReason(consoleText);
    expect(reason).toContain('fsa_hr_miniapp: unsupported registry URL');
    expect(reason).not.toContain('script returned exit code');
  });

  it('flags generic fallback messages and keeps specific ones', () => {
    expect(isGenericJenkinsBuildError('1. Pre-Flight: script returned exit code 1')).toBe(true);
    expect(isGenericJenkinsBuildError('Super App build failed. See the Jenkins console for details.')).toBe(true);
    expect(isGenericJenkinsBuildError('Stage "2. Compile APK" skipped due to earlier failure(s) | Stage "3. Publish" skipped due to earlier failure(s)')).toBe(true);
    expect(isGenericJenkinsBuildError('Could not resolve com.github.Yalantis:ucrop:2.2.11')).toBe(false);
  });
});
