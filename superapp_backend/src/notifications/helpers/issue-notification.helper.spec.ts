import {
  buildIssueNotificationModel,
  formatIssueNotificationMessage,
  issueNotificationMetadata,
} from './issue-notification.helper';
import { buildFailureDiagnosis, failureNotificationMetadata } from './failure-diagnosis.helper';
import { TelegramCardHelper } from '../channels/helpers/telegram-card.helper';
import { MailTemplateHelper } from '../channels/helpers/mail-template.helper';

const registryFinding = {
  id: 'PUB_REGISTRY_AUTH_ERROR',
  severity: 'HIGH',
  category: 'SCAN_ENVIRONMENT',
  engineId: 'dependency_scan',
  title: 'Registry credential missing on scan runner',
  description:
    'Dependency resolution could not run because the scan runner has no value for environment variable "FSA_PUB_TOKEN" (needed for the package registry at https://192.168.1.6:8443/repository/pub-group/). This is a scan environment configuration problem, not a dependency conflict or a defect in the MiniApp.',
  recommendation:
    'Reviewer / Platform team fix: set "FSA_PUB_TOKEN" in the backend and Jenkins scan environment (the pub gateway token), confirm the registry at https://192.168.1.6:8443/repository/pub-group/ is reachable, then re-run the scan. Requester / MiniApp developer: no pubspec.yaml change is required for this error.',
  metadata: {
    missingEnvVar: 'FSA_PUB_TOKEN',
    registryUrl: 'https://192.168.1.6:8443/repository/pub-group/',
    diagnostics: [
      'Saved credential for "https://192.168.1.6:8443/repository/pub-group/" pub repository requires environment variable named "FSA_PUB_TOKEN" but not defined.',
      'Failed to update packages.',
    ],
    offendingPackages: [],
    conflicts: [],
  },
};

describe('issue notification helper', () => {
  it('builds a registry-credential block without package conflicts', () => {
    const model = buildIssueNotificationModel({
      appName: 'HR Package',
      findings: [registryFinding],
      detailsUrl: 'http://localhost:3002/miniapps/app-1',
    });
    expect(model.blocks).toHaveLength(1);
    expect(model.blocks[0]).toMatchObject({
      checkId: 'dependency_scan',
      checkName: 'Dependency Vulnerability Scan (SCA / CVE)',
      issueCount: 1,
    });
    expect(model.blocks[0].findings[0]).toMatchObject({
      title: 'Registry credential missing on scan runner',
      packages: [],
      conflicts: [],
      missingEnvVar: 'FSA_PUB_TOKEN',
      registryUrl: 'https://192.168.1.6:8443/repository/pub-group/',
      responsibleParty: 'PLATFORM',
      responsible: 'Reviewer / Platform team',
      diagnostics: expect.arrayContaining([
        expect.stringContaining('not defined in this scan environment'),
      ]),
    });
    expect(model.blocks[0].findings[0].diagnostics.join(' ')).not.toMatch(
      /Saved credential/,
    );
    const message = formatIssueNotificationMessage(model);
    expect(message).toContain('FSA_PUB_TOKEN');
    expect(message).toContain('Responsible: Reviewer / Platform team');
    expect(message).not.toContain('Conflicting packages');
  });

  it('renders the same structured registry failure in in-app, Telegram, and email cards', () => {
    const model = buildIssueNotificationModel({
      appName: 'HR Package',
      findings: [registryFinding],
      detailsUrl: 'http://localhost:3002/miniapps/app-1',
    });
    const metadata = issueNotificationMetadata(model, {
      appName: 'HR Package',
    });
    const card = TelegramCardHelper.buildRichCard(
      'Security issues found',
      formatIssueNotificationMessage(model),
      'ISSUE_CREATED',
      'HR Package',
      metadata,
      'http://localhost:3002',
    );
    expect(card.text).toContain('Missing credential env var');
    expect(card.text).toContain('FSA_PUB_TOKEN');
    expect(card.text).toContain('Registry');
    expect(card.text).toContain('What happened');
    expect(card.text).toContain('Why it failed');
    expect(card.text).toContain('How to fix');
    expect(card.text).toContain('Who is responsible');
    expect(card.text).not.toContain('Conflicting packages');
    expect(card.text).toContain('Responsible:');
    expect(card.text).toContain(
      'Set FSA_PUB_TOKEN in the backend/Jenkins scan environment.',
    );
    expect(card.text).toContain('Requester / MiniApp developer:');
    expect(card.text).toContain('Reviewer / Platform team:');
    expect(card.text).not.toContain('Saved credential');

    const email = MailTemplateHelper.renderIssueNotificationEmail(
      'HR Package',
      '1.0.0',
      model,
      'http://localhost:3002/miniapps/app-1',
    );
    expect(email.html).toContain('Missing credential env var');
    expect(email.html).toContain('FSA_PUB_TOKEN');
    expect(email.html).toContain('What happened');
    expect(email.html).toContain('Why it failed');
    expect(email.html).toContain('How to fix');
    expect(email.html).toContain('Who is responsible');
    expect(email.html).not.toContain('Conflicting packages');
    expect(email.html).toContain('Responsible:');
    expect(email.html).toContain(
      'Set FSA_PUB_TOKEN in the backend/Jenkins scan environment.',
    );
    expect(email.html).toContain('Requester / MiniApp developer:');
    expect(email.html).toContain('Reviewer / Platform team:');
    expect(email.html).not.toContain('Saved credential');
  });

  it('renders host-compatibility fixes with target host constraints in all channels', () => {
    const model = buildIssueNotificationModel({
      appName: 'HR Package',
      findings: [
        {
          id: 'HOST_COMPATIBILITY_ERROR',
          severity: 'HIGH',
          category: 'HOST_COMPATIBILITY',
          engineId: 'capability_gate',
          title: 'SuperApp Host Compatibility Check Failed',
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
      detailsUrl: 'http://localhost:3002/miniapps/app-1',
    });
    const item = model.blocks[0].findings[0];
    expect(item).toMatchObject({
      whatHappened: 'The MiniApp could not be resolved against the SuperApp host.',
      whyItFailed: expect.arrayContaining([
        'flutter_html requires csslib ^1.0.0',
        'The SuperApp host pins csslib to ^0.14.0.',
      ]),
      howToFix: expect.arrayContaining([
        'Change csslib in the MiniApp pubspec.yaml (or dependency_overrides) to ^0.14.0 to match the SuperApp host.',
      ]),
      requesterAction:
        'Update the MiniApp pubspec.yaml constraints to match the SuperApp host: flutter_html (upgrade or replace), csslib → ^0.14.0.',
    });
    const metadata = issueNotificationMetadata(model, {
      appName: 'HR Package',
    });
    const card = TelegramCardHelper.buildRichCard(
      'Security issues found',
      formatIssueNotificationMessage(model),
      'ISSUE_CREATED',
      'HR Package',
      metadata,
      'http://localhost:3002',
    );
    expect(card.text).toContain('The SuperApp host pins csslib to ^0.14.0.');
    expect(card.text).toContain('How to fix');
    expect(card.text).toContain('Who is responsible');
    expect(card.text).toContain('Who is responsible');
    expect(card.text).toContain('csslib');
    const email = MailTemplateHelper.renderIssueNotificationEmail(
      'HR Package',
      '1.0.0',
      model,
      'http://localhost:3002/miniapps/app-1',
    );
    expect(email.html).toContain('The SuperApp host pins csslib to ^0.14.0.');
    expect(email.html).toContain('How to fix');
    expect(email.html).toContain('Who is responsible');
    expect(email.html).toContain('csslib');
  });

  it('classifies the same error in failure diagnosis notifications', () => {
    const error =
      'Resolving dependencies... | Saved credential for "https://192.168.1.6:8443/repository/pub-group/" pub repository requires environment variable named "FSA_PUB_TOKEN" but not defined. | Failed to update packages.';
    const diagnosis = buildFailureDiagnosis({
      stage: 'SCAN',
      appName: 'HR Package',
      errorMessage: error,
      detailsUrl: 'http://localhost:3002/miniapps/app-1',
    });
    expect(diagnosis.code).toBe('PUB_REGISTRY_AUTH_ERROR');
    expect(diagnosis.title).toBe('Package registry credential is missing on the runner');
    expect(diagnosis.causes.join(' ')).toContain('FSA_PUB_TOKEN');
    expect(diagnosis.causes.join(' ')).toMatch(/not a dependency conflict/i);
    expect(diagnosis.fixes.find((f) => f.audience === 'PLATFORM')?.text).toContain(
      'FSA_PUB_TOKEN',
    );
    expect(diagnosis.fixes.find((f) => f.audience === 'DEVELOPER')?.text).toMatch(
      /No pubspec\.yaml change is required/i,
    );

    const metadata = failureNotificationMetadata(diagnosis, {
      appName: 'HR Package',
    });
    const [card] = [TelegramCardHelper.buildRichCard(
      'Security issues found',
      diagnosis.summary,
      'VALIDATION_FAILED',
      'HR Package',
      metadata,
      'http://localhost:3002',
    )];
    expect(card.text).toContain('FSA_PUB_TOKEN');
    expect(card.text).toContain('Platform:');
  });
});
