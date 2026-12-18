import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RbacGuard } from '../access-control/guards/rbac.guard';
import { RequirePermissions } from '../access-control/decorators/require-permissions.decorator';
import { NotificationsService } from './notifications.service';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller(['announcements', 'api/announcements'])
export class AnnouncementsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @RequirePermissions('miniapp:read')
  async getAnnouncements(@Req() req: any) {
    return this.notificationsService.findAnnouncements(
      req?.user?.sub || req?.user?.id || '',
    );
  }

  /** Platform admins publish news/announcements to staff, roles or an org. */
  @Post()
  @RequirePermissions('settings:manage')
  async publishAnnouncement(
    @Body() dto: CreateAnnouncementDto,
    @Req() req: any,
  ) {
    return this.notificationsService.publishAnnouncement(dto, req?.user);
  }

  @Get('unread')
  @RequirePermissions('miniapp:read')
  async getUnreadAnnouncements(@Req() req: any) {
    return this.notificationsService.findUnreadAnnouncements(
      req?.user?.sub || req?.user?.id || '',
    );
  }
}
