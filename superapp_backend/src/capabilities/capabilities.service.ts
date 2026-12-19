import {
  Injectable,
  NotFoundException,
  BadRequestException,
  OnApplicationBootstrap,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as YAML from 'yaml';
import { CapabilityDefinition } from './entities/capability-definition.entity';
import {
  CreateCapabilityDefinitionDto,
  UpdateCapabilityDefinitionDto,
} from './dto/update-capability-definition.dto';
import { GitLabProvider } from '../integrations/git/providers/gitlab.provider';
import { QueryCapabilitiesDto } from './dto/query-capabilities.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { createPaginatedResponse } from '../common/utils/pagination.util';
import { escapeLikeString } from '../common/utils/sql.util';
import {
  collectDefinitionKeys,
  findMatchingDefinition,
} from './capability-aliases';
import { PLATFORM_CAPABILITIES } from './capability-platform-map';

@Injectable()
export class CapabilitiesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CapabilitiesService.name);

  constructor(
    @InjectRepository(CapabilityDefinition)
    private capabilityDefinitionRepository: Repository<CapabilityDefinition>,
    private readonly configService: ConfigService,
    private readonly gitlabProvider: GitLabProvider,
  ) {}

  async onApplicationBootstrap() {
    // Ensure isAllowed column exists in database table
    try {
      await this.capabilityDefinitionRepository.query(
        'ALTER TABLE "capability_definitions" ADD COLUMN IF NOT EXISTS "isAllowed" boolean NOT NULL DEFAULT true;',
      );
    } catch (e: any) {
      this.logger.debug(`Column check: ${e.message}`);
    }

    // Synchronize host shell capabilities directly from GitLab repository (branch: main)
    this.syncCapabilitiesFromGitLab().catch((err) => {
      this.logger.warn(
        `Startup capability sync from GitLab deferred: ${err.message}`,
      );
    });
  }

  async findAll(
    query: QueryCapabilitiesDto = new QueryCapabilitiesDto(),
  ): Promise<PaginatedResult<CapabilityDefinition>> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, query.limit || 20);
    const skip = (page - 1) * limit;

    const qb = this.capabilityDefinitionRepository.createQueryBuilder('cap');

    // 1. Active Filter (default to active unless specified otherwise)
    if (query.isActive !== undefined) {
      qb.andWhere('cap.isActive = :isActive', { isActive: query.isActive });
    } else {
      qb.andWhere('cap.isActive = true');
    }

    // 2. Category Filter
    if (query.category && query.category.toUpperCase() !== 'ALL') {
      qb.andWhere('LOWER(cap.category) = LOWER(:category)', {
        category: query.category,
      });
    }

    // 3. Search Filter
    if (query.search?.trim()) {
      const sanitized = escapeLikeString(query.search.trim().toLowerCase());
      qb.andWhere(
        '(LOWER(cap.key) LIKE :pattern OR LOWER(cap.name) LIKE :pattern OR LOWER(cap.description) LIKE :pattern)',
        { pattern: `%${sanitized}%` },
      );
    }

    // 4. Sorting
    const sortField = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder || 'DESC';
    const allowedSortFields: Record<string, string> = {
      createdAt: 'cap.createdAt',
      updatedAt: 'cap.updatedAt',
      name: 'cap.name',
      key: 'cap.key',
      category: 'cap.category',
    };
    const dbSortField = allowedSortFields[sortField] || 'cap.createdAt';
    qb.orderBy(dbSortField, sortOrder);

    qb.skip(skip).take(limit);

    const [items, totalItems] = await qb.getManyAndCount();

    return createPaginatedResponse(items, totalItems, page, limit);
  }

  /** Returns all active CapabilityDefinition rows (including dynamic rules & aliases). */
  async getActiveDefinitions(): Promise<CapabilityDefinition[]> {
    return this.capabilityDefinitionRepository.find({
      where: { isActive: true },
      order: { createdAt: 'ASC' },
    });
  }

  /** Keys and names of the active catalog, for "did you mean" suggestions. */
  async listCatalogKeys(): Promise<Array<{ key: string; name: string }>> {
    return this.capabilityDefinitionRepository
      .createQueryBuilder('cap')
      .select(['cap.key', 'cap.name'])
      .where('cap.isActive = :active', { active: true })
      .getMany();
  }

  async findByKey(key: string): Promise<CapabilityDefinition | null> {
    if (!key) return null;
    const direct = await this.capabilityDefinitionRepository
      .createQueryBuilder('perm')
      .where('LOWER(perm.key) = LOWER(:key)', { key })
      .orWhere('LOWER(perm.name) = LOWER(:key)', { key })
      .getOne();
    if (direct) return direct;

    // Fallback to DB-stored aliases / metadata.requiredPermissions
    const all = await this.capabilityDefinitionRepository.find();
    return findMatchingDefinition(key, all);
  }

  async create(
    data: CreateCapabilityDefinitionDto,
  ): Promise<CapabilityDefinition> {
    const cleanKey = data.key.trim().toLowerCase().replace(/\s+/g, '_');
    const existing = await this.capabilityDefinitionRepository.findOne({
      where: { key: cleanKey },
    });
    if (existing) {
      throw new BadRequestException(
        `Capability with key "${cleanKey}" already exists.`,
      );
    }
    const providedMeta = (data.metadata || {}) as Record<string, any>;
    const metadata = {
      ...providedMeta,
      source:
        providedMeta.source ||
        (providedMeta.sourceProposalId ? 'proposal' : 'manual'),
      ...(providedMeta.sourceProposalId
        ? { sourceProposalId: providedMeta.sourceProposalId }
        : {}),
    };
    const entity = this.capabilityDefinitionRepository.create({
      ...data,
      key: cleanKey,
      aliases: Array.isArray(data.aliases) ? data.aliases : [],
      detectionRules: data.detectionRules || {},
      storeMapping: data.storeMapping || {},
      metadata,
    });
    return this.capabilityDefinitionRepository.save(entity);
  }

  /** Soft-archive a catalog capability while keeping history intact. */
  async archive(
    id: string,
    actor?: { email?: string; name?: string; sub?: string; id?: string },
  ): Promise<CapabilityDefinition> {
    const perm = await this.findOne(id);
    const meta = { ...(perm.metadata || {}) };
    if (meta.archivedAt) return perm;
    perm.isActive = false;
    perm.isAllowed = false;
    perm.isDeprecated = true;
    perm.metadata = {
      ...meta,
      status: 'Archived',
      archivedAt: new Date().toISOString(),
      archivedBy: actor?.email || actor?.name || actor?.sub || actor?.id,
    };
    return this.capabilityDefinitionRepository.save(perm);
  }

  /** Restore a soft-archived capability back to active + allowed. */
  async restore(id: string): Promise<CapabilityDefinition> {
    const perm = await this.findOne(id);
    const { archivedAt: _archivedAt, archivedBy: _archivedBy, ...meta } =
      (perm.metadata || {}) as Record<string, any>;
    perm.isActive = true;
    perm.isAllowed = true;
    perm.isDeprecated = false;
    (perm as any).deprecatedInVersion = null;
    perm.metadata = { ...meta, status: 'Active' };
    return this.capabilityDefinitionRepository.save(perm);
  }

  /** Archived capabilities for the admin archive view. */
  async listArchived(): Promise<any[]> {
    const rows = await this.capabilityDefinitionRepository.find({
      where: { isActive: false },
      order: { updatedAt: 'DESC' },
    });
    return rows
      .filter((row) => Boolean((row.metadata || {})?.archivedAt))
      .map((row) => this.toCapabilityItem(row));
  }

  /** Resolve a proposal's category into the canonical stored category set. */
  private resolveProposalCategory(
    rawCategory: unknown,
    key: string,
    name: string,
    description: string,
  ): string {
    const canonical = [
      'MEDIA_HARDWARE',
      'LOCATION',
      'SECURITY',
      'CONNECTIVITY',
      'PLATFORM',
      'DYNAMIC_EXTENSION',
    ];
    const normalized = String(rawCategory || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (canonical.includes(normalized)) return normalized;
    const haystack = `${rawCategory || ''} ${key} ${name} ${description}`.toLowerCase();
    if (/location|gps|geo/.test(haystack)) return 'LOCATION';
    if (/biometric|security|auth|storage|vault|keychain|keystore/.test(haystack)) {
      return 'SECURITY';
    }
    if (/bluetooth|wireless|connectivity|network|wifi/.test(haystack)) {
      return 'CONNECTIVITY';
    }
    if (/camera|photo|qr|nfc|hardware|audio|mic|voice|scan|barcode/.test(haystack)) {
      return 'MEDIA_HARDWARE';
    }
    return 'PLATFORM';
  }

  /**
   * Create or link the catalog definition for an approved capability proposal.
   * Existing definitions keep their curated fields and only gain the proposal link.
   */
  async upsertFromProposal(
    proposal: {
      id: string;
      capabilityKey?: string;
      permissionKey?: string;
      capabilityName?: string;
      permissionName?: string;
      description?: string;
      targetSuperAppVersion?: string;
      requestedBy?: { id?: string; name?: string; email?: string };
      metadata?: any;
    },
    targetVersion?: string,
  ): Promise<CapabilityDefinition> {
    const key = String(
      proposal.capabilityKey || proposal.permissionKey || '',
    )
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    const meta = (proposal.metadata || {}) as Record<string, any>;
    const target = String(
      targetVersion || proposal.targetSuperAppVersion || '',
    ).trim();
    const existing = await this.capabilityDefinitionRepository.findOne({
      where: { key },
    });
    if (existing) {
      existing.metadata = {
        ...(existing.metadata || {}),
        source: (existing.metadata || {})?.source || 'proposal',
        sourceProposalId: proposal.id,
        proposedKey: key,
        requestedById: proposal.requestedBy?.id,
      };
      if (!existing.minSuperAppVersion && target) {
        existing.minSuperAppVersion = target;
      }
      return this.capabilityDefinitionRepository.save(existing);
    }

    const name =
      proposal.capabilityName || proposal.permissionName || key;
    const description = proposal.description || '';
    const purpose = String(meta.defaultPurpose || description || '').trim();
    const androidPermissions: string[] = Array.isArray(meta.androidPermissions)
      ? meta.androidPermissions.map((v: unknown) => String(v).trim()).filter(Boolean)
      : meta.androidPermission
        ? [String(meta.androidPermission).trim()].filter(Boolean)
        : [];
    const iosPlistKeys: string[] = Array.isArray(meta.iosPlistKeys)
      ? meta.iosPlistKeys.map((v: unknown) => String(v).trim()).filter(Boolean)
      : meta.iosPlistKey || meta.iosKey
        ? [String(meta.iosPlistKey || meta.iosKey).trim()].filter(Boolean)
        : [];
    const pubspecPackages: string[] = Array.isArray(meta.pubspecPackages)
      ? meta.pubspecPackages.map((v: unknown) => String(v).trim()).filter(Boolean)
      : meta.flutterPlugin
        ? [
            String(meta.flutterPlugin)
              .split(':')[0]
              .trim(),
          ].filter(Boolean)
        : [];
    const aliases: string[] = Array.isArray(meta.aliases)
      ? meta.aliases.map((v: unknown) => String(v).trim()).filter(Boolean)
      : [];

    const entity = this.capabilityDefinitionRepository.create({
      key,
      name,
      description: description || undefined,
      category: this.resolveProposalCategory(
        meta.category,
        key,
        name,
        description,
      ),
      isActive: true,
      isAllowed: true,
      isDeprecated: false,
      minSuperAppVersion: target || undefined,
      aliases,
      detectionRules: {
        pubspecPackages,
        androidPermissions,
        iosPlistKeys,
        jsBridgeKeywords: Array.isArray(meta.jsBridgeKeywords)
          ? meta.jsBridgeKeywords
          : [],
        ...(purpose ? { defaultPurpose: purpose } : {}),
      },
      storeMapping: {
        ...(iosPlistKeys[0] ? { iosKey: iosPlistKeys[0] } : {}),
        ...(androidPermissions[0]
          ? { androidPermission: androidPermissions[0] }
          : {}),
        ...(purpose ? { defaultAction: purpose } : {}),
      },
      metadata: {
        ...meta,
        source: 'proposal',
        sourceProposalId: proposal.id,
        proposedKey: key,
        requestedById: proposal.requestedBy?.id,
        requestedByName:
          proposal.requestedBy?.name || proposal.requestedBy?.email,
      },
    });
    return this.capabilityDefinitionRepository.save(entity);
  }

  async findOne(id: string): Promise<CapabilityDefinition> {
    const isUuid = /^[0-9a-fA-F-]{36}$/.test(id);
    let perm = isUuid
      ? await this.capabilityDefinitionRepository.findOne({ where: { id } })
      : null;
    if (!perm) {
      perm = await this.findByKey(id);
    }
    if (!perm) throw new NotFoundException('Capability definition not found');
    return perm;
  }

  async update(
    id: string,
    data: UpdateCapabilityDefinitionDto,
  ): Promise<CapabilityDefinition> {
    const perm = await this.findOne(id);
    const merged = this.capabilityDefinitionRepository.merge(perm, data);
    return this.capabilityDefinitionRepository.save(merged);
  }

  /**
   * SuperApp Host Supported Capabilities Whitelist:
   * Dynamically retrieves all active and host-allowed capability keys decided by Super Admin.
   * Feeds directly into Jenkins build validation parameters and runtime capability gatekeeper.
   */
  async getAllowedCapabilityKeys(): Promise<string[]> {
    try {
      const rows = await this.capabilityDefinitionRepository
        .createQueryBuilder('cap')
        .select([
          'cap.key',
          'cap.name',
          'cap.aliases',
          'cap.metadata',
        ])
        .where('cap.isActive = :isActive', { isActive: true })
        .andWhere('cap.isAllowed = :isAllowed', { isAllowed: true })
        .getMany();

      const keys: string[] = [];
      for (const r of rows) {
        keys.push(...collectDefinitionKeys(r));
      }

      return Array.from(new Set(keys));
    } catch (err: any) {
      this.logger.warn(`Could not query allowed capability keys: ${err.message}`);
      return [];
    }
  }

  /**
   * Super Admin Policy Decision:
   * Explicitly allows or disallows a capability from being declared/bound by MiniApps.
   */
  async toggleAllowed(id: string, isAllowed: boolean): Promise<CapabilityDefinition> {
    const perm = await this.findOne(id);
    perm.isAllowed = Boolean(isAllowed);
    const saved = await this.capabilityDefinitionRepository.save(perm);
    this.logger.log(
      `Capability '${perm.name}' (#${perm.key}) host allowlist status changed to: ${isAllowed ? 'ALLOWED' : 'DISALLOWED'}`,
    );
    return saved;
  }

  /**
   * Enterprise Capability Registry Synchronization:
   * 1. Fetches pubspec.yaml and AndroidManifest.xml from GitLab branch `main`.
   * 2. Detects all native plugins, bridge methods, and permissions.
   * 3. Upserts and persists them into PostgreSQL table `capability_definitions`.
   */
  async syncCapabilitiesFromGitLab(): Promise<{
    success: boolean;
    syncedCount: number;
    deactivatedCount: number;
    targetBranch: string;
    repoUrl: string;
    commitSha?: string;
    syncedAt: string;
    capabilities: any[];
  }> {
    const superAppRepoUrl =
      this.configService.get<string>('MOBILE_GIT_REPO_URL') ||
      'https://git.fintechcenterfsa.com/frontend/super-app.git';
    const targetBranch =
      this.configService.get<string>('MOBILE_GIT_BRANCH') || 'development';

    this.logger.log(
      `Synchronizing SuperApp capabilities from GitLab (${superAppRepoUrl}) on branch '${targetBranch}'...`,
    );

    let pubspecRaw = '';
    try {
      pubspecRaw = await this.gitlabProvider.getFileContent(
        superAppRepoUrl,
        'pubspec.yaml',
        targetBranch,
      );
    } catch (gitErr: any) {
      this.logger.error(
        `Failed to fetch pubspec.yaml from GitLab branch '${targetBranch}': ${gitErr.message}`,
      );
      throw new BadRequestException(
        `Failed to sync SuperApp capabilities from GitLab (${superAppRepoUrl}) on branch '${targetBranch}': ${gitErr.message}`,
      );
    }

    if (!pubspecRaw) {
      throw new BadRequestException(
        `Empty pubspec.yaml retrieved from GitLab (${superAppRepoUrl}) on branch '${targetBranch}'.`,
      );
    }

    const parsedPubspec = YAML.parse(pubspecRaw);
    const deps = parsedPubspec?.dependencies || {};
    const superAppVersion = parsedPubspec?.version || '1.0.0';

    let manifestContent = '';
    try {
      manifestContent = await this.gitlabProvider.getFileContent(
        superAppRepoUrl,
        'android/app/src/main/AndroidManifest.xml',
        targetBranch,
      );
    } catch (manifestErr: any) {
      this.logger.debug(
        `Could not fetch AndroidManifest.xml from GitLab '${targetBranch}': ${manifestErr.message}`,
      );
    }

    let infoPlistContent = '';
    try {
      infoPlistContent = await this.gitlabProvider.getFileContent(
        superAppRepoUrl,
        'ios/Runner/Info.plist',
        targetBranch,
      );
    } catch (plistErr: any) {
      this.logger.debug(
        `Could not fetch Info.plist from GitLab '${targetBranch}': ${plistErr.message}`,
      );
    }

    let contractRaw = '';
    try {
      contractRaw = await this.gitlabProvider.getFileContent(
        superAppRepoUrl,
        'packages/contract/capabilities.json',
        targetBranch,
      );
    } catch (contractErr: any) {
      this.logger.debug(
        `Could not fetch packages/contract/capabilities.json from GitLab '${targetBranch}': ${contractErr?.message}`,
      );
    }

    let commitSha: string | undefined;
    try {
      commitSha = await this.gitlabProvider.resolveCommitSha(
        superAppRepoUrl,
        targetBranch,
      );
    } catch {
      // Commit sha is optional
    }

    const syncSource = `gitlab:${targetBranch}`;
    const contractCaps = contractRaw
      ? this.buildCapabilitiesFromContract(contractRaw, deps, syncSource)
      : null;

    const detectedCaps =
      contractCaps && contractCaps.length > 0
        ? contractCaps
        : this.buildCapabilitiesList(
            deps,
            manifestContent,
            infoPlistContent,
            syncSource,
          );

    const now = new Date().toISOString();
    let syncedCount = 0;

    // Map legacy DB permission keys to canonical capability keys to migrate existing rows cleanly
    const legacyAliases: Record<string, string[]> = {
      scan_qr_code: ['camera'],
      take_photo: ['camera_access'],
      get_location: ['location', 'geolocator'],
      biometric_auth: ['biometrics', 'local_auth'],
      secure_storage: ['storage', 'secure_vault'],
      webview_runtime: ['internet'],
    };

    const claimedIds = new Set<string>();

    for (const cap of detectedCaps) {
      let existing = await this.capabilityDefinitionRepository.findOne({
        where: { key: cap.key },
      });

      // If not found by canonical key, check if an existing legacy row can be migrated
      if (!existing && legacyAliases[cap.key]) {
        for (const alias of legacyAliases[cap.key]) {
          const legacyRow = await this.capabilityDefinitionRepository.findOne({
            where: { key: alias },
          });
          if (legacyRow && !claimedIds.has(legacyRow.id)) {
            existing = legacyRow;
            break;
          }
        }
      }

      if (existing) {
        existing.key = cap.key; // Crucial: ensure key is migrated to canonical key in PostgreSQL
        existing.name = cap.name;
        existing.category = cap.category;
        existing.description = cap.description;
        existing.isActive = true;
        existing.isAllowed = existing.isAllowed !== false;
        existing.isDeprecated = false;
        existing.minSuperAppVersion =
          existing.minSuperAppVersion || superAppVersion;
        existing.metadata = {
          ...(existing.metadata || {}),
          ...cap,
          commitSha,
          lastSyncedAt: now,
          source: syncSource,
          status: 'Active',
        };
        const saved = await this.capabilityDefinitionRepository.save(existing);
        claimedIds.add(saved.id);
      } else {
        const created = this.capabilityDefinitionRepository.create({
          key: cap.key,
          name: cap.name,
          category: cap.category,
          description: cap.description,
          isActive: true,
          isAllowed: true,
          isDeprecated: false,
          minSuperAppVersion: superAppVersion,
          metadata: {
            ...cap,
            commitSha,
            lastSyncedAt: now,
            source: 'gitlab:main',
            status: 'Active',
          },
        });
        const saved = await this.capabilityDefinitionRepository.save(created);
        claimedIds.add(saved.id);
      }
      syncedCount++;
    }

    // Reconcile capabilities against active source code on GitLab main.
    const activeSyncedKeys = new Set<string>();
    for (const cap of detectedCaps) {
      activeSyncedKeys.add(cap.key.toLowerCase());
    }

    const allDbPerms = await this.capabilityDefinitionRepository.find();
    let deactivatedCount = 0;
    for (const perm of allDbPerms) {
      const isStillPresent = activeSyncedKeys.has(perm.key.toLowerCase());
      const permMeta = (perm.metadata || {}) as Record<string, any>;
      const isAdminManaged =
        permMeta.source === 'manual' ||
        permMeta.source === 'proposal' ||
        Boolean(permMeta.sourceProposalId);
      if (!isStillPresent && perm.isActive && !isAdminManaged) {
        perm.isActive = false;
        perm.isDeprecated = true;
        perm.metadata = {
          ...(perm.metadata || {}),
          status: 'Deprecated',
          lastDeactivatedAt: now,
          source: 'reconciled-from-gitlab',
          deactivationReason: `Not detected in SuperApp repository (GitLab branch: ${targetBranch})`,
        };
        await this.capabilityDefinitionRepository.save(perm);
        deactivatedCount++;
        this.logger.log(
          `Deactivated capability '${perm.key}' in PostgreSQL: removed or not present in SuperApp on branch '${targetBranch}'.`,
        );
      }
    }

    this.logger.log(
      `Successfully synced ${syncedCount} capabilities (deactivated ${deactivatedCount} obsolete) from GitLab '${targetBranch}' into PostgreSQL database.`,
    );

    return {
      success: true,
      syncedCount,
      deactivatedCount,
      targetBranch,
      repoUrl: superAppRepoUrl,
      commitSha,
      syncedAt: now,
      capabilities: detectedCaps,
    };
  }

  private toCapabilityItem(perm: CapabilityDefinition): any {
    const meta = perm.metadata || {};
    return {
      id: perm.id,
      key: perm.key,
      name: perm.name,
      description: perm.description,
      category: perm.category || 'PLATFORM',
      requiredPermissions: meta.requiredPermissions || [perm.key],
      aliases: Array.isArray(perm.aliases) ? perm.aliases : [],
      detectionRules: perm.detectionRules || {},
      storeMapping: perm.storeMapping || {},
      platform: meta.platform || 'Cross-Platform',
      implementationType: meta.implementationType || 'FLUTTER_PLUGIN',
      providerPackage: meta.providerPackage || perm.key,
      jsBridgeMethod: meta.jsBridgeMethod || `FSASuperApp.${perm.key}()`,
      status: meta.archivedAt
        ? 'Archived'
        : perm.isActive === false
          ? 'Disabled'
          : perm.isDeprecated
            ? 'Deprecated'
            : 'Active',
      isActive: perm.isActive !== false,
      isAllowed: perm.isAllowed !== false,
      isDeprecated: Boolean(perm.isDeprecated),
      isArchived: Boolean(meta.archivedAt),
      archivedAt: meta.archivedAt,
      archivedBy: meta.archivedBy,
      source: meta.source || 'database-registry (synced from gitlab:main)',
      minSuperAppVersion: perm.minSuperAppVersion || '1.0.0',
      maxSuperAppVersion: perm.maxSuperAppVersion || undefined,
      lastSyncedAt: meta.lastSyncedAt,
      commitSha: meta.commitSha,
    };
  }

  /**
   * Enterprise Capability Access:
   * Serves SuperApp capabilities from the PostgreSQL Database Capability Registry.
   */
  async getCapabilities(options?: { refresh?: boolean; includeInactive?: boolean }) {
    if (options?.refresh) {
      await this.syncCapabilitiesFromGitLab();
    }

    const allActive = options?.includeInactive
      ? (
          await this.capabilityDefinitionRepository.find({
            order: { createdAt: 'ASC' },
          })
        ).filter((perm) => !(perm.metadata || {})?.archivedAt)
      : await this.capabilityDefinitionRepository.find({
          where: { isActive: true },
          order: { createdAt: 'ASC' },
        });

    const dbDefinitions: CapabilityDefinition[] = [];
    for (const perm of allActive) {
      const meta = perm.metadata || {};
      const isLegacyMock =
        ['microphone', 'camera', 'location', 'biometrics', 'storage'].includes(
          perm.key,
        ) &&
        (!meta.commitSha ||
          (meta.source !== 'gitlab:main' &&
            meta.source !== 'gitlab:development' &&
            !String(meta.source || '').startsWith('gitlab:')) ||
          meta.providerPackage === perm.key ||
          !meta.providerPackage?.includes(':'));

      if (isLegacyMock) {
        perm.isActive = false;
        perm.metadata = {
          ...meta,
          status: 'Deprecated',
          deactivationReason:
            'Mock seed data. Microphone is not supported by native SuperApp shell yet.',
        };
        await this.capabilityDefinitionRepository.save(perm);
        this.logger.log(
          `Automatically deactivated legacy mock capability '${perm.key}'.`,
        );
      } else {
        dbDefinitions.push(perm);
      }
    }

    if (dbDefinitions.length === 0) {
      if (options?.includeInactive) return [];
      try {
        const syncRes = await this.syncCapabilitiesFromGitLab();
        return syncRes.capabilities;
      } catch (err: any) {
        this.logger.warn(`Could not sync on empty DB: ${err.message}`);
        return [];
      }
    }

    return dbDefinitions.map((perm) => this.toCapabilityItem(perm));
  }

  /**
   * Pre-Publish Hard Gate: Validates declared MiniApp capabilities against the active
   * PostgreSQL database registry (synced from GitLab).
   */
  async validateMiniAppCapabilities(permissions: any[]): Promise<{
    isValid: boolean;
    errors: Record<string, string>;
    unsupportedCapabilities: string[];
    degradedCapabilities: string[];
    activeRegistryKeys: string[];
  }> {
    const realCapabilities = await this.getCapabilities();
    const activeRegistryKeys = realCapabilities.map((c) => c.key.toLowerCase());
    const activeKeySet = new Set(activeRegistryKeys);

    for (const cap of realCapabilities) {
      for (const k of collectDefinitionKeys(cap)) {
        activeKeySet.add(k);
      }
    }

    const errors: Record<string, string> = {};
    const unsupportedCapabilities: string[] = [];
    const degradedCapabilities: string[] = [];

    if (!Array.isArray(permissions) || permissions.length === 0) {
      return {
        isValid: true,
        errors,
        unsupportedCapabilities,
        degradedCapabilities,
        activeRegistryKeys,
      };
    }

    for (let index = 0; index < permissions.length; index++) {
      const perm = permissions[index];
      const rawKey = (
        typeof perm === 'string'
          ? perm
          : perm.type || perm.key || perm.name || ''
      ).trim();
      if (!rawKey) continue;

      const lowerKey = rawKey.toLowerCase();
      const isRequired = typeof perm === 'object' && perm.required !== false;

      const isSupported = activeKeySet.has(lowerKey);

      if (!isSupported) {
        if (isRequired) {
          errors[`permissions.${index}.capability`] =
            `Required capability "${rawKey}" is not supported by the current SuperApp host shell. Please mark it as optional or request shell support.`;
          unsupportedCapabilities.push(rawKey);
        } else {
          degradedCapabilities.push(rawKey);
          this.logger.log(
            `MiniApp declares optional capability "${rawKey}" not currently supported by host shell - permitted with graceful degradation.`,
          );
        }
      }
    }

    return {
      isValid: Object.keys(errors).length === 0,
      errors,
      unsupportedCapabilities,
      degradedCapabilities,
      activeRegistryKeys,
    };
  }

  /**
   * Runtime SDK & JS Bridge Contract Manifest
   */
  async getJsBridgeManifest() {
    const realCapabilities = await this.getCapabilities();
    const activeKeys = realCapabilities.map((c) => c.key);

    return {
      sdkVersion: '1.0.0',
      hostVersion: '1.0.0',
      bridgeNamespace: 'FSASuperApp',
      supportedCapabilities: realCapabilities.map((c) => ({
        key: c.key,
        name: c.name,
        category: c.category,
        jsBridgeMethod: c.jsBridgeMethod,
        description: c.description,
      })),
      supportedCapabilityKeys: activeKeys,
      introspectionMethod:
        'FSASuperApp.canIUse(capabilityKey: string): Promise<boolean>',
      standardRejectionEnvelope: {
        code: 'CAPABILITY_UNSUPPORTED',
        message: 'Host shell does not support capability: {capabilityKey}',
        hostVersion: '1.0.0',
        supportedCapabilities: activeKeys,
      },
    };
  }

  /**
   * Builds the canonical capability list from `packages/contract/capabilities.json`
   * (single source of truth), enriched with platform metadata from PLATFORM_CAPABILITIES.
   */
  private buildCapabilitiesFromContract(
    contractRaw: string,
    deps: Record<string, any>,
    detectionSource: string,
  ): any[] | null {
    try {
      const parsed = JSON.parse(contractRaw);
      if (!Array.isArray(parsed?.capabilities) || parsed.capabilities.length === 0) {
        return null;
      }

      const categoryByKey: Record<string, string> = {
        scan_qr_code: 'MEDIA_HARDWARE',
        take_photo: 'MEDIA_HARDWARE',
        photo_library: 'MEDIA_HARDWARE',
        get_location: 'LOCATION',
        biometric_auth: 'SECURITY',
        nfc: 'MEDIA_HARDWARE',
        secure_storage: 'SECURITY',
      };

      return parsed.capabilities
        .filter((c: any) => typeof c?.key === 'string' && c.key.trim().length > 0)
        .map((c: any) => {
          const key = c.key.trim().toLowerCase();
          const platformSpec = PLATFORM_CAPABILITIES.find((p) => p.key === key);
          const pluginPkg = platformSpec?.plugin?.split(':')[0]?.trim();
          const depVersion = pluginPkg && deps[pluginPkg] ? `${pluginPkg}: ${deps[pluginPkg]}` : platformSpec?.plugin || key;
          const method = typeof c.method === 'string' && c.method ? c.method : key;

          return {
            id: `cap-${key.replace(/_/g, '-')}`,
            key,
            name: platformSpec?.name || key.replace(/_/g, ' ').replace(/\b\w/g, (ch: string) => ch.toUpperCase()),
            description: c.description || `${key} capability`,
            category: categoryByKey[key] || 'PLATFORM',
            requiredPermissions: platformSpec?.android || [key],
            platform: 'Cross-Platform',
            implementationType: 'FLUTTER_PLUGIN',
            providerPackage: depVersion,
            jsBridgeMethod: `FSASuperApp.${method}()`,
            status: 'Active',
            source: detectionSource,
          };
        });
    } catch (err: any) {
      this.logger.warn(`Failed to parse packages/contract/capabilities.json: ${err?.message}`);
      return null;
    }
  }

  private buildCapabilitiesList(
    deps: Record<string, any>,
    manifestContent: string,
    infoPlistContent: string = '',
    detectionSource: string = 'gitlab:main',
  ) {
    const capabilities: any[] = [];

    const extractPlistString = (key: string): string => {
      const regex = new RegExp(
        `<key>${key}</key>\\s*<string>([^<]+)</string>`,
        'i',
      );
      const match = infoPlistContent.match(regex);
      return match ? match[1].trim() : '';
    };

    // 1. Scan QR Code capability
    if (
      deps['image_picker'] ||
      deps['mobile_scanner'] ||
      deps['qr_code_scanner'] ||
      manifestContent.includes('CAMERA') ||
      infoPlistContent.includes('NSCameraUsageDescription')
    ) {
      capabilities.push({
        id: 'cap-scan-qr',
        key: 'scan_qr_code',
        name: 'Scan QR Code',
        description:
          extractPlistString('NSCameraUsageDescription') ||
          'Native QR code scanning bridge for merchant codes, payment tokens, and digital ID verification.',
        category: 'MEDIA_HARDWARE',
        requiredPermissions: ['camera'],
        platform: 'Cross-Platform',
        implementationType: 'NATIVE_BRIDGE',
        providerPackage: deps['mobile_scanner']
          ? `mobile_scanner: ${deps['mobile_scanner']}`
          : 'image_picker / native_camera',
        jsBridgeMethod: 'FSASuperApp.scanQRCode()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 2. Camera & Photo Capture
    if (
      deps['image_picker'] ||
      manifestContent.includes('CAMERA') ||
      infoPlistContent.includes('NSCameraUsageDescription') ||
      infoPlistContent.includes('NSPhotoLibraryUsageDescription')
    ) {
      capabilities.push({
        id: 'cap-photo-capture',
        key: 'take_photo',
        name: 'Camera & Document Capture',
        description:
          extractPlistString('NSCameraUsageDescription') ||
          'Take photos and scan QR codes for identity verification and document uploads.',
        category: 'MEDIA_HARDWARE',
        requiredPermissions: ['camera'],
        platform: 'Cross-Platform',
        implementationType: 'FLUTTER_PLUGIN',
        providerPackage: deps['image_picker']
          ? `image_picker: ${deps['image_picker']}`
          : 'image_picker: ^1.1.2',
        jsBridgeMethod: 'FSASuperApp.takePhoto()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 3. Geolocation Services
    if (
      deps['geolocator'] ||
      deps['location'] ||
      manifestContent.includes('LOCATION') ||
      infoPlistContent.includes('NSLocation')
    ) {
      capabilities.push({
        id: 'cap-location',
        key: 'get_location',
        name: 'Geolocation Services',
        description:
          extractPlistString('NSLocationWhenInUseUsageDescription') ||
          extractPlistString('NSLocationAlwaysUsageDescription') ||
          'Find nearby service centers, verify local branches, and use map features.',
        category: 'LOCATION',
        requiredPermissions: ['location'],
        platform: 'Cross-Platform',
        implementationType: 'FLUTTER_PLUGIN',
        providerPackage: deps['geolocator']
          ? `geolocator: ${deps['geolocator']}`
          : 'geolocator: ^14.0.3',
        jsBridgeMethod: 'FSASuperApp.getLocation()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 4. Biometric Authentication
    if (
      deps['local_auth'] ||
      manifestContent.includes('BIOMETRIC') ||
      infoPlistContent.includes('NSFaceIDUsageDescription')
    ) {
      capabilities.push({
        id: 'cap-biometric',
        key: 'biometric_auth',
        name: 'Biometric Authentication',
        description:
          extractPlistString('NSFaceIDUsageDescription') ||
          'Log in and approve transactions quickly and securely using Face ID or fingerprint.',
        category: 'SECURITY',
        requiredPermissions: ['biometrics'],
        platform: 'Cross-Platform',
        implementationType: 'FLUTTER_PLUGIN',
        providerPackage: deps['local_auth']
          ? `local_auth: ${deps['local_auth']}`
          : 'local_auth: ^3.0.2',
        jsBridgeMethod: 'FSASuperApp.authenticateBiometric()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 5. Secure Vault Storage
    if (
      deps['flutter_secure_storage'] ||
      infoPlistContent.includes('NSPhotoLibrary')
    ) {
      capabilities.push({
        id: 'cap-secure-storage',
        key: 'secure_storage',
        name: 'Secure Vault Storage',
        description:
          'Keep user login tokens and sensitive data safely encrypted on the device.',
        category: 'SECURITY',
        requiredPermissions: ['storage'],
        platform: 'Cross-Platform',
        implementationType: 'FLUTTER_PLUGIN',
        providerPackage: `flutter_secure_storage: ${deps['flutter_secure_storage']}`,
        jsBridgeMethod: 'FSASuperApp.getSecureStorage()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 6. Sandboxed WebView Runtime
    if (deps['webview_flutter'] || manifestContent.includes('INTERNET')) {
      capabilities.push({
        id: 'cap-webview',
        key: 'webview_runtime',
        name: 'Sandboxed WebView Runtime',
        description:
          'Runs web-based MiniApps securely inside the SuperApp with native bridge support.',
        category: 'PLATFORM',
        requiredPermissions: ['internet'],
        platform: 'Cross-Platform',
        implementationType: 'FLUTTER_PLUGIN',
        providerPackage: deps['webview_flutter']
          ? `webview_flutter: ${deps['webview_flutter']}`
          : 'webview_flutter: ^4.10.0',
        jsBridgeMethod: 'FSASuperApp.postMessage()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 7. Microphone & Audio Recording capability
    if (
      deps['record'] ||
      deps['audio_recorder'] ||
      deps['sound_recorder'] ||
      deps['audioplayers'] ||
      deps['flutter_sound'] ||
      manifestContent.includes('RECORD_AUDIO')
    ) {
      capabilities.push({
        id: 'cap-microphone',
        key: 'microphone',
        name: 'Microphone & Audio Capture',
        description:
          extractPlistString('NSMicrophoneUsageDescription') ||
          'Audio capture and voice recording bridge for speech-to-text, voice notes, and customer support audio.',
        category: 'MEDIA_HARDWARE',
        requiredPermissions: ['microphone'],
        platform: 'Cross-Platform',
        implementationType: 'FLUTTER_PLUGIN',
        providerPackage: deps['record']
          ? `record: ${deps['record']}`
          : deps['audioplayers']
            ? `audioplayers: ${deps['audioplayers']}`
            : 'native_audio_record',
        jsBridgeMethod: 'FSASuperApp.microphone()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 8. Near Field Communication (NFC) capability
    if (
      deps['nfc_manager'] ||
      deps['flutter_nfc_kit'] ||
      manifestContent.includes('NFC')
    ) {
      capabilities.push({
        id: 'cap-nfc',
        key: 'nfc',
        name: 'Near Field Communication (NFC)',
        description:
          extractPlistString('NFCReaderUsageDescription') ||
          'Contactless card and tag reading for electronic identity, transit cards, and tap-to-pay tokenization.',
        category: 'MEDIA_HARDWARE',
        requiredPermissions: ['nfc'],
        platform: 'Cross-Platform',
        implementationType: 'FLUTTER_PLUGIN',
        providerPackage: deps['nfc_manager']
          ? `nfc_manager: ${deps['nfc_manager']}`
          : 'nfc_manager: ^3.3.0',
        jsBridgeMethod: 'FSASuperApp.readNfc()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 9. Bluetooth Low Energy capability
    if (
      deps['flutter_blue_plus'] ||
      deps['flutter_blue'] ||
      deps['bluetooth_low_energy'] ||
      manifestContent.includes('BLUETOOTH')
    ) {
      capabilities.push({
        id: 'cap-bluetooth',
        key: 'bluetooth',
        name: 'Bluetooth Low Energy',
        description:
          extractPlistString('NSBluetoothAlwaysUsageDescription') ||
          'Peripheral Bluetooth LE discovery and communication for external POS terminals and IoT devices.',
        category: 'CONNECTIVITY',
        requiredPermissions: ['bluetooth'],
        platform: 'Cross-Platform',
        implementationType: 'FLUTTER_PLUGIN',
        providerPackage: deps['flutter_blue_plus']
          ? `flutter_blue_plus: ${deps['flutter_blue_plus']}`
          : 'flutter_blue_plus: ^1.30.0',
        jsBridgeMethod: 'FSASuperApp.connectBluetooth()',
        status: 'Active',
        source: detectionSource,
      });
    }

    // 10. Generic Dynamic Extension
    const handledFrameworkPackages = new Set([
      'flutter',
      'flutter_riverpod',
      'riverpod_annotation',
      'go_router',
      'get_it',
      'injectable',
      'url_launcher',
      'dio',
      'retrofit',
      'carousel_slider',
      'google_fonts',
      'flutter_secure_storage',
      'app_links',
      'web',
      'webview_flutter',
      'geolocator',
      'image_picker',
      'local_auth',
      'record',
      'nfc_manager',
      'flutter_blue_plus',
      'cupertino_icons',
      'ma_flutter_kyc',
      'sc_public_miniapp',
      'sc_private_miniapp',
    ]);

    for (const [pkg, version] of Object.entries(deps)) {
      if (
        !handledFrameworkPackages.has(pkg) &&
        !pkg.startsWith('flutter_test')
      ) {
        capabilities.push({
          id: `cap-${pkg}`,
          key: pkg,
          name: pkg.replace(/_/g, ' ').toUpperCase(),
          description: `Dynamically integrated Flutter capability provider (${pkg}).`,
          category: 'DYNAMIC_EXTENSION',
          requiredPermissions: [pkg],
          platform: 'Cross-Platform',
          implementationType: 'FLUTTER_PLUGIN',
          providerPackage: `${pkg}: ${typeof version === 'object' ? 'custom' : version}`,
          status: 'Active',
          source: detectionSource,
        });
      }
    }

    return capabilities;
  }
}

// Backwards-compatible alias
export { CapabilitiesService as PermissionsService };
