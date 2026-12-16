import {
  sandboxBuildCommand,
  sandboxScriptName,
  SandboxBuildManagerService,
} from './sandbox-build-manager.service';

describe('sandbox build fallback command', () => {
  it.each(['darwin', 'linux'] as const)('uses the bash script on %s', (platform) => {
    expect(sandboxScriptName(platform)).toBe('build-sandbox.sh');
    expect(sandboxBuildCommand(platform, '/repo/scripts/build-sandbox.sh')).toEqual({
      command: 'bash',
      args: ['/repo/scripts/build-sandbox.sh'],
    });
  });

  it('uses the PowerShell script on Windows', () => {
    expect(sandboxScriptName('win32')).toBe('build-sandbox.ps1');
    expect(sandboxBuildCommand('win32', 'C:\\repo\\scripts\\build-sandbox.ps1')).toEqual({
      command: 'powershell.exe',
      args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'C:\\repo\\scripts\\build-sandbox.ps1'],
    });
  });
});

describe('SandboxBuildManagerService Jenkins-only flow', () => {
  const makeService = (jenkins: Record<string, jest.Mock>) =>
    new SandboxBuildManagerService(
      jenkins as any,
      { find: jest.fn() } as any,
    );

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('does not start the local fallback when Jenkins accepts the build', async () => {
    const previous = process.env.LOCAL_BUILDS_ENABLED;
    process.env.LOCAL_BUILDS_ENABLED = 'true';
    try {
      const jenkins = {
        triggerSuperAppSandboxBuild: jest
          .fn()
          .mockResolvedValue({ success: true, message: 'triggered' }),
        getSandboxBuildStatusFromJenkins: jest.fn(),
      };
      const svc = makeService(jenkins);
      const monitor = jest
        .spyOn(svc as any, 'monitorJenkinsBuild')
        .mockImplementation(() => {});

      const result = await svc.triggerBuild('tester');

      expect(result).toEqual({
        success: true,
        message: 'Jenkins sandbox pipeline triggered.',
      });
      expect(monitor).toHaveBeenCalledTimes(1);
      expect((svc as any).miniappRepository.find).not.toHaveBeenCalled();
      expect((svc as any).currentProcess).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.LOCAL_BUILDS_ENABLED;
      else process.env.LOCAL_BUILDS_ENABLED = previous;
    }
  });

  it('marks the sandbox build failed when Jenkins finishes unsuccessfully', async () => {
    jest.useFakeTimers();
    const jenkins = {
      triggerSuperAppSandboxBuild: jest.fn(),
      getSandboxBuildStatusFromJenkins: jest.fn().mockResolvedValue({
        available: true,
        building: false,
        result: 'FAILURE',
        consoleText: '',
      }),
    };
    const svc = makeService(jenkins);
    (svc as any).state = 'BUILDING';

    void (svc as any).monitorJenkinsBuild(Date.now());
    await jest.advanceTimersByTimeAsync(3000);

    const status = svc.getStatus();
    expect(status.state).toBe('FAILED');
    expect(status.message).toContain('FAILURE');
  });
});
