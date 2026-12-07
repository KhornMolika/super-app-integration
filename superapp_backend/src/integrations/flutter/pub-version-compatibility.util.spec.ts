import {
  arePubConstraintsCompatible,
  buildFlutterCompatibilityChecks,
  checkMiniAppDependenciesAgainstHost,
} from './pub-version-compatibility.util';

describe('pub-version-compatibility.util', () => {
  const hostConstraints: Record<string, string> = {
    flutter: '{"sdk":"flutter"}',
    share_plus: '^13.3.1',
    flutter_riverpod: '^3.4.3',
    go_router: '^18.0.1',
    dio: '^5.11.1',
    fsa_superapp_miniapp_flutter_sdk: '{"path":"packages/fsa-superapp-miniapp-flutter-sdk"}',
  };

  it('detects incompatible major version constraints (e.g. share_plus ^10.0.0 vs ^13.3.1)', () => {
    expect(arePubConstraintsCompatible('^13.3.1', '^10.0.0')).toBe(false);

    const res = checkMiniAppDependenciesAgainstHost(
      { share_plus: '^10.0.0', dio: '^5.11.1' },
      hostConstraints,
      'public_service_comp',
    );
    expect(res.compatible).toBe(false);
    expect(res.conflicts).toHaveLength(1);
    expect(res.conflicts[0].packageName).toBe('share_plus');
    expect(res.message).toContain('Incompatible pub package version');
    expect(res.message).toContain('share_plus: ^13.3.1');
    expect(res.message).toContain('Action:');
  });

  it('allows compatible overlapping constraints and wide ranges', () => {
    expect(arePubConstraintsCompatible('^13.3.1', '^13.0.0')).toBe(true);
    expect(arePubConstraintsCompatible('^13.3.1', '>=10.0.0 <14.0.0')).toBe(true);
    expect(arePubConstraintsCompatible('^13.3.1', 'any')).toBe(true);

    const res = checkMiniAppDependenciesAgainstHost(
      {
        flutter: { sdk: 'flutter' },
        share_plus: '^13.0.0',
        dio: '>=5.0.0 <6.0.0',
        fsa_superapp_miniapp_flutter_sdk: '^0.1.0',
      },
      hostConstraints,
      'my_clean_miniapp',
    );
    expect(res.compatible).toBe(true);
    expect(res.conflicts).toHaveLength(0);
  });

  it('rejects MiniApp package names that collide with SuperApp host packages', () => {
    const res = checkMiniAppDependenciesAgainstHost(
      { dio: '^5.11.1' },
      hostConstraints,
      'mobile_super_app',
    );
    expect(res.compatible).toBe(false);
    expect(res.message).toContain('Incompatible pub package name');
    expect(res.message).toContain('Action:');
  });

  it('rejects local path: dependencies and builds 5-check structured preflight result', () => {
    const depCheck = checkMiniAppDependenciesAgainstHost(
      {
        share_plus: '^10.0.0',
        local_helper: { path: '../local_helper' },
      },
      hostConstraints,
      'public_service_comp',
    );
    expect(depCheck.compatible).toBe(false);
    expect(depCheck.conflicts.map((c) => c.reason)).toEqual([
      'incompatible_version',
      'local_path_dependency',
    ]);

    const preflight = buildFlutterCompatibilityChecks({
      packageName: 'public_service_comp',
      sdkCheck: { compatible: false, hostDartSdk: '3.12.0', message: 'SDK mismatch' },
      depCheck,
      entryCandidates: ['MiniAppEntry'],
      hasMainLibrary: true,
    });
    expect(preflight.compatible).toBe(false);
    expect(preflight.checks).toHaveLength(5);
    expect(preflight.checks.find((c) => c.code === 'DEPENDENCY_CONFLICT')?.suggestion).toContain('share_plus: ^13.3.1');
    expect(preflight.checks.find((c) => c.code === 'LOCAL_PATH_DEP')?.passed).toBe(false);
    expect(preflight.checks.find((c) => c.code === 'DART_SDK_MISMATCH')?.passed).toBe(false);
  });
});
