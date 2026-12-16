import {
  normalizeStoredScanStages,
  normalizeStoredValidationReport,
} from './scan-report-display.helper';

const legacyReport = {
  score: 45,
  status: 'FAILED',
  findings: [
    {
      id: 'HOST_COMPATIBILITY_ERROR',
      title: 'SuperApp Host Compatibility Check Failed',
      category: 'DEPENDENCY',
      engineId: 'dependency_scan',
      severity: 'HIGH',
      description:
        'Dependency resolution failed for MiniApp "ma_flutter_trust_regulator" when merged with SuperApp host. ' +
        'Responsible: MiniApp Developer — update pubspec.yaml. Reason: Resolving dependencies... | ' +
        'Saved credential for "https://192.168.1.6:8443/repository/pub-group/" pub repository requires environment variable named "FSA_PUB_TOKEN" but not defined. | Failed to update packages.',
      recommendation:
        'Align these dependency constraints/compile errors with the SuperApp host, then re-upload and re-scan.',
    },
  ],
  checks: {
    dependency_scan: {
      passed: false,
      details:
        'Dependency resolution failed ... Saved credential ... FSA_PUB_TOKEN ...',
      findings: 0,
    },
    capability_gate: { passed: true, details: 'All capabilities supported.' },
  },
};

const legacyStages = {
  dependency_scan: {
    id: 'dependency_scan',
    status: 'FAILED',
    details: 'Dependency resolution failed ... Saved credential ... FSA_PUB_TOKEN ...',
  },
  sca: {
    id: 'sca',
    status: 'FAILED',
    details: 'Stage failed.',
  },
  capability_gate: {
    id: 'capability_gate',
    status: 'COMPLETED',
    details: 'All capabilities supported.',
  },
};

describe('stored scan report display normalization', () => {
  it('rewrites a legacy host-compatibility finding into the registry-auth format', () => {
    const report = normalizeStoredValidationReport(legacyReport);
    const finding = report.findings[0];
    expect(finding).toMatchObject({
      id: 'PUB_REGISTRY_AUTH_ERROR',
      title: 'Registry credential missing on scan runner',
      severity: 'HIGH',
      category: 'SCAN_ENVIRONMENT',
      engineId: 'dependency_scan',
      metadata: expect.objectContaining({
        missingEnvVar: 'FSA_PUB_TOKEN',
        registryUrl: 'https://192.168.1.6:8443/repository/pub-group/',
        offendingPackages: [],
        conflicts: [],
        responsibleParty: 'PLATFORM',
        responsibleLabel: 'Reviewer / Platform team',
      }),
    });
    expect(finding.description).not.toContain('Saved credential');
    expect(finding.recommendation).toContain('Reviewer / Platform team fix');
    expect(finding.metadata.diagnostics.join(' ')).not.toContain('Saved credential');
    expect(finding).toMatchObject({
      responsibleParty: 'PLATFORM',
      responsibleLabel: 'Reviewer / Platform team',
      whatHappened:
        'Dependency resolution could not start because the scan runner is missing the registry credential environment variable.',
      whyItFailed: expect.arrayContaining([
        expect.stringContaining('FSA_PUB_TOKEN'),
      ]),
      howToFix: [
        'Set FSA_PUB_TOKEN in the backend/Jenkins scan environment.',
        expect.stringContaining('Verify the configured pub registry'),
        'Re-run the security scan.',
      ],
      requesterAction: 'No pubspec.yaml change is required for this error.',
      platformAction:
        'Configure "FSA_PUB_TOKEN" on the scan runner and re-run the scan.',
    });
    expect(report.checks.dependency_scan.details).toContain('FSA_PUB_TOKEN');
    expect(report.checks.dependency_scan.details).not.toContain('Saved credential');
  });

  it('rewrites legacy scan stage details to the same concise failure summary', () => {
    const report = normalizeStoredValidationReport(legacyReport);
    const stages = normalizeStoredScanStages(legacyStages, report);
    expect(stages.dependency_scan).toMatchObject({
      status: 'FAILED',
      details: expect.stringContaining('FSA_PUB_TOKEN'),
    });
    expect(stages.dependency_scan.details).not.toContain('Saved credential');
    expect(stages.sca.details).not.toContain('Saved credential');
    expect(stages.capability_gate.status).toBe('COMPLETED');
  });

  it('adds responsibility metadata to ordinary findings', () => {
    const report = normalizeStoredValidationReport({
      findings: [
        {
          id: 'GITLEAKS_TEST',
          title: 'Hardcoded secret',
          severity: 'HIGH',
          category: 'SECRET',
          description: 'Secret found.',
        },
      ],
    });
    expect(report.findings[0].metadata).toMatchObject({
      responsibleParty: 'REQUESTER',
      responsibleLabel: 'Requester / MiniApp developer',
    });
    expect(report.findings[0]).toMatchObject({
      responsibleParty: 'REQUESTER',
      responsibleLabel: 'Requester / MiniApp developer',
      whatHappened: 'Secret found.',
      requesterAction: expect.any(String),
      platformAction: expect.any(String),
    });
  });

  it('populates whyItFailed and howToFix for a legacy host error with no captured details', () => {
    const report = normalizeStoredValidationReport({
      findings: [
        {
          id: 'HOST_COMPATIBILITY_ERROR',
          title: 'SuperApp Host Compatibility Check Failed',
          category: 'HOST_COMPATIBILITY',
          engineId: 'capability_gate',
          severity: 'HIGH',
          description: 'MiniApp is incompatible with the SuperApp host.',
          recommendation:
            'Align the conflicting package versions and constraints with the SuperApp host, then upload and scan again.',
          metadata: { conflicts: [], offendingPackages: [] },
        },
      ],
    });
    const finding = report.findings[0];
    expect(finding.whyItFailed.length).toBeGreaterThan(0);
    expect(finding.whyItFailed.join(' ')).toContain('No specific conflicting package');
    expect(finding.howToFix.length).toBeGreaterThan(0);
    expect(finding.whatHappened).toBe(
      'The MiniApp could not be resolved against the SuperApp host.',
    );
  });

  it('formats host-compatibility issues with the sample issue sections', () => {
    const report = normalizeStoredValidationReport({
      findings: [
        {
          id: 'HOST_COMPATIBILITY_ERROR',
          title: 'SuperApp Host Compatibility Check Failed',
          category: 'HOST_COMPATIBILITY',
          engineId: 'capability_gate',
          severity: 'HIGH',
          description: 'MiniApp is incompatible with the SuperApp host.',
          recommendation:
            'Align the conflicting package versions and constraints with the SuperApp host, then upload and scan again.',
          metadata: {
            offendingPackages: ['flutter_html', 'csslib'],
            conflicts: [
              'flutter_html requires csslib ^1.0.0',
              'SuperApp host pins csslib ^0.14.0',
            ],
          },
        },
      ],
    });
    const finding = report.findings[0];
    expect(finding).toMatchObject({
      responsibleParty: 'REQUESTER',
      responsibleLabel: 'Requester / MiniApp developer',
      whatHappened:
        'The MiniApp could not be resolved against the SuperApp host.',
      whyItFailed: expect.arrayContaining([
        'flutter_html requires csslib ^1.0.0',
      ]),
      howToFix: [
        'Upgrade or replace flutter_html (or the dependency that pulls it in) with a version compatible with the SuperApp host constraints.',
        'Upgrade or replace csslib (or the dependency that pulls it in) with a version compatible with the SuperApp host constraints.',
        'Run flutter pub get locally and confirm it resolves.',
        'Upload the updated package and re-scan.',
      ],
      requesterAction:
        'Update the MiniApp pubspec.yaml constraints to match the SuperApp host: flutter_html (upgrade or replace), csslib (upgrade or replace).',
      platformAction:
        'No action needed unless the SuperApp host constraints must change.',
    });
  });

  it('names the target host constraint in whyItFailed and howToFix when known', () => {
    const report = normalizeStoredValidationReport({
      findings: [
        {
          id: 'HOST_COMPATIBILITY_ERROR',
          title: 'SuperApp Host Compatibility Check Failed',
          category: 'HOST_COMPATIBILITY',
          engineId: 'capability_gate',
          severity: 'HIGH',
          description: 'MiniApp is incompatible with the SuperApp host.',
          recommendation:
            'Align the conflicting package versions and constraints with the SuperApp host, then upload and scan again.',
          metadata: {
            offendingPackages: ['flutter_html', 'csslib'],
            conflicts: ['flutter_html requires csslib ^1.0.0'],
            hostConstraints: { csslib: '^0.14.0' },
          },
        },
      ],
    });
    const finding = report.findings[0];
    expect(finding.whyItFailed).toEqual(
      expect.arrayContaining([
        'flutter_html requires csslib ^1.0.0',
        'The SuperApp host pins csslib to ^0.14.0.',
      ]),
    );
    expect(finding.howToFix).toEqual([
      'Upgrade or replace flutter_html (or the dependency that pulls it in) with a version compatible with the SuperApp host constraints.',
      'Change csslib in the MiniApp pubspec.yaml (or dependency_overrides) to ^0.14.0 to match the SuperApp host.',
      'Run flutter pub get locally and confirm it resolves.',
      'Upload the updated package and re-scan.',
    ]);
    expect(finding.requesterAction).toBe(
      'Update the MiniApp pubspec.yaml constraints to match the SuperApp host: flutter_html (upgrade or replace), csslib → ^0.14.0.',
    );
  });

  it('keeps platform registry access failures platform-owned with actionable diagnostics', () => {
    const report = normalizeStoredValidationReport({
      findings: [
        {
          id: 'SCAN_REGISTRY_ACCESS_ERROR',
          title: 'Scan runner could not access the package registry',
          category: 'SCAN_ENVIRONMENT',
          engineId: 'capability_gate',
          severity: 'HIGH',
          description:
            'The host compatibility check could not run because the scan runner could not access the package registry. No MiniApp dependency conflict was identified.',
          recommendation:
            'Reviewer / Platform team fix: verify the scan runner can reach and trust the configured package registry, then re-run the scan.',
          metadata: {
            diagnostics: [
              'The scan runner could not reach the package registry at https://192.168.10.28:8443/repository/pub-group while resolving "fsa_hr_miniapp".',
              'Flutter/Dart error: Got TLS error trying to find package fsa_hr_miniapp',
            ],
          },
        },
      ],
    });
    const finding = report.findings[0];
    expect(finding).toMatchObject({
      responsibleParty: 'PLATFORM',
      responsibleLabel: 'Reviewer / Platform team',
      whyItFailed: expect.arrayContaining([
        expect.stringContaining('Got TLS error'),
      ]),
      requesterAction: 'No MiniApp change is required for this error.',
    });
    expect(finding.platformAction).toContain('verify the scan runner');
  });
});
