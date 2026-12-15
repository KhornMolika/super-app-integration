import {
  buildExclusionReason,
  buildStagesFor,
  parseBuildType,
} from './build-inclusion';

const app = (lifecycleStatus: string, extra: Record<string, string> = {}) => ({
  lifecycleStatus,
  ...extra,
});

describe('Super App build inclusion', () => {
  describe('test build (debug)', () => {
    it.each([
      ['a live app', app('ACTIVE')],
      [
        'a live app whose rescan failed (suspend it to take it out)',
        app('ACTIVE', { validationStatus: 'FAILED' }),
      ],
      ['an app under test', app('TESTING')],
      ['an app ready to publish', app('READY_TO_PUBLISH')],
      [
        'the app whose test build is running',
        app('BUILDING', { buildStatus: 'BUILDING' }),
      ],
      ['a queued test build', app('BUILDING', { buildStatus: 'QUEUED' })],
      [
        'a compiled app approved for testing while its build runs',
        app('PENDING_REVIEW', { buildStatus: 'BUILDING' }),
      ],
      [
        'a compiled app approved for testing while its build is queued',
        app('PENDING_REVIEW', { buildStatus: 'QUEUED' }),
      ],
    ])('includes %s', (_label, candidate) => {
      expect(buildExclusionReason(candidate, 'debug')).toBeNull();
    });

    it.each([
      [
        'an app whose test build failed',
        app('BUILDING', { buildStatus: 'FAILED' }),
        /test build failed/,
      ],
      [
        'a building app whose build never started',
        app('BUILDING'),
        /has not been started/,
      ],
      [
        'a legacy BUILD_FAILED app',
        app('BUILD_FAILED'),
        /not part of a test build/,
      ],
      [
        'an app under test whose scan failed',
        app('TESTING', { validationStatus: 'FAILED' }),
        /scan failed/,
      ],
      ['a draft', app('DRAFT'), /not part/],
      ['an app pending review without a build running', app('PENDING_REVIEW'), /not part/],
      [
        'an app pending review whose test build failed',
        app('PENDING_REVIEW', { buildStatus: 'FAILED' }),
        /not part/,
      ],
      ['an app with changes requested', app('CHANGES_REQUESTED'), /not part/],
      ['an archived app', app('ARCHIVED'), /not part/],
    ])('leaves out %s', (_label, candidate, reason) => {
      expect(buildExclusionReason(candidate, 'debug')).toMatch(reason);
    });
  });

  describe('release build', () => {
    it('bundles live apps only', () => {
      expect(buildStagesFor('release')).toEqual(['ACTIVE']);
      expect(buildExclusionReason(app('ACTIVE'), 'release')).toBeNull();
    });

    it.each(['TESTING', 'TEST_PASSED', 'APPROVED', 'PENDING_REVIEW'])(
      'never ships a %s app to production',
      (stage) => {
        expect(
          buildExclusionReason(
            app(stage, { buildStatus: 'BUILDING' }),
            'release',
          ),
        ).toMatch(/not part of a release build/);
      },
    );
  });

  it('defaults to the test build when Jenkins sends no type (superset, nothing goes missing)', () => {
    expect(parseBuildType(undefined)).toBe('debug');
    expect(parseBuildType('')).toBe('debug');
    expect(parseBuildType('RELEASE')).toBe('release');
    expect(parseBuildType('debug')).toBe('debug');
    expect(parseBuildType('anything')).toBe('debug');
  });
});
