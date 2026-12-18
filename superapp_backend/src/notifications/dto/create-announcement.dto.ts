import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export enum AnnouncementTargetType {
  ALL_STAFF = 'ALL_STAFF',
  ROLE = 'ROLE',
  ORGANIZATION = 'ORGANIZATION',
}

export class CreateAnnouncementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  link?: string;

  @IsIn(Object.values(AnnouncementTargetType))
  targetType!: AnnouncementTargetType;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  roles?: string[];

  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
