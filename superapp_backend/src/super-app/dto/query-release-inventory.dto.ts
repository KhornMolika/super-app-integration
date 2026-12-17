import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class QueryReleaseInventoryDto {
  /** official = only uploaded official releases (LIVE_OFFICIAL / ARCHIVED); all = test builds too. */
  @IsOptional()
  @IsIn(['official', 'all'])
  scope?: 'official' | 'all';

  /** SuperApp version tag (e.g. v2.0.0), or PENDING for MiniApps not shipped yet. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  superAppVersion?: string;

  /** MiniApp app status filter: DRAFT, LIVE, SUSPENDED, ARCHIVED. */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  appStatus?: string;

  /** MiniApp integration method filter: FLUTTER_PACKAGE, NATIVE_SDK, WEBVIEW, DEEP_LINK. */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  method?: string;

  /** Search MiniApp name, appId or package name. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
