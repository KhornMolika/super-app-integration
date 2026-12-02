import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'support/fake_adapter.dart';

void main() {
  final t0 = DateTime(2026, 10, 2, 9, 41);

  test('write/read round-trips with savedAt; users are isolated', () async {
    final kv = InMemoryKeyValueStore();
    final c = CacheStore(kv, clock: () => t0);
    await c.write('u1', 'catalog', {'items': [1, 2]});
    await c.write('u2', 'catalog', {'items': [3]});
    final v = c.read('u1', 'catalog')!;
    expect(v.data, {'items': [1, 2]});
    expect(v.savedAt, t0);
    expect((c.read('u2', 'catalog')!.data as Map)['items'], [3]);
    expect(c.read('u1', 'profile'), isNull);
  });

  test('clearUser removes only that user; corrupt entries read as null', () async {
    final kv = InMemoryKeyValueStore({'cache:u1:bad': 'not json', 'pref.locale': 'en'});
    final c = CacheStore(kv, clock: () => t0);
    await c.write('u1', 'catalog', 1);
    await c.write('u2', 'catalog', 2);
    expect(c.read('u1', 'bad'), isNull);
    await c.clearUser('u1');
    expect(c.read('u1', 'catalog'), isNull);
    expect(c.read('u2', 'catalog')!.data, 2);
    expect(kv.getString('pref.locale'), 'en');
  });

  test('signing out clears that user\'s cache', () async {
    final kv = InMemoryKeyValueStore();
    final c = ProviderContainer(overrides: [
      keyValueStoreProvider.overrideWithValue(kv),
      tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
      httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
    ]);
    addTearDown(c.dispose);
    final session = c.read(sessionManagerProvider);
    await session.signIn(AuthSession.fromJson(sessionJson()));
    await c.read(cacheStoreProvider).write('user-1', 'catalog', 1);
    await session.signOut();
    await Future<void>.delayed(Duration.zero);
    expect(c.read(cacheStoreProvider).read('user-1', 'catalog'), isNull);
  });
}
