import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getNotificationTarget } from '../notification-target.helper';

const item = (over: Record<string, any>) => ({
  id: 'notification-1',
  title: 'Notification',
  message: 'Message',
  isRead: false,
  createdAt: '2026-12-18T00:00:00.000Z',
  ...over,
});

describe('notification-target.helper', () => {
  it('routes store publish notifications to the store releases page', () => {
    const target = getNotificationTarget(
      item({
        type: 'STORE_PUBLISH_SUCCEEDED',
        title: 'SuperApp Store Publish Succeeded',
        metadata: { releaseVersion: 'v2.0.0', platform: 'IOS' },
      }) as any,
    );

    assert.equal(target.href, '/releases');
    assert.equal(target.isFallback, undefined);
  });

  it('routes platform build alerts to internal builds even when metadata names a primary app', () => {
    for (const type of ['TEST_BUILD_READY', 'BUILD_STARTED', 'BUILD_FAILED']) {
      const target = getNotificationTarget(
        item({
          type,
          title: 'SuperApp Test Build Ready',
          metadata: {
            miniAppId: 'app-1',
            appName: 'Primary App',
            miniAppSet: 'test',
          },
        }) as any,
      );

      assert.equal(target.href, '/releases/internal-builds');
    }
  });

  it('keeps MiniApp workflow BUILD_PASSED notifications on the MiniApp page', () => {
    const target = getNotificationTarget(
      item({
        type: 'BUILD_PASSED',
        title: 'Staged Revision Ready for Testing',
        miniAppId: 'app-1',
      }) as any,
    );

    assert.equal(target.href, '/miniapps/app-1');
  });

  it('routes capability proposals by proposal id before the MiniApp fallback', () => {
    const target = getNotificationTarget(
      item({
        type: 'PROPOSAL_CREATED',
        title: 'New capability request',
        miniAppId: 'app-1',
        metadata: {
          miniAppId: 'app-1',
          proposalId: 'proposal-1',
          capabilityKey: 'camera',
        },
      }) as any,
    );

    assert.equal(target.href, '/capabilities/requests/proposal-1');
  });

  it('routes proposal decisions to the proposal request page', () => {
    const target = getNotificationTarget(
      item({
        type: 'PROPOSAL_APPROVED',
        title: 'Capability Proposal APPROVED',
        metadata: { proposalId: 'proposal-1' },
      }) as any,
    );

    assert.equal(target.href, '/capabilities/requests/proposal-1');
  });

  it('keeps legacy owner proposal notifications with only a MiniApp id on the MiniApp page', () => {
    const target = getNotificationTarget(
      item({
        type: 'PROPOSAL_CREATED',
        title: 'New Capability Proposed',
        miniAppId: 'app-1',
      }) as any,
    );

    assert.equal(target.href, '/miniapps/app-1');
  });

  it('routes explicit non-MiniApp entity notifications', () => {
    assert.equal(
      getNotificationTarget(
        item({ entityType: 'USER', entityId: 'user-1' }) as any,
      ).href,
      '/users/user-1',
    );
    assert.equal(
      getNotificationTarget(
        item({ entityType: 'ORGANIZATION', entityId: 'org-1' }) as any,
      ).href,
      '/organizations/org-1',
    );
    assert.equal(
      getNotificationTarget(
        item({
          entityType: 'ISSUE',
          entityId: 'issue-1',
          miniAppId: 'app-1',
        }) as any,
      ).href,
      '/miniapps/app-1/security',
    );
    assert.equal(
      getNotificationTarget(
        item({ entityType: 'ISSUE', entityId: 'issue-1' }) as any,
      ).href,
      '/issues',
    );
    assert.equal(
      getNotificationTarget(
        item({ entityType: 'CAPABILITY_PROPOSAL', entityId: 'proposal-1' }) as any,
      ).href,
      '/capabilities/requests/proposal-1',
    );
    const news = getNotificationTarget(
      item({
        entityType: 'PLATFORM_NEWS',
        entityId: 'announcement-1',
        type: 'PLATFORM_ANNOUNCEMENT',
      }) as any,
    );
    assert.equal(news.href, '/notifications');
    assert.equal(news.isFallback, true);
  });
});
