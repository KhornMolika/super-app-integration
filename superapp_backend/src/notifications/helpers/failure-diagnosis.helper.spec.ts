import {
  buildFailureDiagnosis,
  failureNotificationMetadata,
  formatFailureMessage,
} from './failure-diagnosis.helper';
import { TelegramCardHelper } from '../channels/helpers/telegram-card.helper';
import { MailTemplateHelper } from '../channels/helpers/mail-template.helper';

describe('failure diagnosis', () => {
  const groovyError =
    "Automated security scan for \"Khmer OCR\" failed: org.codehaus.groovy.control.MultipleCompilationErrorsException: startup failed: | WorkflowScript: 428: unexpected char: '\\' @ line 428, column 121. | Finished: FAILURE";

  it('classifies a Jenkins Groovy error as a platform scan pipeline failure', () => {
    const diagnosis = buildFailureDiagnosis({
      stage: 'SCAN',
      appName: 'Khmer OCR',
      errorMessage: groovyError,
    });

    expect(diagnosis.code).toBe('SCAN_PIPELINE_SCRIPT_ERROR');
    expect(diagnosis.title).toBe('Security scan could not start');
    expect(diagnosis.causes.join(' ')).toMatch(/platform pipeline problem/i);
    expect(
      diagnosis.fixes.find((fix) => fix.audience === 'DEVELOPER')?.text,
    ).toMatch(/No app change is needed/i);
    expect(
      diagnosis.fixes.find((fix) => fix.audience === 'PLATFORM')?.text,
    ).toMatch(/Fix the pipeline script/i);
    expect(diagnosis.technicalDetails).toContain('WorkflowScript');
  });

  it('classifies a package registry socket error with the package and registry host', () => {
    const error =
      'SuperApp Fastlane CI build pipeline (superapp v1.0.2, release) failed: 2. Compile APK: Resolving dependencies... | Got socket error trying to find package fsa_hr_miniapp at https://192.168.10.28:8443/repository/pub-group/. | Failed to update packages.';

    const diagnosis = buildFailureDiagnosis({
      stage: 'BUILD',
      appName: 'Flutter Artifact',
      version: 'v1.0.2',
      buildType: 'release',
      errorMessage: error,
    });

    expect(diagnosis.code).toBe('BUILD_PACKAGE_REGISTRY_UNREACHABLE');
    expect(diagnosis.title).toBe('Release build could not download a Flutter package');
    expect(diagnosis.summary).toContain('fsa_hr_miniapp');
    expect(diagnosis.summary).toContain('https://192.168.10.28:8443');
    expect(diagnosis.causes.join(' ')).toMatch(/network, DNS, firewall, or TLS/i);
    expect(diagnosis.fixes.map((fix) => fix.audience)).toEqual([
      'PLATFORM',
      'DEVELOPER',
    ]);
  });

  it('lists offending packages for a SuperApp host compatibility failure', () => {
    const diagnosis = buildFailureDiagnosis({
      stage: 'HOST_COMPATIBILITY',
      appName: 'Khmer OCR',
      errorMessage: 'Version solving failed',
      offendingPackages: ['http', 'intl'],
      conflicts: ['http 1.5.0 requires intl ^0.20.0 while host pins 0.19.0'],
    });

    expect(diagnosis.code).toBe('HOST_COMPATIBILITY_ERROR');
    expect(diagnosis.causes.join(' ')).toContain('http, intl');
    expect(diagnosis.causes.join(' ')).toContain('http 1.5.0 requires intl');
    expect(diagnosis.fixes[0].text).toMatch(/Align the listed package versions/i);
  });

  it('labels the platform app as FSA SuperApp in failure cards and summaries', () => {
    const diagnosis = buildFailureDiagnosis({
      stage: 'BUILD',
      appName: 'superapp',
      version: 'v1.0.1',
      buildType: 'release',
      errorMessage:
        'Got socket error trying to find package nfc_manager at https://pub.dev.',
    });
    expect(diagnosis.summary).toContain('"FSA SuperApp"');

    const card = TelegramCardHelper.buildRichCard(
      'Build failed',
      formatFailureMessage(diagnosis),
      'BUILD_FAILED',
      undefined,
      failureNotificationMetadata(diagnosis, {
        appName: 'superapp',
        version: 'v1.0.1',
      }),
      'http://localhost:3002',
    );
    expect(card.text).toContain('App:</b> FSA SuperApp');
    expect(card.text).not.toContain('App:</b> superapp');
  });

  it('renders the same diagnosis for Telegram and email without raw-only cards', () => {
    const diagnosis = buildFailureDiagnosis({
      stage: 'BUILD',
      appName: 'Flutter Artifact',
      version: 'v1.0.2',
      buildType: 'release',
      errorMessage:
        'Got socket error trying to find package fsa_hr_miniapp at https://192.168.10.28:8443/repository/pub-group/.',
      detailsUrl: 'http://localhost:3002/miniapps/app-1',
    });
    const metadata = failureNotificationMetadata(diagnosis, {
      appName: 'Flutter Artifact',
      version: 'v1.0.2',
    });

    const card = TelegramCardHelper.buildRichCard(
      'Build failed',
      formatFailureMessage(diagnosis),
      'BUILD_FAILED',
      'Flutter Artifact',
      metadata,
      'http://localhost:3002',
    );
    expect(card.text).toContain('What happened');
    expect(card.text).toContain('Why');
    expect(card.text).toContain('Recommended fix');
    expect(card.text).toContain('Platform:');
    expect(card.text).not.toContain('WorkflowScript');

    const email = MailTemplateHelper.renderFailureDiagnosisEmail(
      'Flutter Artifact',
      'v1.0.2',
      diagnosis,
      'http://localhost:3002/miniapps/app-1',
    );
    expect(email.subject).toContain('Release build could not download a Flutter package');
    expect(email.html).toContain('What happened');
    expect(email.html).toContain('Why');
    expect(email.html).toContain('Recommended fix');
    expect(email.html).toContain('fsa_hr_miniapp');
  });
});
