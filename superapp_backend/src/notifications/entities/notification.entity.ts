import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { MiniApp } from '../../miniapps/entities/miniapp.entity';
import { Identity } from '../../identities/entities/identity.entity';

/**
 * Who may see this in-app notification:
 * - USER: the direct target only
 * - APP_ADMINS: platform admins plus the MiniApp's organization admins
 * - ORG_ADMINS: platform admins plus the target organization's admins
 * - PLATFORM_ADMINS: platform admins only (hidden from other roles)
 * - ALL_STAFF / ROLE / ORGANIZATION: platform-news targeting buckets
 */
export type NotificationAudience =
  | 'USER'
  | 'APP_ADMINS'
  | 'ORG_ADMINS'
  | 'PLATFORM_ADMINS'
  | 'ALL_STAFF'
  | 'ROLE'
  | 'ORGANIZATION';

export type NotificationEntityType =
  | 'MINI_APP'
  | 'USER'
  | 'ORGANIZATION'
  | 'CAPABILITY_PROPOSAL'
  | 'ISSUE'
  | 'PLATFORM_NEWS'
  | 'SUPER_APP_RELEASE'
  | 'STORE_RELEASE'
  | 'SYSTEM';

@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  type!: string;

  @Column()
  title!: string;

  @Column({ type: 'text' })
  message!: string;

  @Column({ default: false })
  isRead!: boolean;

  @Column({ type: 'varchar', length: 24, default: 'USER' })
  audience!: NotificationAudience;

  /** Entity this notification is about (USER, ORGANIZATION, ISSUE, etc.). */
  @Column({ type: 'varchar', length: 32, nullable: true })
  entityType?: NotificationEntityType | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  entityId?: string | null;

  /** Owning organization for org-scoped admin alerts. */
  @Column({ type: 'uuid', nullable: true })
  organizationId?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata!: any;

  @ManyToOne(() => Identity, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'identityId' })
  user!: Identity;

  /** DB column "identityId" (schema master plan); property name kept for API compatibility. */
  @Column({ name: 'identityId', nullable: true })
  userId!: string;

  @ManyToOne(() => MiniApp, (miniApp) => miniApp.notifications, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'miniAppId' })
  miniApp?: MiniApp;

  @Column({ nullable: true })
  miniAppId?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
