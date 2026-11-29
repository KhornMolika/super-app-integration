import { ConflictException } from '@nestjs/common';
import { MiniappsService } from './miniapps.service';

/**
 * Registration must not create a second mini app with a name, App ID or slug
 * that is already taken (found on prod: the wizard let a duplicate name through).
 */
function build(taken: { appId?: string[]; name?: string[]; slug?: string[] }) {
  // Minimal query builder: matches the first where() value against `taken`
  const createQueryBuilder = jest.fn(() => {
    let field = '';
    let value = '';
    const qb: any = {
      where: jest.fn((sql: string, params: Record<string, string>) => {
        field = Object.keys(params)[0];
        value = params[field];
        return qb;
      }),
      andWhere: jest.fn(() => qb),
      getCount: jest.fn(async () => {
        const list = (taken as any)[field] || [];
        return list.some((t: string) =>
          field === 'name'
            ? t.toLowerCase() === value.toLowerCase()
            : t === value,
        )
          ? 1
          : 0;
      }),
    };
    return qb;
  });
  const miniappRepository = { createQueryBuilder, findOne: jest.fn() };
  const service = new MiniappsService(
    miniappRepository as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );
  return { service, miniappRepository };
}

describe('MiniappsService.assertUnique', () => {
  it('rejects a name that is already used, ignoring case', async () => {
    const { service } = build({ name: ['QA Prod Chrome 20261129'] });
    await expect(
      service.assertUnique({
        appId: 'com.fsa.new',
        name: 'qa prod chrome 20261129',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects an App ID or slug that is already used', async () => {
    const { service } = build({
      appId: ['com.fsa.taken'],
      slug: ['taken-slug'],
    });
    await expect(
      service.assertUnique({ appId: 'com.fsa.taken', name: 'Fresh' }),
    ).rejects.toThrow(/App ID "com.fsa.taken"/);
    await expect(
      service.assertUnique({ appId: 'com.fsa.free', slug: 'taken-slug' }),
    ).rejects.toThrow(/slug "taken-slug"/);
  });

  it('accepts values nobody uses', async () => {
    const { service } = build({ name: ['Other'], appId: ['com.other'] });
    await expect(
      service.assertUnique({
        appId: 'com.fsa.new',
        name: 'Brand New',
        slug: 'brand-new',
      }),
    ).resolves.toBeUndefined();
  });

  it('create() checks uniqueness before saving', async () => {
    const { service } = build({ name: ['Dup'] });
    const helper = { create: jest.fn() };
    (service as any).miniappMutationHelper = helper;
    await expect(
      service.create({ appId: 'com.fsa.x', name: 'Dup' } as any),
    ).rejects.toThrow(ConflictException);
    expect(helper.create).not.toHaveBeenCalled();
  });
});
