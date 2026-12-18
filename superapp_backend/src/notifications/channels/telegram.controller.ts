import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  Query,
  UseGuards,
  BadRequestException,
  Headers,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { TelegramService } from './telegram.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  ManualConnectDto,
  SaveTeamChatDto,
  TestTeamAlertDto,
  ReassignGroupDto,
  AssignAppGroupDto,
} from './dto/telegram-channel.dto';
import type { TelegramUpdate } from './helpers/telegram.types';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
    email?: string;
    name?: string;
    telegramChatId?: string;
    telegramUsername?: string;
  };
}

@Controller(['telegram', 'api/telegram'])
export class TelegramController {
  constructor(private readonly telegramService: TelegramService) {}

  @Get('status')
  @UseGuards(JwtAuthGuard)
  async getStatus(@Req() req: AuthenticatedRequest) {
    const botInfo = this.telegramService.getBotInfo();
    const userId = req.user?.sub || req.user?.id;
    const dbUser = userId ? await this.telegramService.getUser(userId) : null;

    return {
      ...botInfo,
      user: {
        id: dbUser?.id || userId,
        email: dbUser?.email || req.user?.email,
        name: dbUser?.name || req.user?.name,
        telegramChatId: dbUser?.telegramChatId || null,
        telegramUsername: dbUser?.telegramUsername || null,
        telegramConnectedAt: dbUser?.telegramConnectedAt || null,
        teamTelegramChatId: dbUser?.teamTelegramChatId || null,
        isConnected: !!dbUser?.telegramChatId,
      },
    };
  }

  @Get('connect-url')
  @UseGuards(JwtAuthGuard)
  getConnectUrl(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    if (!userId) {
      throw new BadRequestException('User ID not found');
    }

    return {
      url: this.telegramService.getDeepLinkUrl(userId),
    };
  }

  @Get('add-group-url')
  @UseGuards(JwtAuthGuard)
  getAddGroupUrl(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    return {
      url: this.telegramService.getAddGroupUrl(
        userId ? `user_${userId}` : undefined,
      ),
    };
  }

  @Post('webhook')
  async handleWebhook(
    @Body() update: TelegramUpdate,
    @Headers('x-telegram-bot-api-secret-token') secretToken?: string,
  ) {
    // Telegram echoes the secret_token given to setWebhook in this header.
    // Fail closed: the backend reads updates by polling (getUpdates), so the
    // webhook only exists once TELEGRAM_WEBHOOK_SECRET is configured. Without
    // it the route is off, so nobody can forge bot commands.
    const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (!expected) {
      throw new NotFoundException();
    }
    if (!safeEqual(secretToken ?? '', expected)) {
      throw new UnauthorizedException('Invalid Telegram webhook secret');
    }
    return this.telegramService.handleWebhookUpdate(update);
  }

  @Get('recent-groups')
  @UseGuards(JwtAuthGuard)
  async getRecentGroups(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    const groups = await this.telegramService.getRecentGroups(userId);
    return { groups };
  }

  @Get('recent-chats')
  @UseGuards(JwtAuthGuard)
  async getRecentChats() {
    const chats = await this.telegramService.getRecentBotChats();
    return { chats };
  }

  @Get('user-groups')
  @UseGuards(JwtAuthGuard)
  async getUserGroups(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    const groups = await this.telegramService.getUserTelegramGroups(userId);
    return { groups };
  }

  @Get('validate-chat')
  @UseGuards(JwtAuthGuard)
  async validateChat(@Query('chatId') chatId: string) {
    if (!chatId?.trim()) {
      throw new BadRequestException('chatId query parameter is required');
    }
    return this.telegramService.validateChat(chatId.trim());
  }

  @Post('check-sync')
  @UseGuards(JwtAuthGuard)
  async checkSync(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    if (!userId) {
      throw new BadRequestException('User ID not found');
    }

    const result = await this.telegramService.checkAndSyncUserUpdates(userId);
    return result;
  }

  @Post('manual-connect')
  @UseGuards(JwtAuthGuard)
  async manualConnect(
    @Req() req: AuthenticatedRequest,
    @Body() body: ManualConnectDto,
  ) {
    const userId = req.user?.sub || req.user?.id;
    if (!userId) throw new BadRequestException('User ID not found');
    if (!body.chatId?.trim())
      throw new BadRequestException('Chat ID is required');

    const user = await this.telegramService.linkTelegramAccount(
      userId,
      normalizePersonalChatId(body.chatId),
      normalizeTelegramUsername(body.username),
      req.user?.name,
    );

    return { success: true, user };
  }

  @Post('update-connection')
  @UseGuards(JwtAuthGuard)
  async updateConnection(
    @Req() req: AuthenticatedRequest,
    @Body() body: ManualConnectDto,
  ) {
    const userId = req.user?.sub || req.user?.id;
    if (!userId) throw new BadRequestException('User ID not found');

    const user = await this.telegramService.updateTelegramConnection(
      userId,
      normalizePersonalChatId(body.chatId),
      normalizeTelegramUsername(body.username),
    );
    if (!user) throw new NotFoundException('User not found');

    return {
      success: true,
      user: {
        telegramChatId: user.telegramChatId || null,
        telegramUsername: user.telegramUsername || null,
        telegramConnectedAt: user.telegramConnectedAt || null,
      },
    };
  }

  @Post('save-team-chat')
  @UseGuards(JwtAuthGuard)
  async saveTeamChat(
    @Req() req: AuthenticatedRequest,
    @Body() body: SaveTeamChatDto,
  ) {
    const userId = req.user?.sub || req.user?.id;
    if (!userId) throw new BadRequestException('User ID not found');

    const teamChatId = normalizeTeamChatId(body.teamTelegramChatId);
    const user = await this.telegramService.saveUserTeamChatId(
      userId,
      teamChatId,
    );

    if (teamChatId) {
      void this.telegramService
        .persistDiscoveredGroup(teamChatId, 'Saved User Team Channel', 'group')
        .catch(() => {
          /* ignore */
        });
    }

    return {
      success: true,
      teamTelegramChatId: user?.teamTelegramChatId || null,
      telegramChatId: user?.telegramChatId || null,
    };
  }

  @Post('disconnect-team-channel')
  @UseGuards(JwtAuthGuard)
  async disconnectTeamChannel(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    if (!userId) throw new BadRequestException('User ID not found');
    return this.telegramService.disconnectTeamChannel(userId);
  }

  @Post('disconnect')
  @UseGuards(JwtAuthGuard)
  async disconnect(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    if (!userId) throw new BadRequestException('User ID not found');

    const success = await this.telegramService.unlinkTelegramAccount(userId);
    return { success };
  }

  @Post('test-user')
  @UseGuards(JwtAuthGuard)
  async testUserAlert(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    const dbUser = userId ? await this.telegramService.getUser(userId) : null;
    const chatId = dbUser?.telegramChatId || req.user?.telegramChatId;
    if (!chatId) {
      throw new BadRequestException('Telegram is not connected for this user');
    }

    const name = dbUser?.name || req.user?.name || 'User';
    const email = dbUser?.email || req.user?.email || 'N/A';
    const result = await this.telegramService.sendMessageWithDetails(
      `<b>⚡ Test Notification: Personal Direct Alert</b>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
<pre><code class="language-diff">
+ [STATUS] Direct Telegram Connection Active
+ [USER]   ${name} (${email})
+ [SCOPE]  Personal alerts, reviews & security scans
</code></pre>
<blockquote>Hello <b>${name}</b>, this is a verified test notification from the SuperApp Backoffice. Your account is connected and ready to receive real-time updates.</blockquote>`,
      chatId,
    );

    return result;
  }

  @Post('test-team')
  @UseGuards(JwtAuthGuard)
  async testTeamAlert(
    @Req() req: AuthenticatedRequest,
    @Body() body: TestTeamAlertDto,
  ) {
    const userId = req.user?.sub || req.user?.id;
    const dbUser = userId ? await this.telegramService.getUser(userId) : null;
    const targetChat = body.chatId?.trim() || dbUser?.telegramChatId;

    if (!targetChat) {
      throw new BadRequestException('Team Telegram Chat ID is required');
    }

    const appName = body.miniAppName || 'Platform Ops & Dev Team Channel';
    const msgText =
      body.message ||
      `<b>🏢 Test Notification: Team Channel Alert</b>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
<pre><code class="language-diff">
+ [CHANNEL] ${targetChat}
+ [TARGET]  ${appName}
+ [STATUS]  Automated alerts & build artifacts connected
</code></pre>
<blockquote>This group channel is connected to receive automated security scan results, review status updates, and CI/CD test build APK alerts from the FSA SuperApp Platform.</blockquote>`;

    const result = await this.telegramService.sendMessageWithDetails(
      msgText,
      targetChat,
    );

    if (result && result.success) {
      void this.telegramService
        .persistDiscoveredGroup(targetChat, appName, 'group')
        .catch(() => {
          /* ignore */
        });
    }

    return result;
  }

  @Post('reassign-group')
  @UseGuards(JwtAuthGuard)
  async reassignGroup(
    @Req() req: AuthenticatedRequest,
    @Body() body: ReassignGroupDto,
  ) {
    const userId = req.user?.sub || req.user?.id;
    if (!body.oldChatId?.trim()) {
      throw new BadRequestException('oldChatId is required');
    }

    return this.telegramService.reassignTelegramGroup(
      body.oldChatId.trim(),
      body.newChatId?.trim() || null,
      userId,
    );
  }

  @Post('assign-app-group')
  @UseGuards(JwtAuthGuard)
  async assignAppGroup(
    @Req() req: AuthenticatedRequest,
    @Body() body: AssignAppGroupDto,
  ) {
    const userId = req.user?.sub || req.user?.id;
    if (!body.miniAppId?.trim()) {
      throw new BadRequestException('miniAppId is required');
    }

    return this.telegramService.assignMiniAppToGroup(
      body.miniAppId.trim(),
      body.newChatId?.trim() || null,
      userId,
    );
  }

  @Post('cleanup-inactive')
  @UseGuards(JwtAuthGuard)
  async cleanupInactive(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub || req.user?.id;
    return this.telegramService.cleanupInactiveGroups(userId);
  }
}

function normalizePersonalChatId(raw: string): string {
  const chatId = raw?.trim() || '';
  if (!/^\d+$/.test(chatId)) {
    throw new BadRequestException(
      'Personal Telegram Chat ID must be a positive numeric user ID (not a group ID).',
    );
  }
  return chatId;
}

function normalizeTeamChatId(raw?: string | null): string | null {
  const chatId = raw?.trim() || '';
  if (!chatId) return null;
  if (!/^-\d+$/.test(chatId)) {
    throw new BadRequestException(
      'Team Telegram Chat ID must be a group/channel ID starting with "-".',
    );
  }
  return chatId;
}

function normalizeTelegramUsername(raw?: string): string | undefined {
  const username = raw?.trim().replace(/^@+/, '');
  return username || undefined;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
