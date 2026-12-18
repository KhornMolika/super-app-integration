import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as child_process from 'child_process';
import AdmZip from 'adm-zip';
import {
  PubspecPrecheckService,
  parsePubGetIncompatibility,
} from './pubspec-precheck.service';

jest.mock('child_process', () => ({
  execFile: jest.fn(),
}));

describe('PubspecPrecheckService.runHostDryRunForArchive', () => {
  const execFileMock = child_process.execFile as unknown as jest.Mock;

  function makeArchive(pubspecYaml: string, folder = ''): Buffer {
    const zip = new AdmZip();
    zip.addFile(`${folder}pubspec.yaml`, Buffer.from(pubspecYaml));
    zip.addFile(`${folder}lib/main.dart`, Buffer.from('void main() {}'));
    return zip.toBuffer();
  }

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('skips gracefully when host pubspec.yaml does not exist', async () => {
    const pubspecService = {
      getPubspecPath: jest.fn().mockReturnValue('/nonexistent/super-app/pubspec.yaml'),
    };
    const svc = new PubspecPrecheckService({ get: jest.fn() } as any, pubspecService as any);

    const res = await svc.runHostDryRunForArchive(
      makeArchive('name: demo_app\nversion: 1.0.0\n'),
      'demo_app',
    );

    expect(res.executed).toBe(false);
    expect(res.compatible).toBe(true);
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('skips gracefully when flutter CLI is unavailable', async () => {
    const tmpHost = fs.mkdtempSync(path.join(os.tmpdir(), 'host-pubspec-test-'));
    const hostPubspec = path.join(tmpHost, 'pubspec.yaml');
    fs.writeFileSync(hostPubspec, 'name: mobile_super_app\ndependencies:\n  flutter:\n    sdk: flutter\n');

    execFileMock.mockImplementation((_cmd: string, _args: string[], _opts: any, cb?: any) => {
      const callback = typeof _opts === 'function' ? _opts : cb;
      callback(new Error('flutter not found'), '', 'not found');
    });

    try {
      const pubspecService = { getPubspecPath: jest.fn().mockReturnValue(hostPubspec) };
      const svc = new PubspecPrecheckService({ get: jest.fn() } as any, pubspecService as any);

      const res = await svc.runHostDryRunForArchive(
        makeArchive('name: demo_app\nversion: 1.0.0\n'),
        'demo_app',
      );

      expect(res.executed).toBe(false);
      expect(res.compatible).toBe(true);
    } finally {
      fs.rmSync(tmpHost, { recursive: true, force: true });
    }
  });

  it('fails with analyze stage error when dart analyze reports an error', async () => {
    const tmpHost = fs.mkdtempSync(path.join(os.tmpdir(), 'host-pubspec-test-'));
    const hostPubspec = path.join(tmpHost, 'pubspec.yaml');
    const originalHostContent =
      'name: mobile_super_app\ndependencies:\n  flutter:\n    sdk: flutter\n';
    fs.writeFileSync(hostPubspec, originalHostContent);

    execFileMock.mockImplementation((cmd: string, args: string[], opts: any, cb?: any) => {
      const callback = typeof opts === 'function' ? opts : cb;
      if (args[0] === '--version') {
        callback(null, 'Flutter 3.44.9', '');
        return;
      }
      if (args[0] === 'pub' && args[1] === 'get') {
        callback(null, 'Got dependencies!', '');
        return;
      }
      if (args[0] === 'build' && args[1] === 'bundle') {
        const err: any = new Error('Process exited with 1');
        err.stdout =
          "error - styled_element.dart:31:17: Error: Method not found: 'matches'.";
        err.stderr = '';
        callback(err, err.stdout, '');
        return;
      }
      callback(null, '', '');
    });

    try {
      const pubspecService = { getPubspecPath: jest.fn().mockReturnValue(hostPubspec) };
      const svc = new PubspecPrecheckService({ get: jest.fn() } as any, pubspecService as any);

      const res = await svc.runHostDryRunForArchive(
        makeArchive('name: public_service\nversion: 1.6.3\n', 'public_service/'),
        'public_service',
      );

      expect(res.executed).toBe(true);
      expect(res.compatible).toBe(false);
      expect(res.stage).toBe('analyze');
      expect(res.conflicts?.join(' ')).toContain("Method not found: 'matches'");
      expect(res.message).toContain("Method not found: 'matches'");
      expect(fs.readFileSync(hostPubspec, 'utf-8')).toBe(originalHostContent);
    } finally {
      fs.rmSync(tmpHost, { recursive: true, force: true });
    }
  });

  it('explains why and which dependencies conflict when host pub get fails', async () => {
    const tmpHost = fs.mkdtempSync(path.join(os.tmpdir(), 'host-pubspec-test-'));
    const hostPubspec = path.join(tmpHost, 'pubspec.yaml');
    fs.writeFileSync(
      hostPubspec,
      'name: mobile_super_app\ndependencies:\n  flutter:\n    sdk: flutter\n',
    );

    execFileMock.mockImplementation((cmd: string, args: string[], opts: any, cb?: any) => {
      const callback = typeof opts === 'function' ? opts : cb;
      if (args[0] === '--version') {
        callback(null, 'Flutter 3.44.9', '');
        return;
      }
      if (args[0] === 'pub' && args[1] === 'get') {
        const err: any = new Error('Process exited with 65');
        err.stdout =
          'Because fsa_hr_miniapp depends on flutter_html ^3.0.0 which depends on csslib ^1.0.0, csslib ^1.0.0 is required.\n' +
          'So, because fsa_hr_miniapp depends on both csslib ^1.0.0 and csslib ^0.14.0, version solving failed.\n';
        callback(err, err.stdout, '');
        return;
      }
      callback(null, '', '');
    });

    try {
      const pubspecService = { getPubspecPath: jest.fn().mockReturnValue(hostPubspec) };
      const svc = new PubspecPrecheckService({ get: jest.fn() } as any, pubspecService as any);

      const res = await svc.runHostDryRunForArchive(
        makeArchive('name: fsa_hr_miniapp\nversion: 2.0.0\ndependencies:\n  flutter_html: ^3.0.0\n'),
        'fsa_hr_miniapp',
      );

      expect(res.executed).toBe(true);
      expect(res.compatible).toBe(false);
      expect(res.stage).toBe('pub_get');
      expect(res.offendingPackages).toEqual(expect.arrayContaining(['flutter_html', 'csslib']));
      expect(res.conflicts?.join(' ')).toContain('version solving failed');
      expect(res.message).toContain('Conflicting packages');
      expect(res.message).toContain('flutter_html');
      expect(res.message).toContain('csslib');
    } finally {
      fs.rmSync(tmpHost, { recursive: true, force: true });
    }
  });

  it('parses pub solver lines and dependency names for diagnostics', () => {
    const parsed = parsePubGetIncompatibility(
      'Because app depends on package_a ^2.0.0 which depends on shared ^3.0.0, shared ^3.0.0 is required.\n' +
        'So, because app depends on both shared ^3.0.0 and shared ^1.0.0, version solving failed.',
      'app',
    );
    expect(parsed.conflicts[0]).toContain('Because app depends on package_a');
    expect(parsed.packages).toEqual(expect.arrayContaining(['package_a', 'shared']));
  });

  it('passes when host-merged flutter pub get and dart analyze succeed', async () => {
    const tmpHost = fs.mkdtempSync(path.join(os.tmpdir(), 'host-pubspec-test-'));
    const hostPubspec = path.join(tmpHost, 'pubspec.yaml');
    fs.writeFileSync(
      hostPubspec,
      'name: mobile_super_app\ndependencies:\n  flutter:\n    sdk: flutter\n',
    );

    execFileMock.mockImplementation((_cmd: string, _args: string[], opts: any, cb?: any) => {
      const callback = typeof opts === 'function' ? opts : cb;
      callback(null, 'OK', '');
    });

    try {
      const pubspecService = { getPubspecPath: jest.fn().mockReturnValue(hostPubspec) };
      const svc = new PubspecPrecheckService({ get: jest.fn() } as any, pubspecService as any);

      const res = await svc.runHostDryRunForArchive(
        makeArchive('name: demo_app\nversion: 1.0.0\n'),
        'demo_app',
      );

      expect(res.executed).toBe(true);
      expect(res.compatible).toBe(true);
    } finally {
      fs.rmSync(tmpHost, { recursive: true, force: true });
    }
  });
});
