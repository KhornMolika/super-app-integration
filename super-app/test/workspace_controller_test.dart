import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_controller.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout_store.dart';

import 'support/fake_adapter.dart';

const _available = ['a', 'b', 'c', 'd'];

/// Records writes; can be told to fail them, or to fail reads.
class _FakeStore implements WorkspaceLayoutStore {
  _FakeStore({this.saved, this.failWrites = false, this.failReads = false});

  WorkspaceLayout? saved;
  final bool failWrites;
  final bool failReads;
  final writes = <(String, WorkspaceLayout)>[];

  @override
  WorkspaceLayout? read(String userId) {
    if (failReads) throw StateError('unreadable');
    return saved;
  }

  @override
  Future<void> write(String userId, WorkspaceLayout layout) async {
    if (failWrites) throw StateError('disk full');
    writes.add((userId, layout));
  }
}

ProviderContainer _container(InMemoryKeyValueStore kv, {WorkspaceLayoutStore? store}) {
  final c = ProviderContainer(overrides: [
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
    keyValueStoreProvider.overrideWithValue(kv),
    if (store != null) workspaceLayoutStoreProvider.overrideWithValue(store),
  ]);
  addTearDown(c.dispose);
  return c;
}

Future<void> _signIn(ProviderContainer c, {String id = 'user-1'}) =>
    c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson(id: id)));

void main() {
  test('signed out: the initial layout, and changes stay in memory', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    expect(c.read(workspaceControllerProvider), const WorkspaceLayout.initial());
    await c.read(workspaceControllerProvider.notifier).placeInWidgetSlot('b', available: _available);
    expect(c.read(workspaceControllerProvider).widgetAppId, 'b');
    expect(kv.keys, isEmpty);
  });

  test('saves per user and reads it back after a restart', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await _signIn(c);
    final workspace = c.read(workspaceControllerProvider.notifier);
    await workspace.placeInWidgetSlot('b', available: _available);
    await workspace.moveApp('d', onto: 'a', available: _available);
    const expected = WorkspaceLayout(order: ['d', 'a', 'c'], widgetAppId: 'b');
    expect(c.read(workspaceControllerProvider), expected);

    final restarted = _container(kv);
    await _signIn(restarted);
    expect(restarted.read(workspaceControllerProvider), expected);

    final otherUser = _container(kv);
    await _signIn(otherUser, id: 'user-2');
    expect(otherUser.read(workspaceControllerProvider), const WorkspaceLayout.initial());
  });

  test('a malformed cache entry reads as the initial layout', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await c.read(cacheStoreProvider).write('user-1', CacheWorkspaceLayoutStore.cacheKey, 'oops');
    await _signIn(c);
    expect(c.read(workspaceControllerProvider), const WorkspaceLayout.initial());
  });

  test('signing out clears the saved layout', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await _signIn(c);
    await c.read(workspaceControllerProvider.notifier).placeInWidgetSlot('a', available: _available);
    await c.read(sessionManagerProvider).signOut();
    await pumpEventQueue();
    expect(c.read(workspaceControllerProvider), const WorkspaceLayout.initial());
    expect(c.read(cacheStoreProvider).read('user-1', CacheWorkspaceLayoutStore.cacheKey), isNull);
  });

  test('the storage is swappable: an overriding store is read and written', () async {
    final store = _FakeStore(saved: const WorkspaceLayout(order: ['c', 'b', 'a', 'd']));
    final c = _container(InMemoryKeyValueStore(), store: store);
    await _signIn(c);
    expect(c.read(workspaceControllerProvider).order, ['c', 'b', 'a', 'd']);
    await c.read(workspaceControllerProvider.notifier).moveApp('a', onto: 'c', available: _available);
    expect(store.writes, [('user-1', const WorkspaceLayout(order: ['a', 'c', 'b', 'd']))]);
  });

  test('a change that changes nothing is not written', () async {
    final store = _FakeStore();
    final c = _container(InMemoryKeyValueStore(), store: store);
    await _signIn(c);
    await c.read(workspaceControllerProvider.notifier).moveApp('a', onto: 'a', available: _available);
    expect(store.writes, isEmpty);
  });

  test('a failed write keeps the new layout on screen', () async {
    final c = _container(InMemoryKeyValueStore(), store: _FakeStore(failWrites: true));
    await _signIn(c);
    await c.read(workspaceControllerProvider.notifier).placeInWidgetSlot('c', available: _available);
    expect(c.read(workspaceControllerProvider).widgetAppId, 'c');
  });

  test('a failed read falls back to the initial layout', () async {
    final c = _container(InMemoryKeyValueStore(), store: _FakeStore(failReads: true));
    await _signIn(c);
    expect(c.read(workspaceControllerProvider), const WorkspaceLayout.initial());
  });
}
