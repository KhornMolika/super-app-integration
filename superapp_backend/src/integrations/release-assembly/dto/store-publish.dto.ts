import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export const STORE_PUBLISH_PLATFORMS = ['ANDROID', 'IOS'] as const;
export type StorePublishPlatformDto = (typeof STORE_PUBLISH_PLATFORMS)[number];

export const ANDROID_STORE_TRACKS = [
  'internal',
  'alpha',
  'beta',
  'production',
] as const;
export const IOS_STORE_TRACKS = ['testflight', 'appstore'] as const;
export const STORE_PUBLISH_TRACKS = [
  ...ANDROID_STORE_TRACKS,
  ...IOS_STORE_TRACKS,
] as const;

export const STORE_VERSION_NAME_REGEX = /^\d+\.\d+\.\d+$/;

export class TriggerStorePublishDto {
  @IsIn(STORE_PUBLISH_PLATFORMS)
  platform!: StorePublishPlatformDto;

  @IsOptional()
  @IsString()
  @Matches(STORE_VERSION_NAME_REGEX, {
    message: 'storeVersionName must be in x.y.z format without a leading v (e.g. 1.0.0).',
  })
  storeVersionName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sourceReleaseVersion?: string;

  @IsOptional()
  @IsIn(STORE_PUBLISH_TRACKS)
  track?: string;
}

export const STORE_CALLBACK_STATUSES = [
  'COMPLETED',
  'SUCCESS',
  'FAILED',
  'FAILURE',
  'ABORTED',
] as const;

export class StorePublishCallbackDto {
  @IsString()
  @MaxLength(64)
  sourceReleaseVersion!: string;

  @IsIn(STORE_PUBLISH_PLATFORMS)
  platform!: StorePublishPlatformDto;

  @IsString()
  @Matches(STORE_VERSION_NAME_REGEX)
  storeVersionName!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  storeBuildNumber!: number;

  @IsIn(STORE_CALLBACK_STATUSES)
  status!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  track?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1024)
  artifactUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  errorMessage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  message?: string;
}
