import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type StorePublishPlatform = 'ANDROID' | 'IOS';
export type StorePublishStatus = 'PENDING' | 'BUILDING' | 'COMPLETED' | 'FAILED';

/**
 * A store publishing submission for one verified official Super App release.
 *
 * Store versioning is deliberately independent from the internal Super App
 * release tag (`superapp_capabilities.superAppVersion`, e.g. v2.0.0):
 * - storeVersionName is the marketing version stores show (e.g. 1.0.0)
 * - storeBuildNumber is the Play versionCode / Apple CFBundleVersion and is
 *   monotonically increasing per platform, never reused.
 */
@Entity('superapp_store_releases')
@Index(['platform', 'storeBuildNumber'], { unique: true })
export class SuperAppStoreRelease {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Internal official release tag used as the build source (e.g. v2.0.0). */
  @Column({ type: 'varchar', length: 64 })
  sourceReleaseVersion!: string;

  @Column({ type: 'varchar', length: 16 })
  platform!: StorePublishPlatform;

  @Column({ type: 'varchar', length: 32 })
  storeVersionName!: string;

  @Column({ type: 'int' })
  storeBuildNumber!: number;

  @Column({ type: 'varchar', length: 32, default: 'PENDING' })
  status!: StorePublishStatus;

  /** Store destination: Android internal/alpha/beta/production, iOS testflight/appstore. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  track?: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  playStoreTrack?: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  appStoreStatus?: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  triggeredBy?: string | null;

  @Column({ type: 'int', nullable: true })
  jenkinsQueueId?: number | null;

  @Column({ type: 'varchar', length: 1024, nullable: true })
  artifactUrl?: string | null;

  @Column({ type: 'text', nullable: true })
  errorMessage?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  stages?: Record<string, any> | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  /** When the store accepted/published the submission (Play upload done / TestFlight or review submitted). */
  @Column({ type: 'timestamptz', nullable: true })
  storePublishedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
