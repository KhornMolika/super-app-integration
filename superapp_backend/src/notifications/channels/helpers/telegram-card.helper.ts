import { TelegramInlineButton, TelegramCardMetadata } from './telegram.types';
import type { FailureDiagnosis } from '../../helpers/failure-diagnosis.helper';
import type { IssueNotificationModel } from '../../helpers/issue-notification.helper';

export class TelegramCardHelper {
  private static buildIssueNotificationCard(
    model: IssueNotificationModel,
    miniAppName: string | undefined,
    metadata: TelegramCardMetadata | undefined,
    detailsUrl: string,
  ): { text: string; buttons?: TelegramInlineButton[][] } {
    const app = this.displayAppName(
      model.appName || miniAppName || metadata?.appName || metadata?.miniAppName,
      'MiniApp',
    );
    const version = String(
      model.appVersion || metadata?.version || metadata?.releaseVersion || '',
    );

    const blocks = (model.blocks || []).slice(0, 3).map((block) => {
      const findings = (block.findings || []).slice(0, 3).map((finding) => {
        const why = (finding.whyItFailed?.length
          ? finding.whyItFailed
          : [
              ...(finding.diagnostics || []),
              ...(finding.conflicts || []),
            ]
        ).slice(0, 5);
        const how = (finding.howToFix?.length
          ? finding.howToFix
          : finding.fix
            ? [finding.fix]
            : []
        ).slice(0, 5);
        const whatHappened =
          finding.whatHappened || finding.description || '';
        const lines = [
          `• <b>${this.escapeHtml(finding.title)}</b>${finding.severity ? ` (${this.escapeHtml(finding.severity)})` : ''}`,
          finding.responsible
            ? `  <b>Responsible:</b> ${this.escapeHtml(finding.responsible)}`
            : '',
          finding.missingEnvVar
            ? `  <b>Missing credential env var:</b> <code>${this.escapeHtml(finding.missingEnvVar)}</code>`
            : '',
          finding.registryUrl
            ? `  <b>Registry:</b> <code>${this.escapeHtml(finding.registryUrl)}</code>`
            : '',
          finding.packages?.length
            ? `  <b>Conflicting packages:</b> ${this.escapeHtml(finding.packages.join(', '))}`
            : '',
          whatHappened ? `  <b>What happened</b>\n  ${this.escapeHtml(whatHappened)}` : '',
          ...(why.length
            ? [
                '  <b>Why it failed</b>',
                ...why.map((line) => `  • ${this.escapeHtml(line)}`),
              ]
            : []),
          ...(how.length
            ? [
                '  <b>How to fix</b>',
                ...how.map((step, idx) => `  ${idx + 1}. ${this.escapeHtml(step)}`),
              ]
            : []),
          '  <b>Who is responsible</b>',
          finding.requesterAction
            ? `  • <b>Requester / MiniApp developer:</b> ${this.escapeHtml(finding.requesterAction)}`
            : '',
          finding.platformAction
            ? `  • <b>Reviewer / Platform team:</b> ${this.escapeHtml(finding.platformAction)}`
            : '',
        ].filter(Boolean);
        return lines.join('\n');
      });
      return `<b>${this.escapeHtml(block.checkName)} — ${this.escapeHtml(block.status)} · ${block.issueCount} issue${block.issueCount === 1 ? '' : 's'}</b>\n${findings.join('\n\n')}`;
    });

    const text = `
🔴 <b>SECURITY ISSUES FOUND</b>

📱 <b>App:</b> ${this.escapeHtml(app)}${version ? `\n🏷️ <b>Version:</b> <code>${this.escapeHtml(version)}</code>` : ''}

${blocks.join('\n\n')}
    `.trim();

    const actionUrl = model.action?.url || detailsUrl;
    return {
      text,
      buttons: actionUrl
        ? [[{ text: model.action?.label || 'View findings', url: actionUrl }]]
        : undefined,
    };
  }

  private static escapeHtml(value?: string): string {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /** Display name for cards: the internal platform build id is not user-facing. */
  private static displayAppName(value?: unknown, fallback = 'MiniApp'): string {
    const raw = String(value ?? '').trim();
    if (!raw) return fallback;
    return raw.toLowerCase() === 'superapp' ? 'FSA SuperApp' : raw;
  }

  private static buildFailureDiagnosisCard(
    diagnosis: FailureDiagnosis,
    miniAppName: string | undefined,
    metadata: TelegramCardMetadata | undefined,
    detailsUrl: string,
  ): { text: string; buttons?: TelegramInlineButton[][] } {
    const app = this.displayAppName(
      miniAppName || metadata?.appName || metadata?.miniAppName,
      'MiniApp',
    );
    const version = String(
      metadata?.version || metadata?.releaseVersion || '',
    );
    const causes = (diagnosis.causes || [])
      .slice(0, 3)
      .map((cause) => `• ${this.escapeHtml(cause)}`)
      .join('\n');
    const fixes = (diagnosis.fixes || [])
      .slice(0, 4)
      .map((fix) => {
        const who = fix.audience === 'PLATFORM' ? 'Platform' : 'Developer';
        return `• <b>${who}:</b> ${this.escapeHtml(fix.text)}`;
      })
      .join('\n');
    const title = this.escapeHtml(diagnosis.title);
    const summary = this.escapeHtml(diagnosis.summary);

    const text = `
🔴 <b>${title.toUpperCase()}</b>

📱 <b>App:</b> ${this.escapeHtml(app)}${version ? `\n🏷️ <b>Version:</b> <code>${this.escapeHtml(version)}</code>` : ''}

<b>What happened</b>
${summary}

<b>Why</b>
${causes || '• The platform stopped before completing this step.'}

<b>Recommended fix</b>
${fixes || '• Open the details in Backoffice and retry after checking the logs.'}
    `.trim();

    const actionUrl = diagnosis.action?.url || detailsUrl;
    return {
      text,
      buttons: actionUrl
        ? [[{ text: diagnosis.action?.label || 'View details', url: actionUrl }]]
        : undefined,
    };
  }
  /**
   * Builds distinct, clean, modern, and minimalist Telegram status cards with action buttons
   */
  static buildRichCard(
    title: string,
    message: string,
    type: string,
    miniAppName?: string,
    metadata?: TelegramCardMetadata,
    backofficeBaseUrl: string = '',
  ): { text: string; buttons?: TelegramInlineButton[][] } {
    const appDisplayName = this.displayAppName(miniAppName, 'SuperApp MiniApp');
    const miniAppId = metadata?.miniAppId || metadata?.id;
    const baseUrl = backofficeBaseUrl.replace(/\/+$/, '');
    const detailsUrl = miniAppId
      ? `${baseUrl}/miniapps/${miniAppId}`
      : `${baseUrl}/miniapps`;

    const buttons: TelegramInlineButton[][] = [];
    const issueNotification = metadata?.issueNotification as
      | IssueNotificationModel
      | undefined;
    if (issueNotification?.blocks?.length) {
      return this.buildIssueNotificationCard(
        issueNotification,
        miniAppName,
        metadata,
        detailsUrl,
      );
    }
    const diagnosis = metadata?.failureDiagnosis as
      | FailureDiagnosis
      | undefined;
    if (diagnosis?.title && diagnosis?.summary) {
      return this.buildFailureDiagnosisCard(
        diagnosis,
        miniAppName,
        metadata,
        detailsUrl,
      );
    }

    switch (type) {
      case 'MINIAPP_REGISTERED':
      case 'MINIAPP_CREATED': {
        const method = (metadata?.integrationMethod as string) || 'WEBVIEW';
        const organization =
          (metadata?.organization as string) ||
          (metadata?.organizationName as string) ||
          'Independent';
        const registrant =
          (metadata?.registrantName as string) ||
          (metadata?.registrant as string) ||
          (metadata?.ownerName as string) ||
          (metadata?.teamName as string) ||
          'Platform User';

        const text = `
🟢 <b>NEW MINI APP REGISTERED</b>

📱 <b>App:</b> ${appDisplayName}
🏷️ <b>Method:</b> <code>${method}</code>  •  <b>Organization:</b> ${organization}
👤 <b>Registrant:</b> ${registrant}

<pre><code class="language-diff">
+ Profile      : Created & Initialized
+ Integration  : ${method}
+ Security     : Pre-flight scan queued
</code></pre>

<blockquote>MiniApp <b>"${appDisplayName}"</b> registered successfully on the FSA SuperApp Platform.</blockquote>
        `.trim();

        buttons.push([{ text: '🔍 View in Backoffice', url: detailsUrl }]);
        return { text, buttons };
      }

      case 'VALIDATION_RUNNING':
      case 'SCAN_STARTED': {
        const text = `
🔵 <b>VALIDATION SCAN RUNNING</b>

📱 <b>App:</b> ${appDisplayName}
⚙️ <b>Status:</b> Automated Security Verification In Progress

<pre><code class="language-diff">
! SAST Code Scan      : Analyzing source...
! Dependency Check    : Verifying integrity
! SSRF Boundary       : Testing network scope
! Sandbox Container   : Queued
</code></pre>

<blockquote>Automated security engines are verifying network boundaries, TLS integrity, and sandboxed bridge capabilities.</blockquote>
        `.trim();

        buttons.push([{ text: '🔍 View Security Scan', url: detailsUrl }]);
        return { text, buttons };
      }

      case 'VALIDATION_SUCCESS':
      case 'SECURITY_PASSED': {
        const score = metadata?.score ?? 100;
        const text = `
🟢 <b>AUTOMATED VALIDATION VERIFIED</b>

📱 <b>App:</b> ${appDisplayName}
🏆 <b>Score:</b> <b>${score} / 100</b> (Verified)
🛡️ <b>Status:</b> All Security Checks Passed

<pre><code class="language-diff">
+ SAST Analysis  : Passed (0 critical)
+ SSRF Boundary  : Verified Secure
+ API Signature  : Valid
+ Gatekeeper     : Approved
</code></pre>

<blockquote>Security compliance verified. Application has advanced to <b>IN_REVIEW</b> for admin review.</blockquote>
        `.trim();

        buttons.push([
          { text: '📋 View Audit Report', url: detailsUrl },
          { text: '🔍 Open Backoffice', url: detailsUrl },
        ]);
        return { text, buttons };
      }

      case 'VALIDATION_FAILED':
      case 'SECURITY_FAILED': {
        const score = metadata?.score ?? 0;
        const issues = TelegramCardHelper.formatFriendlyIssues(message);
        const cleanIssue =
          issues.length > 0
            ? issues.map((issue) => `- Issue        : ${issue}`).join('\n')
            : '- Issue        : Security compliance gate requirements not satisfied';

        const text = `
🔴 <b>VALIDATION FAILED</b>

📱 <b>App:</b> ${appDisplayName}
⚠️ <b>Score:</b> <b>${score} / 100</b> (Violations Detected)
🛡️ <b>Status:</b> Compliance Gate Failed

<pre><code class="language-diff">
- Compliance   : Policy Violations Detected
${cleanIssue}
! Action       : Fix issues & re-submit
</code></pre>

<blockquote>Please address identified security policy violations in the backoffice and re-submit for validation.</blockquote>
        `.trim();

        buttons.push([
          { text: '🛠️ Remediate Violations', url: detailsUrl },
          { text: '📋 View Full Report', url: detailsUrl },
        ]);
        return { text, buttons };
      }

      case 'MINIAPP_APPROVED': {
        const text = `
🟢 <b>MINI APP APPROVED</b>

📱 <b>App:</b> ${appDisplayName}
👤 <b>Reviewer:</b> SuperApp Administrator
🏢 <b>Status:</b> <b>APPROVED</b>

<pre><code class="language-diff">
+ Decision     : Approved for SuperApp
+ Pipeline     : Queued for assembly & packaging
+ Access       : Manifest capabilities enabled
</code></pre>

<blockquote>MiniApp <b>"${appDisplayName}"</b> has been formally approved and scheduled for test build assembly.</blockquote>
        `.trim();

        buttons.push([{ text: '🔍 View MiniApp Details', url: detailsUrl }]);
        return { text, buttons };
      }

      case 'BUILD_STARTED':
      case 'BUILDING': {
        const version =
          (metadata?.version as string) ||
          (metadata?.releaseVersion as string) ||
          'v1.0.0';
        const isRelease = metadata?.miniAppSet === 'release';
        const text = isRelease
          ? `
🔵 <b>SUPER APP RELEASE BUILD IN PROGRESS</b>

📱 <b>App:</b> ${appDisplayName}
🏷️ <b>Version:</b> <code>${version}</code>
⚙️ <b>Pipeline:</b> Jenkins Official Release Assembler

<pre><code class="language-diff">
! Flutter Engine : Compiling Native Core
! Dependencies   : Resolving packages
! Artifacts      : Compiling Release APK & AAB
</code></pre>

<blockquote>Stand by while official release artifacts are assembled and published.</blockquote>
        `.trim()
          : `
🔵 <b>SUPER APP BUILD IN PROGRESS</b>

📱 <b>App:</b> ${appDisplayName}
🏷️ <b>Version:</b> <code>${version}</code>
⚙️ <b>Pipeline:</b> Jenkins Sandbox & APK Assembler

<pre><code class="language-diff">
! Flutter Engine : Compiling Native Core
! Dependencies   : Resolving packages
! Artifacts      : Generating Android APK & Web Sandbox
</code></pre>

<blockquote>Stand by while binary artifacts are assembled and published.</blockquote>
        `.trim();

        buttons.push([
          {
            text: '📊 View Build Progress',
            url: isRelease ? `${baseUrl}/releases/internal-builds` : detailsUrl,
          },
        ]);
        return { text, buttons };
      }

      case 'STORE_PUBLISH_STARTED':
      case 'STORE_PUBLISH_SUCCEEDED':
      case 'STORE_PUBLISH_FAILED': {
        const storeVersion = `${(metadata?.storeVersionName as string) || '1.0.0'} ${(metadata?.storeBuildNumber as string | number) || 1}`;
        const storePlatform = String(metadata?.platform || 'ANDROID');
        const storeTrack = String(metadata?.track || 'store');
        const sourceRelease = String(
          metadata?.releaseVersion || metadata?.version || '',
        );
        const failed = type === 'STORE_PUBLISH_FAILED';
        const started = type === 'STORE_PUBLISH_STARTED';
        const heading = failed
          ? '🔴 <b>SUPER APP STORE PUBLISH FAILED</b>'
          : started
            ? '🔵 <b>SUPER APP STORE PUBLISH STARTED</b>'
            : '🟢 <b>SUPER APP STORE PUBLISH SUBMITTED</b>';
        const statusLine = failed
          ? '- Status       : Failed'
          : started
            ? '! Status       : Building & uploading'
            : '+ Status       : Submitted to store';
        const text = `
${heading}

🏪 <b>Platform:</b> <code>${storePlatform}</code>
🏷️ <b>Store version:</b> <code>${storeVersion}</code>
🎯 <b>Track:</b> <code>${storeTrack}</code>
📦 <b>Internal source:</b> <code>${sourceRelease}</code>

<pre><code class="language-diff">
${statusLine}
</code></pre>

<blockquote>${message}</blockquote>
        `.trim();
        buttons.push([{ text: '🚀 View Releases', url: `${baseUrl}/releases` }]);
        return { text, buttons };
      }

      case 'TEST_BUILD_READY': {
        const rawVer =
          (metadata?.version as string) ||
          (metadata?.releaseVersion as string) ||
          'v0.2.1';
        const version = rawVer.startsWith('v') ? rawVer : `v${rawVer}`;
        const isRelease = metadata?.miniAppSet === 'release';
        const targetFilename = isRelease
          ? 'app-release.apk'
          : `superapp-test-${version}.apk`;
        const sandboxUrl = miniAppId
          ? `${baseUrl}/miniapps/${miniAppId}?preview=true`
          : `${baseUrl}/preview`;

        const text = isRelease
          ? `
🟢 <b>SUPER APP OFFICIAL RELEASE READY</b>

🏷️ <b>Version:</b> <code>${version}</code>
📦 <b>Artifact:</b> <code>${targetFilename}</code> (Optimized ARM64)

<pre><code class="language-diff">
+ Architecture : 64-bit ARM (ARM64-v8a)
+ Package Size : ~25 MB (Optimized)
+ Release Tag  : ${version}
+ Distribution : Official Release
</code></pre>

<blockquote>Official SuperApp release packaging is complete! Download the APK or open SuperApp Releases in Backoffice.</blockquote>
        `.trim()
          : `
🟢 <b>SUPER APP TEST BUILD READY</b>

📱 <b>App:</b> ${appDisplayName}
🏷️ <b>Version:</b> <code>${version}</code>
📦 <b>Artifact:</b> <code>${targetFilename}</code> (Optimized ARM64)

<pre><code class="language-diff">
+ Architecture : 64-bit ARM (ARM64-v8a)
+ Package Size : ~28 MB (Optimized)
+ Release Tag  : ${version}
+ Web Sandbox  : Live & Interactive
</code></pre>

<blockquote>SuperApp test binary packaging is complete! Tap the attached lean APK to install directly on Android, or launch the interactive Web Sandbox.</blockquote>
        `.trim();

        buttons.push(
          isRelease
            ? [{ text: '🚀 View Internal Builds', url: `${baseUrl}/releases/internal-builds` }]
            : [
                { text: '🌐 Launch Sandbox', url: sandboxUrl },
                { text: '📋 View in Backoffice', url: detailsUrl },
              ],
        );
        return { text, buttons };
      }

      case 'BUILD_FAILED': {
        const version =
          (metadata?.version as string) ||
          (metadata?.releaseVersion as string) ||
          'latest';
        const errors = TelegramCardHelper.formatFriendlyIssues(message);
        const cleanReason =
          errors.length > 0
            ? errors.map((l) => `- Error        : ${l}`).join('\n')
            : '- Error        : Release packaging or artifact publish failed';

        const text = `
🔴 <b>SUPER APP BUILD ERROR</b>

📱 <b>App:</b> ${appDisplayName}
🏷️ <b>Version:</b> <code>${version}</code>
⚙️ <b>Pipeline:</b> Jenkins Assembler CI

<pre><code class="language-diff">
- Pipeline     : Build & Assembly Failed
${cleanReason}
! Action       : Check CI logs & retry
</code></pre>

<blockquote>The SuperApp build packaging failed. Please check the build logs in the portal to diagnose.</blockquote>
        `.trim();

        buttons.push([{ text: '🛠️ View Build Logs', url: detailsUrl }]);
        return { text, buttons };
      }

      case 'CHANGES_REQUESTED': {
        const cleanFeedback = message
          ? message
              .split('\n')
              .filter(Boolean)
              .map(
                (l) => `! Note         : ${l.trim().replace(/^[-•!+]\s*/, '')}`,
              )
              .join('\n')
          : '! Note         : Revisions requested before approval';

        const text = `
🟡 <b>CHANGES REQUESTED</b>

📱 <b>App:</b> ${appDisplayName}
👤 <b>Reviewer:</b> SuperApp Administrator
📝 <b>Feedback:</b> ${message}

<pre><code class="language-diff">
! Decision     : Changes Requested
${cleanFeedback}
! Action       : Update & submit new revision
</code></pre>

<blockquote>Please review the requested changes in the Backoffice Portal and submit an updated revision.</blockquote>
        `.trim();

        buttons.push([{ text: '✏️ Update MiniApp', url: detailsUrl }]);
        return { text, buttons };
      }

      case 'MINIAPP_REJECTED': {
        const cleanReason = message
          ? message
              .split('\n')
              .filter(Boolean)
              .map(
                (l) => `- Reason       : ${l.trim().replace(/^[-•!+]\s*/, '')}`,
              )
              .join('\n')
          : '- Reason       : Submission does not meet integration policies';

        const text = `
🔴 <b>MINI APP REJECTED</b>

📱 <b>App:</b> ${appDisplayName}
👤 <b>Decision:</b> Not Approved
📝 <b>Reason:</b> ${message}

<pre><code class="language-diff">
- Decision     : Submission Rejected
${cleanReason}
</code></pre>

<blockquote>The submission for "${appDisplayName}" did not meet the required integration or compliance policies.</blockquote>
        `.trim();

        buttons.push([{ text: '🔍 View Decision in Portal', url: detailsUrl }]);
        return { text, buttons };
      }

      case 'REVISION_SUBMITTED': {
        const text = `
🟣 <b>NEW REVISION INGESTED</b>

📱 <b>App:</b> ${appDisplayName}
📝 <b>Title:</b> ${title}
📄 <b>Details:</b> ${message}

<pre><code class="language-diff">
! Revision     : New Version Ingested
! Status       : Queued for Security Scan & Review
</code></pre>

<blockquote>A new revision has been submitted for automated security scanning and administrator review.</blockquote>
        `.trim();

        buttons.push([{ text: '⚖️ Review Revision', url: detailsUrl }]);
        return { text, buttons };
      }

      default: {
        const header = TelegramCardHelper.formatHeader(type);
        const isError = type.includes('ERROR') || type.includes('FAIL');
        const isSuccess = type.includes('SUCCESS') || type.includes('PASS');
        const prefix = isError ? '-' : isSuccess ? '+' : '!';
        const badge = isError ? '🔴' : isSuccess ? '🟢' : '🔵';

        const detailLines = message
          ? message
              .split('\n')
              .filter(Boolean)
              .map(
                (l) =>
                  `${prefix} Detail       : ${l.trim().replace(/^[-•!+]\s*/, '')}`,
              )
              .join('\n')
          : `${prefix} Detail       : Notification update`;

        const text = `
${badge} <b>${header.toUpperCase()}</b>

📱 <b>App:</b> ${appDisplayName}
📝 <b>Title:</b> ${title}

<pre><code class="language-diff">
${detailLines}
</code></pre>

<blockquote>${message || 'FSA SuperApp Platform notification update.'}</blockquote>
        `.trim();

        if (miniAppId) {
          buttons.push([{ text: '🔍 Open Backoffice', url: detailsUrl }]);
        }
        return { text, buttons };
      }
    }
  }

  static formatHeader(type: string): string {
    switch (type) {
      case 'SUCCESS':
        return 'Operation Completed';
      case 'ERROR':
        return 'Alert: Error Occurred';
      case 'WARNING':
        return 'Warning Notice';
      default:
        return 'SuperApp Notification';
    }
  }

  /**
   * Sanitizes raw error messages, stripping internal backend variable paths,
   * array indices, technical DTO names, and introductory summary lines.
   */
  static sanitizeErrorMessage(line: string): string {
    if (!line) return '';
    let text = line.trim().replace(/^[-•!*+]\s*/, '').trim();

    // Skip redundant count/intro lines
    if (
      /has\s+\d+\s+validation\s+issue/i.test(text) ||
      /^\d+\s+issues?\s+detected/i.test(text) ||
      /^(\[FAIL\]\s*)?compliance gate/i.test(text)
    ) {
      return '';
    }

    // Strip nested dotted backend variable paths:
    // e.g., "integrationConfigFlutter.packageName: ..."
    // e.g., "integrationConfigDeepLink.urlScheme: ..."
    // e.g., "permissions.0.purpose: ..."
    // e.g., "metadata.organization.code: ..."
    text = text.replace(/^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+:\s*/i, '');

    // Strip single camelCase or snake_case variable names followed by colon:
    // e.g., "packageName: ..." or "termsUrl: ..." or "package_name: ..."
    text = text.replace(/^[a-z]+[A-Z0-9][a-zA-Z0-9_]*:\s*/, '');
    text = text.replace(/^[a-z]+_[a-z0-9_]*:\s*/, '');

    // Capitalize first letter of friendly sentence if needed
    if (text.length > 0) {
      text = text.charAt(0).toUpperCase() + text.slice(1);
    }

    return text.trim();
  }

  /**
   * Breaks down an error message string into clean, friendly, human-readable issue lines.
   */
  static formatFriendlyIssues(message?: string): string[] {
    if (!message) return [];
    return message
      .split('\n')
      .map((l) => TelegramCardHelper.sanitizeErrorMessage(l))
      .filter((l) => l.length > 0);
  }
}
