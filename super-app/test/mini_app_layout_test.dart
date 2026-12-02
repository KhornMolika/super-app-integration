import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_layout.dart';

import 'support/fake_adapter.dart';

ProviderContainer _container(InMemoryKeyValueStore kv) {
  final c = ProviderContainer(overrides: [
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
    keyValueStoreProvider.overrideWithValue(kv),
  ]);
  addTearDown(c.dispose);
  return c;
}

Future<void> _signIn(ProviderContainer c, {String id = 'user-1'}) =>
    c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson(id: id)));

void main() {
  test('signed out: nothing is hidden and a save stays in memory', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    expect(c.read(miniAppLayoutProvider), isEmpty);
    await c.read(miniAppLayoutProvider.notifier).save({'mock.complaints'});
    expect(c.read(miniAppLayoutProvider), {'mock.complaints'});
    expect(kv.keys, isEmpty);
  });

  test('saves per user and reads it back after a restart', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await _signIn(c);
    await c.read(miniAppLayoutProvider.notifier).save({'mock.complaints', 'mock.appointments'});

    final restarted = _container(kv);
    await _signIn(restarted);
    expect(restarted.read(miniAppLayoutProvider), {'mock.complaints', 'mock.appointments'});

    final otherUser = _container(kv);
    await _signIn(otherUser, id: 'user-2');
    expect(otherUser.read(miniAppLayoutProvider), isEmpty);
  });

  test('a malformed cache entry reads as nothing hidden', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await c.read(cacheStoreProvider).write('user-1', MiniAppLayoutController.cacheKey, 'oops');
    await _signIn(c);
    expect(c.read(miniAppLayoutProvider), isEmpty);
  });

  test('signing out clears the saved layout', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await _signIn(c);
    await c.read(miniAppLayoutProvider.notifier).save({'mock.complaints'});
    await c.read(sessionManagerProvider).signOut();
    await pumpEventQueue();
    expect(c.read(miniAppLayoutProvider), isEmpty);
    expect(c.read(cacheStoreProvider).read('user-1', MiniAppLayoutController.cacheKey), isNull);
  });

  group('app order', () {
    const ids = ['a', 'b', 'c', 'd'];

    test('a move shifts the apps in between and is saved per user', () async {
      final kv = InMemoryKeyValueStore();
      final c = _container(kv);
      await _signIn(c);
      await c.read(miniAppOrderProvider.notifier).move('d', onto: 'b', available: ids);
      expect(c.read(miniAppOrderProvider), ['a', 'd', 'b', 'c']);

      final restarted = _container(kv);
      await _signIn(restarted);
      expect(restarted.read(miniAppOrderProvider), ['a', 'd', 'b', 'c']);

      final otherUser = _container(kv);
      await _signIn(otherUser, id: 'user-2');
      expect(otherUser.read(miniAppOrderProvider), isEmpty);
    });

    test('signed out: a move stays in memory', () async {
      final kv = InMemoryKeyValueStore();
      final c = _container(kv);
      await c.read(miniAppOrderProvider.notifier).move('a', onto: 'c', available: ids);
      expect(c.read(miniAppOrderProvider), ['b', 'c', 'a', 'd']);
      expect(kv.keys, isEmpty);
    });

    test('a malformed cache entry reads as the catalog order', () async {
      final kv = InMemoryKeyValueStore();
      final c = _container(kv);
      await c.read(cacheStoreProvider).write('user-1', MiniAppOrderController.cacheKey, 'oops');
      await _signIn(c);
      expect(c.read(miniAppOrderProvider), isEmpty);
    });

    test('inUserOrder skips unknown ids and keeps new apps in their catalog place', () {
      MiniAppSummary app(String id) => MiniAppSummary(id: id, appId: id, name: id, integrationMethod: 'MOCK');
      final apps = [app('a'), app('b'), app('c'), app('new')];
      expect(inUserOrder(apps, const ['c', 'gone', 'a', 'b']).map((a) => a.appId), ['c', 'a', 'b', 'new']);
      expect(inUserOrder(apps, const []).map((a) => a.appId), ['a', 'b', 'c', 'new']);
    });
  });
}
