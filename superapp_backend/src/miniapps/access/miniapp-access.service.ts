import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { MiniApp } from '../entities/miniapp.entity';
import { MiniAppCollaborator } from '../entities/miniapp-collaborator.entity';
import {
  AccessSubject,
  MiniAppAccess,
  isSuperAdmin,
  resolveMiniAppAccess,
  roleNames,
  subjectId,
} from './miniapp-access.policy';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DENIED_MESSAGE: Record<number, string> = {
  [MiniAppAccess.VIEW]: 'You do not have access to this MiniApp.',
  [MiniAppAccess.EDIT]: 'You do not have permission to edit this MiniApp.',
  [MiniAppAccess.MAINTAIN]:
    'Only the owner, a MAINTAINER collaborator or an organization admin can do this.',
  [MiniAppAccess.OWN]:
    'Only the owner of this MiniApp or an organization admin can do this.',
  [MiniAppAccess.ADMIN]:
    "Only an admin of this MiniApp's organization or a Super Admin can do this.",
};

@Injectable()
export class MiniAppAccessService {
  constructor(
    @InjectRepository(MiniApp)
    private readonly miniappRepository: Repository<MiniApp>,
    @InjectRepository(MiniAppCollaborator)
    private readonly collaboratorRepository: Repository<MiniAppCollaborator>,
  ) {}

  /** The caller's access level on an app already loaded. */
  async levelFor(
    user: AccessSubject | undefined,
    app: MiniApp,
  ): Promise<MiniAppAccess> {
    let collaboratorRole: string | null = null;
    const me = subjectId(user);
    if (me && !isSuperAdmin(user) && app.ownerId !== me) {
      const row = await this.collaboratorRepository.findOne({
        where: { miniAppId: app.id, userId: me },
      });
      collaboratorRole = row?.role ?? null;
    }
    return resolveMiniAppAccess(user, app, collaboratorRole);
  }

  /**
   * The caller's level on each app, loading collaborator rows for the whole
   * page in one query. Used by list responses that include allowedActions.
   */
  async levelsFor(
    user: AccessSubject | undefined,
    apps: Array<{ id: string; ownerId?: string | null; organizationId?: string | null }>,
  ): Promise<Map<string, MiniAppAccess>> {
    const levels = new Map<string, MiniAppAccess>();
    const me = subjectId(user);
    const needsCollaborator = Boolean(
      me &&
        user &&
        !isSuperAdmin(user) &&
        !roleNames(user).includes('PLATFORM_ADMIN'),
    );
    const ids = needsCollaborator
      ? apps
          .filter((app) => app.id && app.ownerId !== me)
          .map((app) => app.id)
      : [];
    const collaboratorRoles = new Map<string, string>();
    if (me && ids.length > 0) {
      const rows = await this.collaboratorRepository.find({
        where: { miniAppId: In(ids), userId: me },
      });
      for (const row of rows) {
        collaboratorRoles.set(row.miniAppId, row.role);
      }
    }
    for (const app of apps) {
      levels.set(
        app.id,
        resolveMiniAppAccess(user, app, collaboratorRoles.get(app.id) ?? null),
      );
    }
    return levels;
  }

  /**
   * Loads the app by id and throws unless the caller holds at least `required`.
   * Apps the caller cannot VIEW answer 404, so ids of other organizations' apps
   * are not confirmed to exist.
   */
  async assert(
    id: string,
    user: AccessSubject | undefined,
    required: MiniAppAccess,
  ): Promise<{ app: MiniApp; level: MiniAppAccess }> {
    // Accepts the row UUID, public App ID, or public slug
    const where = UUID_PATTERN.test(id)
      ? { id }
      : [{ appId: id }, { slug: id.toLowerCase() }];
    const app = await this.miniappRepository.findOne({ where });
    if (!app) throw new NotFoundException('MiniApp not found');
    const level = await this.levelFor(user, app);
    this.check(level, required);
    return { app, level };
  }

  /** True when an app with this row UUID, App ID, or slug exists. */
  async exists(id: string): Promise<boolean> {
    const where = UUID_PATTERN.test(id)
      ? { id }
      : [{ appId: id }, { slug: id.toLowerCase() }];
    return (await this.miniappRepository.count({ where })) > 0;
  }

  /** Throws unless `level` satisfies `required`. */
  check(level: MiniAppAccess, required: MiniAppAccess): void {
    if (level >= required) return;
    if (level === MiniAppAccess.NONE) {
      throw new NotFoundException('MiniApp not found');
    }
    throw new ForbiddenException(
      DENIED_MESSAGE[required] ?? DENIED_MESSAGE[MiniAppAccess.VIEW],
    );
  }
}
