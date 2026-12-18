import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('superapp_capabilities')
export class SuperAppCapability {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  superAppVersion!: string;

  @Column({ default: 'android' })
  platform!: string;

  @Column('simple-array')
  capabilities!: string[];

  /**
   * When a build of this version succeeded (its APK was published). A version
   * without it was never published, so a new build may use it again.
   */
  @Column({ type: 'timestamptz', nullable: true })
  publishedAt?: Date | null;

  /** The version was taken by an official release build (not a test build). */
  @Column({ type: 'boolean', default: false })
  isRelease!: boolean;

  /** When the official release build of this version succeeded. The newest one is Live. */
  @Column({ type: 'timestamptz', nullable: true })
  releasedAt?: Date | null;

  /** Exact Super App source commit SHA recorded when the official release build succeeded. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  releaseCommitSha?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
