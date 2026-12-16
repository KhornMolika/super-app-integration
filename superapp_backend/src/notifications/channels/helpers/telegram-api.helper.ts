import { resolveAppUrl } from '../../../common/utils/network.utils';
import { nexusApiBaseUrl } from '../../../integrations/nexus/nexus-url';
import {
  TelegramInlineButton,
  TelegramSendResult,
  TelegramValidateChatResult,
  TelegramSendMessagePayload,
  TelegramUpdate,
  TelegramGetMeResponse,
  TelegramGetUpdatesResponse,
  TelegramGetChatResponse,
  TelegramGetChatMemberResponse,
  TelegramLogger,
} from './telegram.types';

/** Telegram Bot API upload limit for documents. */
const TELEGRAM_UPLOAD_LIMIT_BYTES = 50 * 1024 * 1024;

export class TelegramApiHelper {
  /**
   * Sanitizes inline keyboard buttons: ensures public/LAN accessible URLs and valid Telegram protocols
   */
  static sanitizeButtons(
    buttons: TelegramInlineButton[][],
    botUsername: string,
  ): TelegramInlineButton[][] {
    const sanitizedButtons: TelegramInlineButton[][] = [];

    for (const row of buttons) {
      const sanitizedRow: TelegramInlineButton[] = [];
      for (const btn of row) {
        if (btn.url) {
          let u = resolveAppUrl(btn.url.trim());

          // Replace internal Docker network hostnames with host/public endpoint
          if (u.includes('host.docker.internal')) {
            const nexusBase = (
              process.env.NEXUS_BASE_URL || 'http://localhost:8081'
            ).replace(/\/+$/, '');
            u = u
              .replace(/https?:\/\/host\.docker\.internal:8081/g, nexusBase)
              .replace(
                /https?:\/\/host\.docker\.internal:3000/g,
                'http://localhost:3000',
              )
              .replace(/host\.docker\.internal/g, 'localhost');
            u = resolveAppUrl(u);
          }

          // If the URL contains localhost or internal Docker network hostnames, replace with
          // the public production domain so Telegram users on mobile phones/desktops anywhere can click it
          if (
            u.includes('localhost') ||
            u.includes('127.0.0.1') ||
            u.includes('0.0.0.0') ||
            u.includes('.internal')
          ) {
            const prodBase = (
              process.env.BACKOFFICE_BASE_URL &&
              !process.env.BACKOFFICE_BASE_URL.includes('localhost') &&
              !process.env.BACKOFFICE_BASE_URL.includes('127.0.0.1')
                ? process.env.BACKOFFICE_BASE_URL
                : 'https://app.fintechcenterfsa.com'
            ).replace(/\/+$/, '');

            u = u.replace(
              /https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|host\.docker\.internal)(:\d+)?/gi,
              prodBase,
            );
          }

          // Check if URL is acceptable by Telegram Bot API for inline buttons
          const isTelegramLink =
            u.startsWith('https://t.me/') || u.startsWith('tg://');
          const isStrictLocalhost =
            u.includes('localhost') ||
            u.includes('127.0.0.1') ||
            u.includes('0.0.0.0') ||
            u.includes('.internal');
          const isValidAddress =
            /^https?:\/\/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}|[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})(:\d+)?(\/.*)?$/i.test(
              u,
            );

          if (isTelegramLink || (isValidAddress && !isStrictLocalhost)) {
            sanitizedRow.push({ text: btn.text, url: u });
          } else if (btn.callback_data) {
            sanitizedRow.push({
              text: btn.text,
              callback_data: btn.callback_data,
            });
          } else {
            // For unresolvable local URLs, fallback to Bot deep link so Telegram API never rejects the button
            sanitizedRow.push({
              text: btn.text,
              url: `https://t.me/${botUsername}`,
            });
          }
        } else if (btn.callback_data) {
          sanitizedRow.push(btn);
        }
      }
      if (sanitizedRow.length > 0) {
        sanitizedButtons.push(sanitizedRow);
      }
    }

    return sanitizedButtons;
  }

  /**
   * Dispatches a message via Telegram Bot API with automatic button sanitization and retry
   */
  static async sendMessage(
    botToken: string,
    targetChat: string,
    text: string,
    parseMode: 'HTML' | 'Markdown' = 'HTML',
    buttons?: TelegramInlineButton[][],
    botUsername: string = 'superapp_notification_bot',
    logger?: TelegramLogger,
  ): Promise<TelegramSendResult> {
    try {
      const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
      const payload: TelegramSendMessagePayload = {
        chat_id: targetChat,
        text,
        parse_mode: parseMode,
        disable_web_page_preview: true,
      };

      if (buttons && buttons.length > 0) {
        const sanitized = TelegramApiHelper.sanitizeButtons(
          buttons,
          botUsername,
        );
        if (sanitized.length > 0) {
          payload.reply_markup = {
            inline_keyboard: sanitized,
          };
        }
      }

      const sendWithRetry = async (): Promise<Response> => {
        let lastError: unknown;
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            return await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
          } catch (err) {
            lastError = err;
            if (attempt < 2) {
              await new Promise((resolve) => setTimeout(resolve, 300));
            }
          }
        }
        throw lastError;
      };

      let response = await sendWithRetry();

      // Auto-retry without reply_markup if Telegram API rejects inline buttons
      if (!response.ok && payload.reply_markup) {
        const errorText = await response.clone().text();
        if (
          errorText.includes('BUTTON_URL_INVALID') ||
          errorText.includes('wrong HTTP URL') ||
          errorText.includes('URL host is empty') ||
          response.status === 400
        ) {
          logger?.warn?.(
            `Telegram API rejected inline keyboard (${errorText}). Retrying message delivery without inline buttons to ${targetChat}...`,
          );
          delete payload.reply_markup;
          response = await sendWithRetry();
        }
      }

      if (!response.ok) {
        const errorBody = await response.text();
        let description = errorBody;
        try {
          const parsed = JSON.parse(errorBody) as { description?: string };
          description = parsed.description || errorBody;
        } catch {
          // Ignore JSON parse errors
        }

        if (response.status === 403 || response.status === 400) {
          logger?.warn?.(`Telegram Chat (${targetChat}) Error: ${description}`);
          if (
            description.includes('group chat was deleted') ||
            description.includes('chat not found') ||
            description.includes('deactivated')
          ) {
            return {
              success: false,
              message: `Telegram group "${targetChat}" no longer exists or was deleted. Please select an active group.`,
            };
          }
          if (
            description.includes('bot was kicked') ||
            description.includes('bot is not a member')
          ) {
            return {
              success: false,
              message: `Bot was removed from Telegram group "${targetChat}". Please re-add @${botUsername} with admin permissions.`,
            };
          }
          return {
            success: false,
            message: `Telegram access forbidden (${description}). Please make sure the group exists and @${botUsername} is added with admin permissions.`,
          };
        }

        logger?.warn?.(
          `Telegram API Error (${response.status}): ${description}`,
        );
        return {
          success: false,
          message: `Telegram Error: ${description}`,
        };
      }

      logger?.log?.(`Telegram notification delivered to chat ${targetChat}`);
      return {
        success: true,
        message: 'Telegram notification delivered successfully.',
      };
    } catch (error: unknown) {
      logger?.error?.('Failed to send Telegram notification:', error);
      const raw =
        error instanceof Error
          ? error.message
          : 'Network error sending Telegram notification.';
      const isNetworkError =
        /fetch failed|econnreset|econnrefused|etimedout|enotfound|eai_again|socket/i.test(
          raw,
        );
      return {
        success: false,
        message: isNetworkError
          ? 'Telegram could not be reached. Check the server network connection and try again.'
          : raw,
      };
    }
  }

  /**
   * Fetches the bot identity and username from Telegram Bot API
   */
  static async fetchBotProfile(
    botToken: string,
  ): Promise<{ botUsername: string; botId: number | null }> {
    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
      if (res.ok) {
        const data = (await res.json()) as TelegramGetMeResponse;
        return {
          botUsername: data.result?.username || 'superapp_notification_bot',
          botId: data.result?.id || null,
        };
      }
    } catch {
      // Ignore network errors fetching profile
    }
    return { botUsername: 'superapp_notification_bot', botId: null };
  }

  /**
   * Polls updates from the Telegram Bot API
   */
  static async fetchUpdates(
    botToken: string,
    offset: number = 0,
  ): Promise<TelegramUpdate[]> {
    try {
      const offsetParam = offset ? `offset=${offset}&` : '';
      const url = `https://api.telegram.org/bot${botToken}/getUpdates?${offsetParam}timeout=0&allowed_updates=["message","channel_post","my_chat_member","chat_member"]`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = (await res.json()) as TelegramGetUpdatesResponse;
      if (!data.ok || !Array.isArray(data.result)) return [];
      return data.result;
    } catch {
      return [];
    }
  }

  /**
   * Validates chat existence and bot accessibility via getChat and getChatMember API
   */
  static async validateChat(
    botToken: string,
    botId: number | null,
    chatId: string,
    logger?: TelegramLogger,
  ): Promise<TelegramValidateChatResult> {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(chatId)}`,
      );
      const data = (await res.json()) as TelegramGetChatResponse;

      if (!res.ok || !data.ok || !data.result) {
        const description = data.description || 'Chat inaccessible or deleted';
        return {
          isValid: false,
          error: description,
        };
      }

      const chat = data.result;
      const title =
        chat.title || chat.username || chat.first_name || 'Active Group';
      const type = chat.type;

      // For groups, supergroups, and channels, verify that the bot is an active member
      if (
        botId &&
        (type === 'group' || type === 'supergroup' || type === 'channel')
      ) {
        try {
          const memberRes = await fetch(
            `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(chatId)}&user_id=${botId}`,
          );
          const memberData =
            (await memberRes.json()) as TelegramGetChatMemberResponse;
          if (!memberRes.ok || !memberData.ok || !memberData.result) {
            return {
              isValid: false,
              title,
              type,
              error:
                memberData.description || 'Bot is not a member of this group',
            };
          }

          const status = memberData.result.status;
          if (status === 'left' || status === 'kicked') {
            return {
              isValid: false,
              title,
              type,
              error:
                status === 'kicked'
                  ? 'Bot was removed from this group'
                  : 'Group chat was deleted or bot has left',
            };
          }
        } catch (mErr: unknown) {
          const msg = mErr instanceof Error ? mErr.message : String(mErr);
          logger?.warn?.(
            `Failed to verify bot chat membership for ${chatId}: ${msg}`,
          );
        }
      }

      return {
        isValid: true,
        title,
        type,
      };
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Network error verifying group status with Telegram';
      return {
        isValid: false,
        error: message,
      };
    }
  }

  /**
   * Removes the bot from a Telegram group/channel it no longer needs to monitor.
   */
  static async leaveChat(
    botToken: string,
    chatId: string,
    logger?: TelegramLogger,
  ): Promise<{ success: boolean; message?: string }> {
    if (!botToken || !chatId) {
      return { success: false, message: 'Bot token or chat ID is missing.' };
    }
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/leaveChat`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        const description = data?.description || `HTTP ${res.status}`;
        if (
          /chat not found|member not found|user not found|participant/i.test(
            description,
          )
        ) {
          return { success: true };
        }
        logger?.warn?.(
          `Could not remove bot from Telegram group ${chatId}: ${description}`,
        );
        return { success: false, message: description };
      }
      logger?.log?.(`Removed bot from Telegram group ${chatId}`);
      return { success: true };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger?.warn?.(
        `Failed to remove bot from Telegram group ${chatId}: ${message}`,
      );
      return { success: false, message };
    }
  }

  /**
   * Checks if a specific Telegram user is an active member or admin in a chat
   */
  static async isUserInChat(
    botToken: string,
    chatId: string,
    telegramUserId: string,
  ): Promise<boolean> {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(chatId)}&user_id=${encodeURIComponent(telegramUserId)}`,
      );
      const data = (await res.json()) as TelegramGetChatMemberResponse;
      if (res.ok && data.ok && data.result) {
        const status = data.result.status;
        return ['creator', 'administrator', 'member', 'restricted'].includes(
          status,
        );
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Dispatches the compiled APK artifact directly into the Telegram chat as a downloadable document
   */
  static async sendApkDocument(
    botToken: string,
    chatId: string,
    apkUrlOrPath: string,
    version: string,
    appName: string,
    logger?: TelegramLogger,
    kind: 'test' | 'release' = 'test',
  ): Promise<boolean> {
    try {
      // Only this exact build: never another version's APK under this name
      const normVer = (version || '').startsWith('v') ? version : `v${version || ''}`;
      if (!/^v\d+\.\d+\.\d+[A-Za-z0-9.+-]*$/.test(normVer)) {
        logger?.warn?.(`Not sending an APK to Telegram: no valid version (${version})`);
        return false;
      }
      const universalName = `superapp-test-${normVer}.apk`;
      // Same build for 64-bit ARM only (superapp-test-build --split-per-abi): about 30 MB instead
      // of ~75 MB, so it fits Telegram. Older builds have only the universal APK.
      const arm64Name = `superapp-test-${normVer}-arm64-v8a.apk`;
      // An official release lives in apk-releases under its own names. A release
      // card carries the release APK, never a test one (found on prod: release
      // builds sent only the text card).
      const isRelease = kind === 'release';
      const repo = isRelease ? 'apk-releases' : 'apk-test-builds';
      const releaseName = `superapp-release-${normVer}.apk`;
      const candidates = isRelease
        ? [`superapp-release-${normVer}-arm64-v8a.apk`, releaseName, 'app-release.apk']
        : [arm64Name, universalName];
      const lastCandidate = candidates[candidates.length - 1];

      let apk: Buffer<ArrayBuffer> | null = null;
      let filename = isRelease ? releaseName : universalName;
      let tooLargeBytes = 0;
      for (const name of candidates) {
        const got = await TelegramApiHelper.fetchTestApk(normVer, name, logger, repo);
        if (got.tooLargeBytes) {
          if (name === lastCandidate) tooLargeBytes = got.tooLargeBytes;
          continue;
        }
        if (got.apk) {
          apk = got.apk;
          filename = name === 'app-release.apk' ? releaseName : name;
          break;
        }
      }
      if (!apk) {
        if (tooLargeBytes) {
          await TelegramApiHelper.sendTooLargeNotice(botToken, chatId, isRelease ? releaseName : universalName, tooLargeBytes, apkUrlOrPath, logger);
        }
        return false;
      }

      const form = new FormData();
      form.append('chat_id', chatId);
      const downloadLink = /^https:\/\//.test(apkUrlOrPath || '')
        ? `\n📥 <a href="${TelegramApiHelper.escapeHtml(apkUrlOrPath)}">Download APK</a>`
        : '';
      form.append(
        'caption',
        `📲 <b>${isRelease ? 'FSA SuperApp' : TelegramApiHelper.escapeHtml(appName || 'Super App')}</b> ${isRelease ? 'official release' : 'test build'} <code>${normVer}</code> (${(apk.length / 1048576).toFixed(1)} MB)\n${/arm64-v8a/.test(filename) ? 'Optimized 64-bit ARM APK. ' : ''}Tap the file to install on Android.${downloadLink}`,
      );
      form.append('parse_mode', 'HTML');
      form.append('document', new Blob([apk], { type: 'application/vnd.android.package-archive' }), filename);
      const sent = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, { method: 'POST', body: form });
      if (!sent.ok) {
        const detail = await sent.text().catch(() => '');
        logger?.warn?.(`Telegram refused ${filename} for ${chatId}: HTTP ${sent.status} ${detail.slice(0, 200)}`);
        return false;
      }
      logger?.log?.(`Sent ${filename} (${(apk.length / 1048576).toFixed(1)} MB) to Telegram chat ${chatId}`);
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger?.warn?.(
        `Failed to dispatch APK document to ${chatId}: ${message}`,
      );
      return false;
    }
  }

  /**
   * Reads one APK of this exact version from Nexus, where superapp-test-build uploads it
   * (apk-test-builds/superapp/<version>/<file>). Returns the file, or its size when it is over
   * Telegram's limit, or neither when it is missing or empty.
   */
  private static async fetchTestApk(
    version: string,
    filename: string,
    logger?: TelegramLogger,
    repo: 'apk-test-builds' | 'apk-releases' = 'apk-test-builds',
  ): Promise<{ apk?: Buffer<ArrayBuffer>; tooLargeBytes?: number }> {
    const nexusBase =
      process.env.NEXUS_INTERNAL_URL || process.env.NEXUS_BASE_URL
        ? nexusApiBaseUrl((k) => process.env[k])
        : (process.env.NEXUS_URL || 'http://localhost:8081').replace(/\/+$/, '');
    const nexusUser = process.env.NEXUS_ADMIN_USER || process.env.NEXUS_USER || 'admin';
    const nexusPass = process.env.NEXUS_ADMIN_PASSWORD || process.env.NEXUS_PASSWORD || '';
    const headers: Record<string, string> = nexusPass
      ? { Authorization: `Basic ${Buffer.from(`${nexusUser}:${nexusPass}`).toString('base64')}` }
      : {};
    const source = `${nexusBase}/repository/${repo}/superapp/${encodeURIComponent(version)}/${filename}`;

    const res = await fetch(source, { headers, cache: 'no-store', signal: AbortSignal.timeout(120_000) });
    if (!res.ok) {
      logger?.warn?.(`No ${filename} for Telegram: Nexus answered HTTP ${res.status} for ${source}`);
      return {};
    }
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > TELEGRAM_UPLOAD_LIMIT_BYTES) {
      await res.body?.cancel().catch(() => undefined);
      return { tooLargeBytes: declared };
    }
    const apk = Buffer.from(await res.arrayBuffer());
    if (apk.length < 1000) {
      logger?.warn?.(`Not sending ${filename} to Telegram: the file in Nexus is empty (${apk.length} bytes)`);
      return {};
    }
    if (apk.length > TELEGRAM_UPLOAD_LIMIT_BYTES) return { tooLargeBytes: apk.length };
    return { apk };
  }

  /** Telegram bots cannot upload files over 50 MB: send the download link instead. */
  private static async sendTooLargeNotice(
    botToken: string,
    chatId: string,
    filename: string,
    bytes: number,
    downloadUrl: string,
    logger?: TelegramLogger,
  ): Promise<void> {
    const mb = (bytes / 1048576).toFixed(1);
    logger?.warn?.(`${filename} is ${mb} MB, over Telegram's 50 MB limit: sending the link only`);
    const link = /^https:\/\//.test(downloadUrl || '')
      ? `\n<a href="${TelegramApiHelper.escapeHtml(downloadUrl)}">Download ${filename}</a>`
      : '';
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        parse_mode: 'HTML',
        text: `<code>${filename}</code> is ${mb} MB, too large for Telegram (50 MB).${link}`,
      }),
    }).catch(() => undefined);
  }

  private static escapeHtml(s: string): string {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
}
