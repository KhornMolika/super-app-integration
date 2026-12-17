import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { SuperAppService } from './super-app.service';
import { QueryReleaseInventoryDto } from './dto/query-release-inventory.dto';

@Controller(['super-app', 'api/super-app'])
@UseGuards(JwtAuthGuard)
export class SuperAppController {
  constructor(private readonly superAppService: SuperAppService) {}

  @Get('info')
  async getSuperAppInfo() {
    return this.superAppService.getSuperAppInfo();
  }

  @Get('ecosystem-status')
  async getEcosystemStatus() {
    return this.superAppService.getEcosystemStatus();
  }

  @Get('next-version')
  async getNextVersion() {
    const nextVersion = await this.superAppService.getNextSuggestedVersion();
    const nextReleaseVersion = await this.superAppService.getNextOfficialReleaseVersion();
    return { nextVersion, nextReleaseVersion };
  }

  @Get('releases/inventory')
  async getReleaseInventory(@Query() query: QueryReleaseInventoryDto) {
    return this.superAppService.getReleaseInventory(query);
  }

  @Get('releases/history')
  async getReleaseHistory() {
    return this.superAppService.getReleaseHistory();
  }

  @Get('releases/compare')
  async compareReleases(
    @Query('base') base: string,
    @Query('target') target: string,
  ) {
    return this.superAppService.compareReleases(base, target);
  }

  @Get('capabilities')
  async getAllCapabilities() {
    return this.superAppService.findAllCapabilities();
  }

  @Get('capabilities/:version')
  async getCapabilities(@Param('version') version: string) {
    return this.superAppService.findCapabilitiesForVersion(version);
  }
}
