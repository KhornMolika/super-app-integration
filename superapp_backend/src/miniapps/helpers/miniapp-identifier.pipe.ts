import {
  ArgumentMetadata,
  Injectable,
  NotFoundException,
  PipeTransform,
} from '@nestjs/common';
import { MiniappsService } from '../miniapps.service';

/**
 * Accepts a MiniApp row UUID, public slug, or App ID in `:id` routes and hands
 * the controller the row UUID. Slugs keep backoffice URLs readable; older UUID
 * and App ID links keep working.
 */
@Injectable()
export class MiniAppIdentifierPipe implements PipeTransform<string, Promise<string>> {
  constructor(private readonly miniapps: MiniappsService) {}

  async transform(value: string, _metadata: ArgumentMetadata): Promise<string> {
    const raw = String(value ?? '').trim();
    if (!raw) throw new NotFoundException('MiniApp not found');

    const resolved = await this.miniapps.resolveIdentifier(raw);
    if (!resolved) throw new NotFoundException('MiniApp not found');
    return resolved;
  }
}
