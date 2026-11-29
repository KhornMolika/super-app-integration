import * as crypto from 'crypto';
import { FindOperator } from 'typeorm';
import { MiniApp } from '../../../src/miniapps/entities/miniapp.entity';
import { MiniAppVersion } from '../../../src/miniapps/entities/miniapp-version.entity';
import { MiniAppVersionCapability } from '../../../src/miniapps/entities/miniapp-version-capability.entity';
import { MiniAppBuild } from '../../../src/miniapps/entities/miniapp-build.entity';
import { MiniAppScan } from '../../../src/miniapps/entities/miniapp-scan.entity';
import { Identity } from '../../../src/identities/entities/identity.entity';

type OrderMap = Record<string, 'ASC' | 'DESC' | 'asc' | 'desc'>;

export function matchesOperator(value: any, op: FindOperator<any>): boolean {
  switch (op.type) {
    case 'isNull':
      return value === null || value === undefined;
    case 'in': {
      const list = Array.isArray(op.value) ? op.value : [];
      return list.includes(value);
    }
    case 'not': {
      if (op.value instanceof FindOperator) {
        return !matchesOperator(value, op.value);
      }
      return value !== op.value;
    }
    case 'lessThanOrEqual': {
      if (value === null || value === undefined) return false;
      const num = (x: any) =>
        x instanceof Date
          ? x.getTime()
          : typeof x === 'number'
            ? x
            : new Date(x).getTime();
      return num(value) <= num(op.value);
    }
    default:
      throw new Error(`Unsupported FindOperator in E2E InMemoryRepository: ${op.type}`);
  }
}

export function matchesWhere(
  row: Record<string, any>,
  criteria?: Record<string, any> | Array<Record<string, any>>,
): boolean {
  if (!criteria) return true;
  if (Array.isArray(criteria)) {
    if (criteria.length === 0) return true;
    return criteria.some((c) => matchesWhere(row, c));
  }
  return Object.entries(criteria).every(([k, v]) => {
    if (v === undefined) return true;
    if (v instanceof FindOperator) {
      return matchesOperator(row[k], v);
    }
    return row[k] === v;
  });
}

function compareValues(a: any, b: any): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (a instanceof Date || b instanceof Date) {
    const ta = a instanceof Date ? a.getTime() : new Date(a).getTime();
    const tb = b instanceof Date ? b.getTime() : new Date(b).getTime();
    return ta - tb;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b));
}

export function sortRows<T extends Record<string, any>>(rows: T[], order?: OrderMap): T[] {
  if (!order) return [...rows];
  const entries = Object.entries(order);
  if (entries.length === 0) return [...rows];
  return [...rows].sort((a, b) => {
    for (const [k, dir] of entries) {
      const cmp = compareValues(a[k], b[k]);
      if (cmp !== 0) {
        return String(dir).toUpperCase() === 'DESC' ? -cmp : cmp;
      }
    }
    return 0;
  });
}

class InMemoryQueryBuilder<T extends Record<string, any>> {
  private distinctCols: string[] = [];
  private whereClause?: Record<string, any> | Array<Record<string, any>>;
  private sqlFilter?: { col: string; value: any };
  private orderMap: OrderMap = {};
  private updatePatch?: Record<string, any>;
  private params: Record<string, any> = {};

  constructor(private readonly repo: InMemoryRepository<T>) {}

  select(_cols: string[]): this {
    return this;
  }

  distinctOn(cols: string[]): this {
    this.distinctCols = cols.map((c) => (c.includes('.') ? c.split('.').pop()! : c));
    return this;
  }

  where(
    criteria: string | Record<string, any> | Array<Record<string, any>>,
    params?: Record<string, any>,
  ): this {
    if (typeof criteria === 'string') {
      const match = criteria.match(/(?:\w+\.)?(\w+)\s*=\s*:(\w+)/);
      if (match && params) {
        this.sqlFilter = { col: match[1], value: params[match[2]] };
      }
      if (params) Object.assign(this.params, params);
    } else {
      this.whereClause = criteria;
    }
    return this;
  }

  orderBy(col: string, dir: 'ASC' | 'DESC' = 'ASC'): this {
    const clean = col.includes('.') ? col.split('.').pop()! : col;
    this.orderMap = { [clean]: dir };
    return this;
  }

  addOrderBy(col: string, dir: 'ASC' | 'DESC' = 'ASC'): this {
    const clean = col.includes('.') ? col.split('.').pop()! : col;
    this.orderMap[clean] = dir;
    return this;
  }

  update(_entity?: any): this {
    return this;
  }

  set(patch: Record<string, any>): this {
    this.updatePatch = patch;
    return this;
  }

  setParameters(params: Record<string, any>): this {
    Object.assign(this.params, params);
    return this;
  }

  async execute(): Promise<{ affected: number }> {
    if (!this.updatePatch) return { affected: 0 };
    let affected = 0;
    for (const row of this.repo.rows) {
      if (this.sqlFilter && row[this.sqlFilter.col] !== this.sqlFilter.value) continue;
      if (this.whereClause && !matchesWhere(row, this.whereClause)) continue;
      for (const [k, v] of Object.entries(this.updatePatch)) {
        if (typeof v === 'function' && this.params.patch) {
          const patchObj = JSON.parse(this.params.patch);
          if (k === 'integrationConfig') {
            (row as any).integrationConfig = { ...((row as any).integrationConfig || {}), ...patchObj };
          } else if (k === 'revision') {
            const rev = { ...((row as any).revision || {}) };
            rev.integrationConfig = { ...(rev.integrationConfig || {}), ...patchObj };
            (row as any).revision = rev;
          }
        } else {
          (row as any)[k] = v;
        }
      }
      affected++;
    }
    return { affected };
  }

  async getMany(): Promise<T[]> {
    let items = await this.repo.find({
      where: this.whereClause,
      order: Object.keys(this.orderMap).length ? this.orderMap : undefined,
    });
    if (this.sqlFilter) {
      items = items.filter((r) => r[this.sqlFilter!.col] === this.sqlFilter!.value);
    }
    if (this.distinctCols.length > 0) {
      const seen = new Set<string>();
      const deduped: T[] = [];
      for (const item of items) {
        const key = this.distinctCols.map((c) => String(item[c] ?? '')).join('|');
        if (!seen.has(key)) {
          seen.add(key);
          deduped.push(item);
        }
      }
      return deduped;
    }
    return items;
  }

  async getOne(): Promise<T | null> {
    const all = await this.getMany();
    return all[0] ?? null;
  }
}

export class InMemoryRepository<T extends Record<string, any>> {
  rows: T[] = [];
  private seq = 1;

  constructor(protected readonly uniqueKeys: string[] = []) {}

  protected cloneRow(row: T): T {
    return { ...row };
  }

  create(data: Partial<T>): T {
    return { ...data } as T;
  }

  async find(
    opts: {
      where?: Record<string, any> | Array<Record<string, any>>;
      order?: OrderMap;
      take?: number;
      skip?: number;
      relations?: Record<string, boolean>;
    } = {},
  ): Promise<T[]> {
    let matched = this.rows.filter((r) => matchesWhere(r, opts.where));
    matched = sortRows(matched, opts.order);
    const start = opts.skip ?? 0;
    const sliced =
      opts.take !== undefined ? matched.slice(start, start + opts.take) : matched.slice(start);
    return sliced.map((r) => this.cloneRow(r));
  }

  async findOne(opts: {
    where: Record<string, any> | Array<Record<string, any>>;
    order?: OrderMap;
    relations?: Record<string, boolean>;
  }): Promise<T | null> {
    const found = await this.find({
      where: opts.where,
      order: opts.order,
      relations: opts.relations,
      take: 1,
    });
    return found[0] ?? null;
  }

  async findAndCount(
    opts: {
      where?: Record<string, any> | Array<Record<string, any>>;
      order?: OrderMap;
      take?: number;
      skip?: number;
    } = {},
  ): Promise<[T[], number]> {
    const matched = sortRows(
      this.rows.filter((r) => matchesWhere(r, opts.where)),
      opts.order,
    );
    const total = matched.length;
    const start = opts.skip ?? 0;
    const sliced =
      opts.take !== undefined ? matched.slice(start, start + opts.take) : matched.slice(start);
    return [sliced.map((r) => this.cloneRow(r)), total];
  }

  async save(entity: T | T[]): Promise<any> {
    if (Array.isArray(entity)) {
      const out: T[] = [];
      for (const item of entity) {
        out.push(await this.save(item));
      }
      return out;
    }
    const e = entity as any;
    const idx = e.id
      ? this.rows.findIndex((r) => r.id === e.id)
      : this.rows.findIndex((r) => r === e);
    const now = new Date(Date.now() + this.seq++);
    if (idx >= 0) {
      const merged = { ...this.rows[idx], ...e, updatedAt: now };
      this.rows[idx] = merged;
      return this.cloneRow(merged);
    }
    for (const key of this.uniqueKeys) {
      if (e[key] !== undefined && this.rows.some((r) => r[key] === e[key])) {
        throw Object.assign(new Error(`duplicate key on ${key}`), { code: '23505' });
      }
    }
    const created = {
      ...e,
      id: e.id ?? crypto.randomUUID(),
      createdAt: e.createdAt ?? now,
      updatedAt: now,
    };
    this.rows.push(created);
    return this.cloneRow(created);
  }

  async update(
    criteria: string | Record<string, any> | Array<Record<string, any>>,
    patch: Partial<T>,
  ): Promise<{ affected: number }> {
    const where = typeof criteria === 'string' ? { id: criteria } : criteria;
    let affected = 0;
    const now = new Date(Date.now() + this.seq++);
    for (let i = 0; i < this.rows.length; i++) {
      if (matchesWhere(this.rows[i], where)) {
        this.rows[i] = { ...this.rows[i], ...patch, updatedAt: now };
        affected++;
      }
    }
    return { affected };
  }

  async delete(
    criteria: string | Record<string, any> | Array<Record<string, any>>,
  ): Promise<{ affected: number }> {
    const where = typeof criteria === 'string' ? { id: criteria } : criteria;
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => !matchesWhere(r, where));
    return { affected: before - this.rows.length };
  }

  createQueryBuilder(_alias?: string): InMemoryQueryBuilder<T> {
    return new InMemoryQueryBuilder<T>(this);
  }
}

export class InMemoryMiniAppBuildRepository extends InMemoryRepository<MiniAppBuild> {
  async query(sql: string, params: any[] = []): Promise<any> {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (normalized.includes('FROM "mini_app_builds"') && normalized.includes('WHERE "miniAppId" = $1')) {
      const appId = params[0];
      const latest = sortRows(
        this.rows.filter((r) => r.miniAppId === appId),
        { createdAt: 'DESC' },
      )[0];
      return latest ? [{ buildStatus: latest.buildStatus, createdAt: latest.createdAt }] : [];
    }

    if (normalized.includes('DISTINCT ON ("miniAppId") "miniAppId", "buildStatus"')) {
      const inProgress = new Set(['QUEUED', 'BUILDING', 'RUNNING']);
      const byApp = new Map<string, MiniAppBuild>();
      for (const row of sortRows(this.rows, { createdAt: 'DESC' })) {
        if (!byApp.has(row.miniAppId)) {
          byApp.set(row.miniAppId, row);
        }
      }
      return Array.from(byApp.values())
        .filter((r) => inProgress.has(String(r.buildStatus).toUpperCase()))
        .map((r) => ({ miniAppId: r.miniAppId }));
    }

    if (normalized.startsWith('UPDATE "mini_app_builds" b SET')) {
      const [stageId, stageJson, isFailure, failureMsg] = params;
      const stage = JSON.parse(stageJson);
      const inProgress = new Set(['QUEUED', 'BUILDING', 'RUNNING']);
      const byApp = new Map<string, MiniAppBuild>();
      for (const row of sortRows(this.rows, { createdAt: 'DESC' })) {
        if (!byApp.has(row.miniAppId)) {
          byApp.set(row.miniAppId, row);
        }
      }
      const returned: Array<{ miniAppId: string; buildStages: any }> = [];
      for (const latest of byApp.values()) {
        if (!inProgress.has(String(latest.buildStatus).toUpperCase())) continue;
        const idx = this.rows.findIndex((r) => r.id === latest.id);
        if (idx < 0) continue;
        const nextStages = { ...(this.rows[idx].buildStages || {}), [stageId]: stage };
        this.rows[idx] = {
          ...this.rows[idx],
          buildStages: nextStages,
          ...(isFailure
            ? {
                buildStatus: 'FAILED',
                buildError: failureMsg ?? undefined,
                completedAt: new Date(),
              }
            : {}),
          updatedAt: new Date(),
        };
        returned.push({ miniAppId: latest.miniAppId, buildStages: nextStages });
      }
      return [returned, returned.length];
    }

    throw new Error(`Unsupported raw SQL in InMemoryMiniAppBuildRepository: ${normalized}`);
  }
}

export class InMemoryMiniAppRepository extends InMemoryRepository<MiniApp> {
  readonly manager: { getRepository: (entity: any) => InMemoryRepository<any> };

  constructor(
    public readonly versionRepo: InMemoryRepository<MiniAppVersion>,
    public readonly capRepo: InMemoryRepository<MiniAppVersionCapability>,
    public readonly identityRepo: InMemoryRepository<Identity>,
  ) {
    super(['appId']);
    this.manager = {
      getRepository: (entity: any) => {
        if (entity === MiniAppVersion) return this.versionRepo;
        if (entity === MiniAppVersionCapability) return this.capRepo;
        if (entity === MiniApp) return this;
        throw new Error(`Unexpected entity in InMemoryMiniAppRepository.manager: ${entity?.name}`);
      },
    };
  }

  protected cloneRow(row: MiniApp): MiniApp {
    const entity = new MiniApp();
    Object.assign(entity, row);

    const versionRows = sortRows(
      this.versionRepo.rows.filter((v) => v.miniAppId === row.id),
      { createdAt: 'DESC' },
    );

    if (versionRows.length > 0) {
      // Clear virtuals before running @AfterLoad() so versionRepo is authoritative
      delete (entity as any).pendingRevision;
      delete (entity as any).versionStage;
      delete (entity as any).currentReleaseVersion;
      delete (entity as any).integrationConfig;
      delete (entity as any).homeWidget;
      delete (entity as any).capabilities;
      entity.versions = versionRows.map((v) => {
        const ver = new MiniAppVersion();
        Object.assign(ver, v);
        ver.capabilityRows = this.capRepo.rows
          .filter((c) => c.versionId === v.id)
          .map((c) => ({ ...c }));
        ver.loadPermissions();
        return ver;
      });
      entity.loadPendingRevision();
    } else if (Array.isArray(row.versions)) {
      entity.versions = row.versions.map((v) => Object.assign(new MiniAppVersion(), v));
      entity.loadPendingRevision();
    }

    if (row.ownerId && !entity.owner) {
      const owner = this.identityRepo.rows.find((u) => u.id === row.ownerId);
      if (owner) {
        entity.owner = { ...owner };
      }
    }

    return entity;
  }

  create(data: Partial<MiniApp>): MiniApp {
    const entity = new MiniApp();
    Object.assign(entity, data);
    return entity;
  }

  async save(entity: MiniApp | MiniApp[]): Promise<any> {
    if (Array.isArray(entity)) {
      const out: MiniApp[] = [];
      for (const item of entity) {
        out.push(await this.save(item));
      }
      return out;
    }
    const stored: any = { ...entity };
    // Avoid freezing stale virtual fields when version rows exist
    const saved = await super.save(stored);
    return saved;
  }
}
