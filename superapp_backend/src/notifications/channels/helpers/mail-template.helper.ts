import { EmailLayoutOptions, SecurityValidationFinding } from './mail.types';
import type { FailureDiagnosis } from '../../helpers/failure-diagnosis.helper';
import type { IssueNotificationModel } from '../../helpers/issue-notification.helper';

export class MailTemplateHelper {
  /**
   * HTML-escapes strings to safely interpolate within email HTML.
   */
  public static escapeHtml(value?: string): string {
    if (!value) return '';
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Plain-text version of an HTML email, sent alongside the HTML. Mail filters
   * score HTML-only messages lower, and text-only clients need it.
   * Links become "label (url)"; block elements become line breaks.
   */
  public static htmlToText(html: string): string {
    if (!html) return '';
    const decode = (s: string) =>
      s
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
        .replace(/&amp;/g, '&');
    const text = html
      .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(
        /<a\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
        (_, href: string, label: string) => {
          const l = label.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
          return l && l !== href ? `${l} (${href})` : href;
        },
      )
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<\/(p|div|h[1-6]|tr|li|table|ul|ol|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, '');
    return decode(text)
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /**
   * Standardizes the outer responsive email card structure.
   */
  public static renderEmailLayout(options: EmailLayoutOptions): string {
    const {
      category,
      categoryColor = '#38bdf8',
      title,
      borderAccentColor = '#0284c7',
      contentHtml,
      signatureTeam = 'SuperApp Governance Team',
    } = options;

    return `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <div style="background: #0f172a; padding: 32px 24px; text-align: left; color: #ffffff; border-bottom: 3px solid ${borderAccentColor};">
          <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: ${categoryColor}; font-weight: 700;">${category}</span>
          <h1 style="margin: 8px 0 0 0; font-size: 22px; font-weight: 700; color: #ffffff;">${title}</h1>
        </div>
        <div style="padding: 32px 24px;">
          ${contentHtml}

          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 28px 0;" />
          <p style="margin: 0; font-size: 13px; color: #64748b;">Best regards,</p>
          <p style="margin: 4px 0 0 0; font-size: 14px; font-weight: 700; color: #0f172a;">${signatureTeam}</p>
        </div>
      </div>
    `;
  }

  public static renderTestEmail(
    userName: string,
    toEmail: string,
  ): { subject: string; html: string } {
    const name = userName || 'User';
    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello <strong>${this.escapeHtml(name)}</strong>,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        This is a verified test email sent directly from the SuperApp Backoffice notification engine.
      </p>
      
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 18px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #15803d; letter-spacing: 0.5px; margin-bottom: 8px;">Delivery Status</div>
        <div style="display: inline-block; background: #dcfce7; color: #166534; border: 1px solid #86efac; padding: 4px 12px; border-radius: 6px; font-size: 13px; font-weight: 700;">
          ACTIVE &amp; VERIFIED
        </div>
        <p style="margin: 12px 0 0 0; font-size: 13px; color: #15803d; line-height: 1.5;">
          Your registered email address (<code>${this.escapeHtml(toEmail)}</code>) is receiving automated security compliance audits, approval certificates, and release updates.
        </p>
      </div>
    `;

    return {
      subject: 'Test Notification: SuperApp Email Gateway',
      html: this.renderEmailLayout({
        category: 'FSA SuperApp Platform',
        categoryColor: '#38bdf8',
        title: 'Email Notification Test',
        borderAccentColor: '#0284c7',
        contentHtml,
        signatureTeam: 'SuperApp Governance',
      }),
    };
  }

  public static renderEmailVerification(
    name: string,
    verifyUrl: string,
    otpCode?: string,
  ): { subject: string; html: string } {
    const escName = this.escapeHtml(name);
    const escUrl = this.escapeHtml(verifyUrl);

    let tokenCode = '';
    try {
      const match = verifyUrl.match(/[?&]token=([^&]+)/);
      if (match) tokenCode = decodeURIComponent(match[1]);
    } catch {
      tokenCode = '';
    }
    const escToken = this.escapeHtml(tokenCode || verifyUrl);
    const displayOtp = otpCode
      ? otpCode.trim()
      : tokenCode && tokenCode.length === 6
        ? tokenCode
        : '';

    const otpSectionHtml = displayOtp
      ? `
      <div style="background: #f0fdf4; border: 2px dashed #16a34a; border-radius: 12px; padding: 24px 16px; margin: 24px 0; text-align: center;">
        <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #15803d; letter-spacing: 1.5px; margin-bottom: 8px;">
          YOUR 6-DIGIT VERIFICATION CODE
        </div>
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace; font-size: 38px; font-weight: 800; color: #166534; letter-spacing: 8px; line-height: 1.2;">
          ${displayOtp}
        </div>
        <div style="font-size: 12px; color: #15803d; margin-top: 8px; font-weight: 500;">
          Enter this code in your SuperApp to verify your email.
        </div>
      </div>
      `
      : `
      <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin: 20px 0; text-align: center;">
        <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; margin-bottom: 6px;">Your Verification Code / Token</div>
        <div style="font-family: monospace, Courier, monospace; font-size: 18px; font-weight: 700; color: #0284c7; letter-spacing: 1px; word-break: break-all; user-select: all;">
          ${escToken}
        </div>
      </div>
      `;

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0; color: #1e293b;">Hello <strong>${escName}</strong>,</p>
      <p style="font-size: 14px; line-height: 1.6; color: #475569;">
        Thank you for registering with the FSA SuperApp Platform. Please verify your email address to complete your registration and activate your mobile account.
      </p>

      ${otpSectionHtml}

     <div style="text-align: center; margin: 24px 0;">
       <a href="${escUrl}" style="display: inline-block; background: #16a34a; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-size: 14px; font-weight: 700; box-shadow: 0 4px 6px -1px rgba(22, 163, 74, 0.25);">
         Open in SuperApp &rarr;
       </a>
       <p style="font-size: 12px; color: #64748b; margin: 8px 0 0 0;">
         Tap to open the SuperApp and verify automatically on your mobile device.
       </p>
     </div>

      <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0;">
        <p style="font-size: 11px; color: #94a3b8; margin-bottom: 4px;">Direct Deep Link / Legacy Token (for copy-pasting if needed):</p>
        <code style="font-size: 10px; color: #64748b; word-break: break-all; background: #f8fafc; padding: 6px 8px; border-radius: 4px; display: block; border: 1px solid #e2e8f0;">${escUrl}</code>
      </div>

      <p style="font-size: 12px; color: #94a3b8; line-height: 1.5; margin-top: 20px;">If you did not create this account you can safely ignore this email.</p>
    `;

    return {
      subject: 'Verify your SuperApp email address',
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.05);">
          <div style="background: #0f172a; padding: 32px 24px; text-align: left; color: #ffffff; border-bottom: 3px solid #16a34a;">
            <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #4ade80; font-weight: 700;">FSA SuperApp</span>
            <h1 style="margin: 8px 0 0 0; font-size: 22px; font-weight: 700; color: #ffffff;">Verify Your Email Address</h1>
          </div>
          <div style="padding: 32px 24px;">
            ${contentHtml}
          </div>
        </div>
      `,
    };
  }

  public static renderBackofficeEmailVerification(
    name: string,
    otpCode: string,
    verifyUrl?: string,
    expiresInMinutes: number = 5,
  ): { subject: string; html: string } {
    const escName = this.escapeHtml(name || 'Developer');
    const escCode = this.escapeHtml(otpCode.trim());
    const escUrl = verifyUrl ? this.escapeHtml(verifyUrl) : '';

    const webLinkHtml = escUrl
      ? `
      <div style="text-align: center; margin: 24px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #0284c7; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-size: 14px; font-weight: 700; box-shadow: 0 4px 6px -1px rgba(2, 132, 199, 0.25);">
          Verify in Backoffice Portal &rarr;
        </a>
        <p style="font-size: 12px; color: #64748b; margin: 8px 0 0 0;">
          Or navigate to the verification page and enter the code above.
        </p>
      </div>
      `
      : '';

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0; color: #1e293b;">Hello <strong>${escName}</strong>,</p>
      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        Thank you for registering with the <strong>FSA SuperApp Backoffice Portal</strong>. Please verify your email address to confirm your administrative and developer account access.
      </p>

      <div style="background: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0;">
        <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; letter-spacing: 1.5px; font-weight: 700; margin-bottom: 8px;">
          Your 6-Digit Verification Code
        </div>
        <div style="font-size: 36px; font-weight: 800; letter-spacing: 10px; color: #38bdf8; font-family: 'Courier New', Courier, monospace; padding: 6px 0;">
          ${escCode}
        </div>
        <div style="font-size: 12px; color: #f59e0b; margin-top: 8px; font-weight: 600;">
          ⏱️ Valid for ${expiresInMinutes} minutes &bull; Single-use only
        </div>
      </div>

      ${webLinkHtml}

      <div style="background: #f8fafc; border-left: 4px solid #0284c7; padding: 12px 16px; border-radius: 4px; margin-top: 24px;">
        <p style="font-size: 12px; color: #475569; margin: 0; line-height: 1.5;">
          <strong>Security Notice:</strong> Do not share this verification code with anyone. Once verified, developer accounts undergo review by a Platform Super Administrator before access is granted.
        </p>
      </div>

      <p style="font-size: 12px; color: #94a3b8; line-height: 1.5; margin-top: 20px;">
        If you did not request this verification code or register for an account, please safely ignore this email.
      </p>
    `;

    return {
      subject: `FSA Backoffice — Email Verification Code: ${otpCode.trim()}`,
      html: this.renderEmailLayout({
        category: 'FSA Backoffice Portal',
        categoryColor: '#38bdf8',
        title: 'Verify Your Backoffice Account',
        borderAccentColor: '#0284c7',
        contentHtml,
        signatureTeam: 'FSA Platform Governance Team',
      }),
    };
  }

  public static renderAccountDeletionScheduled(
    name: string,
    purgeDate: string,
  ): { subject: string; html: string } {
    const escName = this.escapeHtml(name);
    const escDate = this.escapeHtml(purgeDate);
    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello <strong>${escName}</strong>,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        We received a request to delete your Super App account. You have been signed out on all devices.
        Your account and its data will be permanently deleted on <strong>${escDate}</strong>.
      </p>
      <p style="font-size: 14px; line-height: 1.6;">Changed your mind? Simply sign in to the app before that date and your account will be restored.</p>
      <p style="font-size: 13px; color: #64748b; line-height: 1.5;">If you did not request this, sign in now to cancel it and change your password.</p>
    `;
    return {
      subject: 'Your Super App account will be deleted',
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <div style="background: #0f172a; padding: 32px 24px; text-align: left; color: #ffffff; border-bottom: 3px solid #dc2626;">
            <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #38bdf8; font-weight: 700;">Super App</span>
            <h1 style="margin: 8px 0 0 0; font-size: 22px; font-weight: 700; color: #ffffff;">Account deletion scheduled</h1>
          </div>
          <div style="padding: 32px 24px;">
            ${contentHtml}
          </div>
        </div>
      `,
    };
  }

  public static renderRegistrationSuccessEmail(appName: string): {
    subject: string;
    html: string;
  } {
    const escAppName = this.escapeHtml(appName);
    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        Your mini app <strong>"${escAppName}"</strong> has successfully completed initial registration and passed preliminary integration checks.
      </p>
      
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; margin-bottom: 8px;">Application Status</div>
        <div style="display: inline-block; background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; padding: 4px 12px; border-radius: 6px; font-size: 13px; font-weight: 700;">
          DRAFT
        </div>
        <p style="margin: 12px 0 0 0; font-size: 13px; color: #475569; line-height: 1.5;">
          Your mini app is ready for configuration and testing. You may submit the application for security validation and final administrative review whenever you are prepared.
        </p>
      </div>

      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        You can manage credentials, webhooks, and revisions directly from the SuperApp Portal.
      </p>
    `;

    return {
      subject: `MiniApp Registration Successful: ${appName}`,
      html: this.renderEmailLayout({
        category: 'FSA SuperApp Platform',
        categoryColor: '#38bdf8',
        title: 'MiniApp Registration Successful',
        borderAccentColor: '#0284c7',
        contentHtml,
        signatureTeam: 'SuperApp Administration Team',
      }),
    };
  }

  public static renderValidationPassedEmail(
    appName: string,
    score: number,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const escUrl = this.escapeHtml(detailsUrl);
    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        The automated security validation pipeline for MiniApp <strong>"${escAppName}"</strong> has completed successfully with all compliance criteria verified.
      </p>

      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 20px; margin: 24px 0; text-align: center;">
        <span style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: #15803d; letter-spacing: 0.5px;">Compliance Score</span>
        <div style="font-size: 36px; font-weight: 900; color: #166534; margin: 4px 0;">${score} / 100</div>
        <p style="margin: 4px 0 0 0; font-size: 12px; color: #15803d;">Network SSRF, TLS 1.2+, ZAP DAST, and Nuclei Exposure checks passed.</p>
      </div>

      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        The application status has progressed to <strong>IN_REVIEW</strong> and has been queued for SuperApp Administrator review.
      </p>

      <div style="text-align: left; margin: 28px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          View Full Security Report
        </a>
      </div>
    `;

    return {
      subject: `Security Validation Passed: MiniApp "${appName}" (${score}/100)`,
      html: this.renderEmailLayout({
        category: 'Security & Compliance Gate',
        categoryColor: '#34d399',
        title: 'Security Validation Passed',
        borderAccentColor: '#059669',
        contentHtml,
        signatureTeam: 'SuperApp Security Governance',
      }),
    };
  }

  public static renderValidationFailedEmail(
    appName: string,
    score: number,
    findings: SecurityValidationFinding[],
    detailsUrl: string,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const escUrl = this.escapeHtml(detailsUrl);

    const findingsHtml = findings
      .map(
        (f) => `
      <li style="margin-bottom: 12px; font-size: 13px; list-style-type: none; border-bottom: 1px solid #fecdd3; padding-bottom: 10px;">
        <div style="margin-bottom: 4px;">
          <span style="display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 10px; font-weight: 700; background: ${f.severity === 'CRITICAL' ? '#fee2e2; color: #991b1b; border: 1px solid #fca5a5;' : '#fef3c7; color: #92400e; border: 1px solid #fcd34d;'}">${this.escapeHtml(f.severity)}</span>
          <strong style="margin-left: 6px; color: #0f172a;">${this.escapeHtml(f.title)}</strong>
        </div>
        <p style="margin: 4px 0 0 0; color: #475569; font-size: 12px; line-height: 1.4;">${this.escapeHtml(f.description)}</p>
        ${f.recommendation ? `<p style="margin: 4px 0 0 0; font-size: 11px; color: #059669;"><strong>Remediation:</strong> ${this.escapeHtml(f.recommendation)}</p>` : ''}
      </li>
    `,
      )
      .join('');

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        The automated security validation pipeline for MiniApp <strong>"${escAppName}"</strong> identified security findings that require remediation before the application can proceed to review.
      </p>

      <div style="background: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px; padding: 20px; margin: 24px 0;">
        <div style="margin: 0 0 12px 0; font-size: 12px; font-weight: 700; text-transform: uppercase; color: #9f1239; letter-spacing: 0.5px;">
          Identified Security Findings (${findings.length})
        </div>
        <ul style="margin: 0; padding: 0;">
          ${findingsHtml}
        </ul>
      </div>

      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        The application status has been returned to <strong>DRAFT</strong>. Please address the items listed above and re-trigger validation.
      </p>

      <div style="text-align: left; margin: 28px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #e11d48; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          Open Backoffice to Remediate
        </a>
      </div>
    `;

    return {
      subject: `Security Validation Action Required: MiniApp "${appName}" (${findings.length} findings)`,
      html: this.renderEmailLayout({
        category: 'Security & Compliance Gate',
        categoryColor: '#fb7185',
        title: 'Security Validation Action Required',
        borderAccentColor: '#e11d48',
        contentHtml,
        signatureTeam: 'SuperApp Security Governance',
      }),
    };
  }

  public static renderMalwareIncidentEmail(
    appName: string,
    threatSignatures: string[],
    purgedFiles: string[],
    detectedAt: string,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const escUrl = this.escapeHtml(detailsUrl);
    const escDate = this.escapeHtml(detectedAt || new Date().toISOString());

    const threatListHtml = threatSignatures
      .map(
        (sig) => `
      <li style="margin-bottom: 8px; font-size: 13px; list-style-type: square; color: #991b1b;">
        <strong style="color: #7f1d1d;">${this.escapeHtml(sig)}</strong>
      </li>
    `,
      )
      .join('');

    const filesListHtml = purgedFiles.length
      ? purgedFiles
          .map(
            (file) => `
      <li style="margin-bottom: 6px; font-family: monospace; font-size: 12px; color: #475569;">
        ${this.escapeHtml(file)}
      </li>
    `,
          )
          .join('')
      : '<li style="font-size: 12px; color: #64748b;">Uploaded package archive in quarantine bucket</li>';

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6; color: #991b1b; font-weight: 600;">
        URGENT SECURITY ALERT: Malicious binary signatures or prohibited payload patterns were detected in the artifact submitted for MiniApp "${escAppName}".
      </p>

      <div style="background: #fef2f2; border: 2px solid #ef4444; border-radius: 8px; padding: 20px; margin: 24px 0;">
        <div style="margin: 0 0 10px 0; font-size: 12px; font-weight: 800; text-transform: uppercase; color: #b91c1c; letter-spacing: 0.5px;">
          Detected Threat Signatures (${threatSignatures.length})
        </div>
        <ul style="margin: 0 0 16px 20px; padding: 0;">
          ${threatListHtml}
        </ul>

        <div style="margin: 0 0 8px 0; font-size: 12px; font-weight: 700; text-transform: uppercase; color: #475569; letter-spacing: 0.5px;">
          Zero-Trust Automated Action Taken:
        </div>
        <p style="font-size: 13px; color: #334155; margin: 0 0 10px 0; line-height: 1.5;">
          In accordance with the Super App Zero-Trust Security Policy, the following quarantined artifact(s) have been <strong>permanently deleted from storage</strong> at ${escDate}:
        </p>
        <ul style="margin: 0 0 0 20px; padding: 0;">
          ${filesListHtml}
        </ul>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
        <div style="font-size: 13px; font-weight: 700; color: #0f172a; margin-bottom: 6px;">
          Required Developer Action Before Resubmission:
        </div>
        <ol style="margin: 0 0 0 20px; padding: 0; font-size: 12px; color: #334155; line-height: 1.6;">
          <li>Conduct a comprehensive local scan of all compiled binaries and dependencies with ClamAV and YARA.</li>
          <li>Ensure no obfuscated native libraries, unauthorized FFI bindings, or reverse-shell binaries are packaged.</li>
          <li>Verify your CI build environment and dependencies are uncompromised.</li>
          <li>Build a clean package and submit a new revision via the Backoffice.</li>
        </ol>
      </div>

      <div style="text-align: left; margin: 28px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          View Security Incident in Backoffice
        </a>
      </div>
    `;

    return {
      subject: `CRITICAL SECURITY INCIDENT: Package Quarantined & Purged for "${appName}"`,
      html: this.renderEmailLayout({
        category: 'CRITICAL SECURITY INCIDENT',
        categoryColor: '#ef4444',
        title: 'Zero-Trust Malware Auto-Purge Executed',
        borderAccentColor: '#dc2626',
        contentHtml,
        signatureTeam: 'SuperApp Security & Threat Governance',
      }),
    };
  }

  public static renderRegistrationFailureEmail(
    appName: string,
    errors: Record<string, string>,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const errorListHtml = Object.entries(errors)
      .map(
        ([field, message]) => `
        <li style="margin-bottom: 8px; font-size: 13px;">
          <strong style="color: #0f172a;">${this.escapeHtml(field)}:</strong>
          <span style="color: #475569; margin-left: 4px;">${this.escapeHtml(message)}</span>
        </li>
      `,
      )
      .join('');

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        Validation issues were encountered during the registration process for MiniApp <strong>"${escAppName}"</strong>.
      </p>

      <div style="background: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px; padding: 18px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #9f1239; letter-spacing: 0.5px; margin-bottom: 10px;">
          Validation Errors
        </div>
        <ul style="margin: 0; padding-left: 18px;">
          ${errorListHtml}
        </ul>
      </div>

      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        Please resolve these errors in the SuperApp Portal before resubmitting the application.
      </p>
    `;

    return {
      subject: `Action Required: MiniApp Registration Issues (${appName})`,
      html: this.renderEmailLayout({
        category: 'FSA SuperApp Platform',
        categoryColor: '#fb7185',
        title: 'Registration Issues Detected',
        borderAccentColor: '#e11d48',
        contentHtml,
        signatureTeam: 'SuperApp Administration Team',
      }),
    };
  }

  public static renderTestBuildReadyEmail(
    appName: string,
    version: string,
    apkUrl: string,
    sandboxUrl: string,
  ): { subject: string; html: string } {
    const rawVersion = version || '1.0.0';
    const displayVersion = rawVersion.startsWith('v')
      ? rawVersion
      : `v${rawVersion}`;
    const escAppName = this.escapeHtml(appName);
    const escDisplayVersion = this.escapeHtml(displayVersion);
    const escApkUrl = this.escapeHtml(apkUrl);
    const escSandboxUrl = this.escapeHtml(sandboxUrl);

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        MiniApp <strong>"${escAppName}"</strong> (version <code>${escDisplayVersion}</code>) has been approved for integration verification in the SuperApp sandbox environment.
      </p>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; margin-bottom: 12px;">
          Testing Channels
        </div>
        <div style="margin-top: 8px;">
          <a href="${escApkUrl}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600; font-size: 13px; margin-right: 8px; margin-bottom: 8px;">
            Download Test APK
          </a>
          <a href="${escSandboxUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600; font-size: 13px; margin-bottom: 8px;">
            Launch SuperApp Sandbox
          </a>
        </div>
        <p style="margin: 12px 0 0 0; font-size: 12px; color: #64748b; line-height: 1.4;">
          Includes native bridge emulation, biometric validation, and hardware permissions testing.
        </p>
      </div>

      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        Please perform end-to-end user journey verification. Once testing criteria are satisfied, the SuperApp Administrator will perform final authorization for production rollout.
      </p>
    `;

    return {
      subject: `Test Build Available: MiniApp "${appName}" (${displayVersion})`,
      html: this.renderEmailLayout({
        category: 'Integration & Verification Environment',
        categoryColor: '#818cf8',
        title: 'SuperApp Test Build Available',
        borderAccentColor: '#6366f1',
        contentHtml,
        signatureTeam: 'SuperApp Integration Operations',
      }),
    };
  }

  public static renderReleaseReadyEmail(
    version: string,
    apkUrl: string,
    appNames: string[],
    consoleUrl: string,
  ): { subject: string; html: string } {
    const rawVersion = version || '1.0.0';
    const displayVersion = rawVersion.startsWith('v')
      ? rawVersion
      : `v${rawVersion}`;
    const escDisplayVersion = this.escapeHtml(displayVersion);
    const escApkUrl = this.escapeHtml(apkUrl);
    const escConsoleUrl = this.escapeHtml(consoleUrl);
    const appList = appNames.length
      ? `<ul style="margin: 8px 0 0 0; padding-left: 18px; font-size: 13px; color: #334155;">${appNames
          .map((n) => `<li>${this.escapeHtml(n)}</li>`)
          .join('')}</ul>`
      : '';

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        SuperApp official release <code>${escDisplayVersion}</code> is published and live for users.
      </p>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; margin-bottom: 4px;">
          Your mini apps in this release
        </div>
        ${appList}
        <div style="margin-top: 16px;">
          <a href="${escApkUrl}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600; font-size: 13px; margin-right: 8px; margin-bottom: 8px;">
            Download Release APK
          </a>
          <a href="${escConsoleUrl}" style="display: inline-block; background: #166534; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600; font-size: 13px; margin-bottom: 8px;">
            Open Back Office
          </a>
        </div>
      </div>
    `;

    return {
      subject: `SuperApp Release ${displayVersion} is live`,
      html: this.renderEmailLayout({
        category: 'Production Release',
        categoryColor: '#22c55e',
        title: 'SuperApp Release Published',
        borderAccentColor: '#16a34a',
        contentHtml,
        signatureTeam: 'SuperApp Release Operations',
      }),
    };
  }

  public static renderStorePublishResultEmail(params: {
    sourceReleaseVersion: string;
    storeVersionName: string;
    storeBuildNumber: number;
    platform: string;
    track: string;
    status: 'COMPLETED' | 'FAILED';
    errorMessage?: string;
    consoleUrl: string;
  }): { subject: string; html: string } {
    const displayVersion = `${params.storeVersionName} (${params.storeBuildNumber})`;
    const failed = params.status === 'FAILED';
    const escConsoleUrl = this.escapeHtml(params.consoleUrl);
    const escVersion = this.escapeHtml(displayVersion);
    const escPlatform = this.escapeHtml(params.platform);
    const escTrack = this.escapeHtml(params.track || 'store');
    const escSource = this.escapeHtml(params.sourceReleaseVersion);
    const escError = params.errorMessage
      ? this.escapeHtml(params.errorMessage)
      : '';
    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        SuperApp store publishing for <strong>${escPlatform}</strong> store version
        <code>${escVersion}</code> on <code>${escTrack}</code>
        ${failed ? 'failed' : 'completed'}.
      </p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin: 24px 0 0 0;">
        <div style="font-size: 12px; color: #64748b;">Source internal release</div>
        <div style="font-size: 13px; color: #334155; margin-bottom: 8px;">${escSource}</div>
        <div style="font-size: 12px; color: #64748b;">Store version / build</div>
        <div style="font-size: 13px; color: #334155; margin-bottom: 8px;">${escVersion}</div>
        <div style="font-size: 12px; color: #64748b;">Track</div>
        <div style="font-size: 13px; color: #334155; margin-bottom: 8px;">${escTrack}</div>
        ${escError ? `<div style="font-size: 12px; color: #64748b;">Error</div><div style="font-size: 13px; color: #b91c1c;">${escError}</div>` : ''}
        <div style="margin-top: 16px;">
          <a href="${escConsoleUrl}" style="display: inline-block; background: #166534; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600; font-size: 13px;">
            Open SuperApp Releases
          </a>
        </div>
      </div>
    `;
    return {
      subject: `SuperApp Store Publish ${failed ? 'Failed' : 'Completed'}: ${escPlatform} ${displayVersion}`,
      html: this.renderEmailLayout({
        category: 'Store Publishing',
        categoryColor: failed ? '#ef4444' : '#22c55e',
        title: failed ? 'Store Publish Failed' : 'Store Publish Completed',
        borderAccentColor: failed ? '#dc2626' : '#16a34a',
        contentHtml,
        signatureTeam: 'SuperApp Release Operations',
      }),
    };
  }

  public static renderIssueNotificationEmail(
    appName: string,
    version: string,
    model: IssueNotificationModel,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const displayVersion = version
      ? version.startsWith('v')
        ? version
        : `v${version}`
      : '';
    const escVersion = this.escapeHtml(displayVersion);
    const escUrl = this.escapeHtml(model.action?.url || detailsUrl);
    const totalIssues = model.blocks.reduce((sum, block) => sum + block.issueCount, 0);
    const blocksHtml = model.blocks
      .map((block) => {
        const findingsHtml = block.findings
          .map((finding) => {
            const whatHappened =
              finding.whatHappened || finding.description || '';
            const why = (
              finding.whyItFailed?.length
                ? finding.whyItFailed
                : [
                    ...(finding.diagnostics || []),
                    ...(finding.conflicts || []),
                  ]
            ).slice(0, 8);
            const how = (
              finding.howToFix?.length
                ? finding.howToFix
                : finding.fix
                  ? [finding.fix]
                  : []
            ).slice(0, 8);
            const registryMeta =
              finding.missingEnvVar || finding.registryUrl
                ? `<div style="margin-top: 8px; font-size: 12px; color: #475569;">${finding.missingEnvVar ? `<div><strong>Missing credential env var:</strong> <code style="background:#f1f5f9;padding:2px 5px;border-radius:4px;">${this.escapeHtml(finding.missingEnvVar)}</code></div>` : ''}${finding.registryUrl ? `<div><strong>Registry:</strong> <code style="background:#f1f5f9;padding:2px 5px;border-radius:4px;">${this.escapeHtml(finding.registryUrl)}</code></div>` : ''}</div>`
                : '';
            const packages = finding.packages?.length
              ? `<div style="margin-top: 8px; font-size: 12px; color: #475569;"><strong>Conflicting packages:</strong> ${finding.packages.map((p) => `<code style="background:#f1f5f9;padding:2px 5px;border-radius:4px;">${this.escapeHtml(p)}</code>`).join(' ')}</div>`
              : '';
            const responsibility = finding.responsible
              ? `<div style="margin-top: 8px; font-size: 12px; color: #334155;"><strong>Responsible:</strong> ${this.escapeHtml(finding.responsible)}</div>`
              : '';
            const whatHtml = whatHappened
              ? `<div style="margin-top: 10px;"><div style="font-size: 12px; font-weight: 700; color: #0f172a; margin-bottom: 4px;">What happened</div><div style="font-size: 12px; color: #475569; line-height: 1.55;">${this.escapeHtml(whatHappened)}</div></div>`
              : '';
            const whyHtml = why.length
              ? `<div style="margin-top: 10px;"><div style="font-size: 12px; font-weight: 700; color: #0f172a; margin-bottom: 4px;">Why it failed</div><ul style="margin: 0 0 0 18px; padding: 0; font-size: 12px; color: #475569; line-height: 1.55;">${why.map((c) => `<li>${this.escapeHtml(c)}</li>`).join('')}</ul></div>`
              : '';
            const fixHtml = how.length
              ? `<div style="margin-top: 10px; padding: 10px 12px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; font-size: 12px; color: #166534; line-height: 1.5;"><div style="font-weight: 700; margin-bottom: 4px;">How to fix</div><ol style="margin: 0 0 0 18px; padding: 0;">${how.map((s) => `<li>${this.escapeHtml(s)}</li>`).join('')}</ol></div>`
              : '';
            const whoHtml =
              finding.requesterAction || finding.platformAction
                ? `<div style="margin-top: 10px; padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 12px; color: #334155; line-height: 1.55;"><div style="font-weight: 700; color: #0f172a; margin-bottom: 4px;">Who is responsible</div><ul style="margin: 0 0 0 18px; padding: 0;">${finding.requesterAction ? `<li><strong>Requester / MiniApp developer:</strong> ${this.escapeHtml(finding.requesterAction)}</li>` : ''}${finding.platformAction ? `<li><strong>Reviewer / Platform team:</strong> ${this.escapeHtml(finding.platformAction)}</li>` : ''}</ul></div>`
                : '';
            return `
              <div style="padding: 14px; border: 1px solid #fecdd3; border-radius: 8px; background: #ffffff; margin-top: 10px;">
                <div style="font-size: 13px; font-weight: 700; color: #0f172a;">${this.escapeHtml(finding.title)}</div>
                ${responsibility}
                ${registryMeta}
                ${packages}
                ${whatHtml}
                ${whyHtml}
                ${fixHtml}
                ${whoHtml}
              </div>`;
          })
          .join('');
        return `
          <div style="margin-top: 18px;">
            <div style="padding: 10px 12px; background: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px;">
              <span style="font-size: 12px; font-weight: 700; color: #9f1239; text-transform: uppercase; letter-spacing: 0.4px;">
                ${this.escapeHtml(block.checkName)}
              </span>
              <span style="float: right; font-size: 11px; font-weight: 700; color: #be123c;">
                ${this.escapeHtml(block.status)} · ${block.issueCount} issue${block.issueCount === 1 ? '' : 's'}
              </span>
            </div>
            ${findingsHtml}
          </div>`;
      })
      .join('');

    const contentHtml = `
      <p style="font-size: 14px; margin-top: 0; color: #0f172a;">
        Security validation found <strong>${totalIssues} issue${totalIssues === 1 ? '' : 's'}</strong> for MiniApp <strong>"${escAppName}"</strong>${escVersion ? ` <code>${escVersion}</code>` : ''}.
      </p>
      ${blocksHtml}
      <div style="margin-top: 24px;">
        <a href="${escUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;font-size:13px;">
          ${this.escapeHtml(model.action?.label || 'View findings')}
        </a>
      </div>
    `;

    const firstTitle = model.blocks[0]?.findings[0]?.title;
    return {
      subject: `Security issues found: ${firstTitle || model.blocks[0]?.checkName || 'MiniApp'} - "${appName}"`,
      html: this.renderEmailLayout({
        category: 'Security Validation',
        categoryColor: '#fb7185',
        title: 'Security issues found',
        borderAccentColor: '#e11d48',
        contentHtml,
        signatureTeam: 'SuperApp Security Governance',
      }),
    };
  }

  public static renderFailureDiagnosisEmail(
    appName: string,
    version: string,
    diagnosis: FailureDiagnosis,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const displayVersion = version
      ? version.startsWith('v')
        ? version
        : `v${version}`
      : '';
    const escVersion = this.escapeHtml(displayVersion);
    const escTitle = this.escapeHtml(diagnosis.title);
    const escSummary = this.escapeHtml(diagnosis.summary);
    const escUrl = this.escapeHtml(detailsUrl);
    const causes = diagnosis.causes
      .map(
        (cause) =>
          `<li style="margin-bottom: 6px; font-size: 13px; color: #334155; line-height: 1.5;">${this.escapeHtml(cause)}</li>`,
      )
      .join('');
    const fixes = diagnosis.fixes
      .map(
        (fix) => `
          <li style="margin-bottom: 10px; font-size: 13px; color: #0f172a; line-height: 1.5;">
            <span style="display: inline-block; margin-right: 6px; padding: 2px 7px; border-radius: 4px; font-size: 10px; font-weight: 700; background: ${fix.audience === 'PLATFORM' ? '#e0e7ff' : '#dcfce7'}; color: ${fix.audience === 'PLATFORM' ? '#3730a3' : '#166534'};">
              ${fix.audience === 'PLATFORM' ? 'PLATFORM' : 'DEVELOPER'}
            </span>
            ${this.escapeHtml(fix.text)}
          </li>`,
      )
      .join('');
    const technical = diagnosis.technicalDetails
      ? `
        <div style="margin-top: 20px; padding: 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; margin-bottom: 8px;">Technical details</div>
          <pre style="margin: 0; font-family: monospace; font-size: 11px; line-height: 1.5; color: #475569; white-space: pre-wrap; word-break: break-word;">${this.escapeHtml(diagnosis.technicalDetails)}</pre>
        </div>`
      : '';
    const actionLabel = diagnosis.action?.label || 'Open Backoffice';

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; color: #0f172a; line-height: 1.6;">
        <strong>${escTitle}</strong> for MiniApp <strong>"${escAppName}"</strong>${escVersion ? ` <code>${escVersion}</code>` : ''}.
      </p>
      <div style="background: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px; padding: 18px; margin: 20px 0;">
        <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #9f1239; margin-bottom: 8px;">What happened</div>
        <p style="margin: 0; font-size: 13px; color: #334155; line-height: 1.6;">${escSummary}</p>
      </div>
      <div style="margin: 18px 0;">
        <div style="font-size: 12px; font-weight: 700; color: #0f172a; margin-bottom: 8px;">Why</div>
        <ul style="margin: 0 0 0 18px; padding: 0;">${causes}</ul>
      </div>
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 18px 0;">
        <div style="font-size: 12px; font-weight: 700; color: #166534; margin-bottom: 8px;">Recommended fix</div>
        <ul style="margin: 0 0 0 18px; padding: 0; list-style: none;">${fixes}</ul>
      </div>
      <div style="text-align: left; margin: 24px 0 8px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 11px 20px; border-radius: 8px; font-weight: 600; font-size: 13px;">
          ${this.escapeHtml(actionLabel)}
        </a>
      </div>
      ${technical}
    `;

    return {
      subject: `Action needed: ${diagnosis.title} - MiniApp "${appName}"${
        displayVersion ? ` (${displayVersion})` : ''
      }`,
      html: this.renderEmailLayout({
        category: 'Failure Diagnosis',
        categoryColor: '#fb7185',
        title: diagnosis.title,
        borderAccentColor: '#e11d48',
        contentHtml,
        signatureTeam: 'SuperApp Platform Operations',
      }),
    };
  }

  public static renderTestBuildFailedEmail(
    appName: string,
    version: string,
    errorMessage: string,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const rawVersion = version || '1.0.0';
    const displayVersion = rawVersion.startsWith('v')
      ? rawVersion
      : `v${rawVersion}`;
    const escAppName = this.escapeHtml(appName);
    const escDisplayVersion = this.escapeHtml(displayVersion);
    const escError = this.escapeHtml(errorMessage);
    const escDetailsUrl = this.escapeHtml(detailsUrl);

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        The SuperApp test build compilation for MiniApp <strong>"${escAppName}"</strong> (version <code>${escDisplayVersion}</code>) has encountered an error during pipeline execution.
      </p>

      <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 20px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #b91c1c; letter-spacing: 0.5px; margin-bottom: 8px;">
          Build Error Diagnostic
        </div>
        <pre style="margin: 0; padding: 12px; background: #ffffff; border: 1px solid #fca5a5; border-radius: 6px; font-family: monospace; font-size: 13px; color: #991b1b; white-space: pre-wrap; word-break: break-word;">${escError}</pre>
        <div style="margin-top: 16px;">
          <a href="${escDetailsUrl}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600; font-size: 13px;">
            Inspect Build Diagnostics in Backoffice
          </a>
        </div>
      </div>

      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        Please review the pipeline logs, verify package dependencies or manifest settings, and retry the build from the Backoffice portal.
      </p>
    `;

    return {
      subject: `🚨 Build Failed: MiniApp "${appName}" (${displayVersion})`,
      html: this.renderEmailLayout({
        category: 'Fastlane CI Pipeline Alert',
        categoryColor: '#ef4444',
        title: 'SuperApp Test Build Failed',
        borderAccentColor: '#dc2626',
        contentHtml,
        signatureTeam: 'SuperApp Engineering Operations',
      }),
    };
  }

  public static renderMiniAppApprovedEmail(
    appName: string,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const escUrl = this.escapeHtml(detailsUrl);

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        Great news! Your MiniApp <strong>"${escAppName}"</strong> has been formally approved by the SuperApp Administrator after security compliance validation and review.
      </p>
      
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 18px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #15803d; letter-spacing: 0.5px; margin-bottom: 8px;">Current Status</div>
        <div style="display: inline-block; background: #dcfce7; color: #166534; border: 1px solid #86efac; padding: 4px 12px; border-radius: 6px; font-size: 13px; font-weight: 700;">
          APPROVED
        </div>
        <p style="margin: 12px 0 0 0; font-size: 13px; color: #15803d; line-height: 1.5;">
          Your application is now scheduled for integration verification and testing build packaging in the SuperApp sandbox.
        </p>
      </div>

      <div style="text-align: left; margin: 28px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          View MiniApp in Portal
        </a>
      </div>
    `;

    return {
      subject: `MiniApp Approved: "${appName}"`,
      html: this.renderEmailLayout({
        category: 'SuperApp Platform Governance',
        categoryColor: '#34d399',
        title: 'MiniApp Approved',
        borderAccentColor: '#10b981',
        contentHtml,
        signatureTeam: 'SuperApp Governance Team',
      }),
    };
  }

  public static renderMiniAppRejectedEmail(
    appName: string,
    reason: string,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const escReason = this.escapeHtml(
      reason || 'Administrative policy review decision.',
    );
    const escUrl = this.escapeHtml(detailsUrl);

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        Your MiniApp <strong>"${escAppName}"</strong> was reviewed by the SuperApp Administrator and was not approved at this time.
      </p>
      
      <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 18px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #991b1b; letter-spacing: 0.5px; margin-bottom: 8px;">Reason / Feedback</div>
        <p style="margin: 0; font-size: 13px; color: #7f1d1d; line-height: 1.5;">
          ${escReason}
        </p>
      </div>

      <div style="text-align: left; margin: 28px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          Review Details in Portal
        </a>
      </div>
    `;

    return {
      subject: `MiniApp Review Decision: "${appName}" (Rejected)`,
      html: this.renderEmailLayout({
        category: 'SuperApp Platform Governance',
        categoryColor: '#f87171',
        title: 'MiniApp Review Decision',
        borderAccentColor: '#ef4444',
        contentHtml,
        signatureTeam: 'SuperApp Governance Team',
      }),
    };
  }

  public static renderChangesRequestedEmail(
    appName: string,
    reason: string,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const escAppName = this.escapeHtml(appName);
    const escReason = this.escapeHtml(
      reason ||
        'Please review the requested changes and submit a new revision.',
    );
    const escUrl = this.escapeHtml(detailsUrl);

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        The SuperApp Administrator has reviewed MiniApp <strong>"${escAppName}"</strong> and requested revisions before approval.
      </p>
      
      <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 18px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #92400e; letter-spacing: 0.5px; margin-bottom: 8px;">Requested Modifications</div>
        <p style="margin: 0; font-size: 13px; color: #78350f; line-height: 1.5;">
          ${escReason}
        </p>
      </div>

      <div style="text-align: left; margin: 28px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #d97706; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          Update MiniApp Configuration
        </a>
      </div>
    `;

    return {
      subject: `Changes Requested: MiniApp "${appName}"`,
      html: this.renderEmailLayout({
        category: 'SuperApp Platform Governance',
        categoryColor: '#fbbf24',
        title: 'Changes Requested',
        borderAccentColor: '#f59e0b',
        contentHtml,
        signatureTeam: 'SuperApp Governance Team',
      }),
    };
  }

  public static renderMiniAppActivatedEmail(
    appName: string,
    version: string,
    detailsUrl: string,
  ): { subject: string; html: string } {
    const rawVersion = version || '1.0.0';
    const displayVersion = rawVersion.startsWith('v')
      ? rawVersion
      : `v${rawVersion}`;
    const escAppName = this.escapeHtml(appName);
    const escDisplayVersion = this.escapeHtml(displayVersion);
    const escUrl = this.escapeHtml(detailsUrl);

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello,</p>
      <p style="font-size: 14px; line-height: 1.6;">
        MiniApp <strong>"${escAppName}"</strong> (version <code>${escDisplayVersion}</code>) is now officially <strong>LIVE and ACTIVE</strong> in the SuperApp store catalog.
      </p>
      
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 18px; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #15803d; letter-spacing: 0.5px; margin-bottom: 8px;">Release Status</div>
        <div style="display: inline-block; background: #dcfce7; color: #166534; border: 1px solid #86efac; padding: 4px 12px; border-radius: 6px; font-size: 13px; font-weight: 700;">
          ACTIVE &bull; PRODUCTION
        </div>
        <p style="margin: 12px 0 0 0; font-size: 13px; color: #15803d; line-height: 1.5;">
          Production binaries have been deployed to the SuperApp distribution network. End-users can now access your mini app seamlessly.
        </p>
      </div>

      <div style="text-align: left; margin: 28px 0;">
        <a href="${escUrl}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          View Live MiniApp
        </a>
      </div>
    `;

    return {
      subject: `MiniApp Live in Catalog: "${appName}" (${displayVersion})`,
      html: this.renderEmailLayout({
        category: 'SuperApp Production Catalog',
        categoryColor: '#34d399',
        title: 'MiniApp Live & Activated',
        borderAccentColor: '#10b981',
        contentHtml,
        signatureTeam: 'SuperApp Governance Team',
      }),
    };
  }

  public static renderPasswordResetOtp(
    userName: string,
    code: string,
    expiresInMinutes: number = 5,
  ): { subject: string; html: string } {
    const escName = this.escapeHtml(userName || 'User');
    const escCode = this.escapeHtml(code);

    const contentHtml = `
      <p style="font-size: 14px; line-height: 1.6; margin-top: 0;">Hello <strong>${escName}</strong>,</p>
      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        We received a request to reset your password for the <strong>FSA SuperApp Platform</strong>. Use the 6-digit recovery code below to proceed.
      </p>

      <div style="background: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0;">
        <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; letter-spacing: 1.5px; font-weight: 700; margin-bottom: 10px;">
          Single-Use Recovery Code
        </div>
        <div style="font-size: 34px; font-weight: 800; letter-spacing: 10px; color: #a3e635; font-family: 'Courier New', Courier, monospace; padding: 6px 0;">
          ${escCode}
        </div>
        <div style="font-size: 12px; color: #f59e0b; margin-top: 10px; font-weight: 600;">
          ⏱️ Valid for ${expiresInMinutes} minutes &bull; Single-use only
        </div>
      </div>

      <p style="font-size: 13px; line-height: 1.6; color: #64748b; margin-bottom: 8px;">
        <strong>Security Notice:</strong> This code will expire immediately after one use. If you did not request this code, no action is needed — your account remains secure.
      </p>
    `;

    return {
      subject: `FSA SuperApp — Password Reset Code: ${code}`,
      html: this.renderEmailLayout({
        category: 'FSA Security Authority',
        categoryColor: '#f59e0b',
        title: 'Password Reset Verification',
        borderAccentColor: '#58761B',
        contentHtml,
        signatureTeam: 'FSA Security & Governance Team',
      }),
    };
  }
}
