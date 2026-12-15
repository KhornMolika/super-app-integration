import { NotFoundException } from '@nestjs/common';
import { MiniAppIdentifierPipe } from './miniapp-identifier.pipe';

describe('MiniAppIdentifierPipe', () => {
  const miniapps = {
    resolveIdentifier: jest.fn(),
  };
  const pipe = new MiniAppIdentifierPipe(miniapps as any);

  beforeEach(() => {
    miniapps.resolveIdentifier.mockReset();
  });

  it('keeps a UUID returned by the resolver', async () => {
    const id = '09531a98-12e7-4826-8800-28a5d7993fb2';
    miniapps.resolveIdentifier.mockResolvedValue(id);

    await expect(pipe.transform(id, {} as any)).resolves.toBe(id);
  });

  it('resolves a slug or App ID to the row UUID', async () => {
    const id = '09531a98-12e7-4826-8800-28a5d7993fb2';
    miniapps.resolveIdentifier.mockResolvedValue(id);

    await expect(pipe.transform('nova-insurance-fsa', {} as any)).resolves.toBe(id);
    expect(miniapps.resolveIdentifier).toHaveBeenCalledWith('nova-insurance-fsa');
  });

  it('rejects an unknown identifier with 404', async () => {
    miniapps.resolveIdentifier.mockResolvedValue(null);

    await expect(pipe.transform('missing-slug', {} as any)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects an empty identifier', async () => {
    await expect(pipe.transform('  ', {} as any)).rejects.toBeInstanceOf(NotFoundException);
    expect(miniapps.resolveIdentifier).not.toHaveBeenCalled();
  });
});
