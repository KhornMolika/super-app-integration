import { Module, Global, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notification } from './entities/notification.entity';
import { Identity } from '../identities/entities/identity.entity';
import { MiniApp } from '../miniapps/entities/miniapp.entity';
import { NotificationGateway } from './notification.gateway';
import { NotificationsService } from './notifications.service';
import { TelegramService } from './channels/telegram.service';
import { NotificationsController } from './notifications.controller';
import { AnnouncementsController } from './announcements.controller';
import { TelegramController } from './channels/telegram.controller';
import { MailService } from './channels/mail.service';
import { MailController } from './channels/mail.controller';
import { PipelinePacerService } from './pipeline-pacer.service';
import { AuthModule } from '../auth/auth.module';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([Notification, Identity, MiniApp]),
    forwardRef(() => AuthModule),
  ],
  controllers: [
    NotificationsController,
    AnnouncementsController,
    TelegramController,
    MailController,
  ],
  providers: [
    NotificationGateway,
    NotificationsService,
    TelegramService,
    MailService,
    PipelinePacerService,
  ],
  exports: [
    NotificationGateway,
    NotificationsService,
    TelegramService,
    MailService,
    PipelinePacerService,
  ],
})
export class NotificationsModule {}
