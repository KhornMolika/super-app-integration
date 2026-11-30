import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { forMiniApp, matchesChange, resolveSocketOrigin } from '../realtime-match';

describe('resolveSocketOrigin', () => {
  it('drops the /api path so Socket.IO does not read it as a namespace', () => {
    assert.equal(
      resolveSocketOrigin('https://app.fintechcenterfsa.com/api', {
        protocol: 'https:',
        hostname: 'app.fintechcenterfsa.com',
      }),
      'https://app.fintechcenterfsa.com',
    );
  });

  it('uses the configured origin locally and :3000 on a LAN address', () => {
    assert.equal(
      resolveSocketOrigin('http://localhost:3000', { protocol: 'http:', hostname: 'localhost' }),
      'http://localhost:3000',
    );
    assert.equal(
      resolveSocketOrigin('http://localhost:3000', { protocol: 'http:', hostname: '192.168.1.20' }),
      'http://192.168.1.20:3000',
    );
    assert.equal(resolveSocketOrigin(undefined), 'http://localhost:3000');
    assert.equal(resolveSocketOrigin('not a url'), 'http://localhost:3000');
  });
});

describe('matching live changes', () => {
  it('matches by topic list', () => {
    assert.equal(matchesChange(['user', 'role'], { topic: 'role', op: 'update' }), true);
    assert.equal(matchesChange(['user'], { topic: 'miniapp', op: 'update' }), false);
    assert.equal(matchesChange(['user'], null as any), false);
  });

  it('matches one mini app by id, on its own topics only', () => {
    const mine = forMiniApp(['app-1', undefined]);
    assert.equal(mine({ topic: 'build', op: 'insert', miniAppId: 'app-1' }), true);
    assert.equal(mine({ topic: 'build', op: 'insert', miniAppId: 'app-2' }), false);
    assert.equal(mine({ topic: 'user', op: 'update', miniAppId: 'app-1' }), false);
    assert.equal(mine({ topic: 'miniapp', op: 'update' }), false);
    const versions = forMiniApp(['app-1'], ['version']);
    assert.equal(versions({ topic: 'scan', op: 'insert', miniAppId: 'app-1' }), false);
    assert.equal(versions({ topic: 'version', op: 'insert', miniAppId: 'app-1' }), true);
  });
});
