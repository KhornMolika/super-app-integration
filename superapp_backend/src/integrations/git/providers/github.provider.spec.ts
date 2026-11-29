import { GitHubProvider } from './github.provider';

/**
 * validateFlutterPackage must only accept a repository that really has a
 * pubspec.yaml with a name. Found on prod: vercel/next.js (no pubspec.yaml)
 * was reported valid, with a package name made up from the repo name.
 */
function provider(file: string | Error) {
  const p = new GitHubProvider({ get: () => undefined } as any);
  jest.spyOn(p, 'getFileContent').mockImplementation(async () => {
    if (file instanceof Error) throw file;
    return file;
  });
  return p;
}

describe('GitHubProvider.validateFlutterPackage', () => {
  const url = 'https://github.com/acme/some-repo.git';

  it('rejects a repository without pubspec.yaml', async () => {
    const v = await provider(
      new Error("File 'pubspec.yaml' could not be fetched"),
    ).validateFlutterPackage(url);
    expect(v.isValid).toBe(false);
    expect(v.packageName).toBeUndefined();
    expect(v.error).toMatch(/pubspec\.yaml/);
  });

  it('rejects a pubspec.yaml without a name', async () => {
    const v = await provider('version: 1.0.0\n').validateFlutterPackage(url);
    expect(v.isValid).toBe(false);
    expect(v.error).toMatch(/missing the required 'name'/);
  });

  it('accepts a real Flutter package and reports its own name', async () => {
    const v = await provider(
      'name: sc_public_miniapp\nversion: 1.0.0\ndependencies:\n  flutter:\n    sdk: flutter\n',
    ).validateFlutterPackage(url);
    expect(v).toMatchObject({
      isValid: true,
      isFlutterPackage: true,
      packageName: 'sc_public_miniapp',
      version: '1.0.0',
    });
  });

  it('does not call a pure Dart package a Flutter package', async () => {
    const v = await provider(
      'name: pure_dart\nversion: 0.1.0\n',
    ).validateFlutterPackage(url);
    expect(v).toMatchObject({ isValid: true, isFlutterPackage: false });
  });
});
