import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { configSaveLabel, editPolicy, infoSaveLabel } from '../miniapp-edit-policy';

describe('miniapp edit policy', () => {
  it('draft: info saved directly; configuration saved as draft or submitted', () => {
    const p = editPolicy({ status: 'DRAFT', integrationMethod: 'WEBVIEW' });
    assert.equal(p.info, 'direct');
    assert.equal(p.config, 'draft');
    assert.equal(configSaveLabel(p), 'Save & submit for scan');
    assert.equal(editPolicy({ status: 'CHANGES_REQUESTED' }).config, 'draft');
  });

  it('in review: info direct, configuration runs the scan again', () => {
    const p = editPolicy({ status: 'IN_REVIEW' });
    assert.equal(p.info, 'direct');
    assert.equal(p.config, 'rescan');
    assert.equal(configSaveLabel(p), 'Save & scan again');
  });

  it('testing: configuration goes back to scan and review; waits for a running build', () => {
    assert.equal(editPolicy({ status: 'TESTING' }).config, 'back-to-review');
    const building = editPolicy({ status: 'APPROVED', buildStatus: 'BUILDING' });
    assert.equal(building.config, 'wait');
    assert.equal(building.info, 'direct');
    assert.match(building.configBlockedReason || '', /test build is running/);
  });

  it('live and suspended: both pages create a new version', () => {
    const live = editPolicy({ status: 'ACTIVE', integrationMethod: 'FLUTTER_PACKAGE', currentReleaseVersion: '1.2.0' });
    assert.equal(live.info, 'new-version');
    assert.equal(live.config, 'new-version');
    assert.deepEqual(live.infoSteps, ['Your changes', 'Super Admin review', 'Publish']);
    assert.ok(live.configSteps.includes('Test build on devices'));
    assert.equal(infoSaveLabel(live), 'Submit new version');
    const suspended = editPolicy({ status: 'ACTIVE', availabilityStatus: 'SUSPENDED' });
    assert.equal(suspended.info, 'new-version');
    assert.match(suspended.infoNote, /hidden until it is resumed/);
    const withVersion = editPolicy({ status: 'ACTIVE', pendingRevision: { version: '1.3.0' } });
    assert.equal(infoSaveLabel(withVersion), 'Update version in review');
  });

  it('archived: read only', () => {
    const p = editPolicy({ status: 'ARCHIVED' });
    assert.equal(p.info, 'blocked');
    assert.equal(p.config, 'blocked');
  });
});
