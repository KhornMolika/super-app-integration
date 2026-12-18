import {
  phoneBuildOf,
  phoneSees,
  appStatusOf,
  availabilityOf,
  isInProgressStage,
  lifecycleOf,
  revisionRowOf,
  servingRowOf,
  stageOfLifecycle,
} from './app-status';

describe('one status per question (Phase 6)', () => {
  it('app status from the old pair', () => {
    expect(appStatusOf('ARCHIVED', 'SUSPENDED')).toBe('ARCHIVED');
    expect(appStatusOf('ACTIVE', 'SUSPENDED')).toBe('SUSPENDED');
    expect(appStatusOf('TESTING', 'SUSPENDED')).toBe('SUSPENDED');
    expect(appStatusOf('ACTIVE', 'PRODUCTION')).toBe('LIVE');
    // Older rows activated as APPROVED + PRODUCTION (rollback) are live
    expect(appStatusOf('APPROVED', 'PRODUCTION')).toBe('LIVE');
    // availability TESTING is every new app's default: not a signal
    expect(appStatusOf('IN_REVIEW', 'TESTING')).toBe('DRAFT');
    expect(appStatusOf(undefined, undefined)).toBe('DRAFT');
  });

  it('version stage from an old lifecycle value; building is the build run', () => {
    expect(stageOfLifecycle('SUBMITTED')).toBe('PENDING_REVIEW');
    expect(stageOfLifecycle('IN_REVIEW')).toBe('PENDING_REVIEW');
    expect(stageOfLifecycle('REJECTED')).toBe('CHANGES_REQUESTED');
    expect(stageOfLifecycle('APPROVED_FOR_TESTING')).toBe('TESTING');
    expect(stageOfLifecycle('BUILDING')).toBe('TESTING');
    expect(stageOfLifecycle('BUILD_FAILED')).toBe('TESTING');
    expect(stageOfLifecycle('BUILDING_STAGE_2')).toBe('READY_TO_PUBLISH');
    expect(stageOfLifecycle('TEST_PASSED')).toBe('READY_TO_PUBLISH');
    expect(stageOfLifecycle('ACTIVE')).toBe('ACTIVE');
    expect(stageOfLifecycle('SUSPENDED')).toBeNull();
    expect(stageOfLifecycle('ARCHIVED')).toBeNull();
  });

  it('the old lifecycle back from status, stage and the latest build', () => {
    expect(lifecycleOf({ appStatus: 'LIVE' })).toBe('ACTIVE');
    expect(lifecycleOf({ appStatus: 'ARCHIVED', stage: 'DRAFT' })).toBe('ARCHIVED');
    // A suspended live app keeps showing ACTIVE; a suspended test app its stage
    expect(lifecycleOf({ appStatus: 'SUSPENDED', everLive: true })).toBe('ACTIVE');
    expect(lifecycleOf({ appStatus: 'SUSPENDED', stage: 'TESTING' })).toBe('TESTING');
    expect(lifecycleOf({ appStatus: 'DRAFT', stage: 'PENDING_REVIEW' })).toBe('PENDING_REVIEW');
    expect(lifecycleOf({ appStatus: 'DRAFT', stage: 'TESTING', buildStatus: 'BUILDING' })).toBe('BUILDING');
    expect(lifecycleOf({ appStatus: 'DRAFT', stage: 'TESTING', buildStatus: 'FAILED' })).toBe('BUILD_FAILED');
    expect(lifecycleOf({ appStatus: 'DRAFT', stage: 'TESTING', buildStatus: 'COMPLETED' })).toBe('TESTING');
    expect(lifecycleOf({ appStatus: 'DRAFT', stage: 'ACTIVE' })).toBe('ACTIVE');
    expect(isInProgressStage('ACTIVE')).toBe(false);
    expect(lifecycleOf({ appStatus: 'DRAFT' })).toBe('DRAFT');
  });

  it('round trip: every canonical working stage of an unreleased app comes back', () => {
    for (const l of ['DRAFT', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'TESTING', 'READY_TO_PUBLISH']) {
      expect(lifecycleOf({ appStatus: appStatusOf(l, 'TESTING'), stage: stageOfLifecycle(l) })).toBe(l);
    }
  });

  it('availability back from the app status', () => {
    expect(availabilityOf('LIVE')).toBe('PRODUCTION');
    expect(availabilityOf('SUSPENDED')).toBe('SUSPENDED');
    expect(availabilityOf('ARCHIVED')).toBe('SUSPENDED');
    expect(availabilityOf('DRAFT')).toBe('TESTING');
  });

  it('the row being worked on and the row served', () => {
    const rows = [{ status: 'PENDING_REVIEW' }, { status: 'ACTIVE' }, { status: 'PREVIOUS' }];
    expect(revisionRowOf(rows)?.status).toBe('PENDING_REVIEW');
    expect(servingRowOf(rows)?.status).toBe('ACTIVE');
    expect(servingRowOf([{ status: 'READY_TO_PUBLISH' }])?.status).toBe('READY_TO_PUBLISH');
    expect(revisionRowOf([{ status: 'ACTIVE' }, { status: 'DEPRECATED' }])).toBeUndefined();
  });

  it('writing the old pair on an app sets mini_apps.status', () => {
    const { MiniApp } = require('../entities/miniapp.entity');
    const app = Object.assign(new MiniApp(), { lifecycleStatus: 'ACTIVE', availabilityStatus: 'SUSPENDED' });
    expect(app.appStatus).toBe('SUSPENDED');
    // Nothing written: left alone
    const partial = Object.assign(new MiniApp(), { appStatus: 'LIVE' });
    expect(partial.appStatus).toBe('LIVE');
  });

  it('which apps each phone build sees', () => {
    expect(phoneBuildOf('debug')).toBe('debug');
    expect(phoneBuildOf(['Test'])).toBe('debug');
    expect(phoneBuildOf('release')).toBe('release');
    // No header (an older build): the official rule
    expect(phoneBuildOf(undefined)).toBe('release');
    expect(phoneSees('LIVE', null, 'release')).toBe(true);
    expect(phoneSees('DRAFT', 'TESTING', 'release')).toBe(false);
    expect(phoneSees('DRAFT', 'TESTING', 'debug')).toBe(true);
    expect(phoneSees('DRAFT', 'READY_TO_PUBLISH', 'debug')).toBe(true);
    expect(phoneSees('DRAFT', 'PENDING_REVIEW', 'debug')).toBe(false);
    expect(phoneSees('SUSPENDED', 'TESTING', 'debug')).toBe(false);
    expect(phoneSees('LIVE', 'PENDING_REVIEW', 'debug')).toBe(true);
  });
});
