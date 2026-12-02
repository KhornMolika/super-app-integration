import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'account_repository_test.dart' show profileBody;
import 'support/fake_adapter.dart';

/// A KeyValueStore whose writes can fail (quota, full disk) or be held open.
class _FlakyStore extends InMemoryKeyValueStore {
  bool failWrites = false;

  /// While set, a write has been applied but its future stays pending.
  Completer<void>? writeGate;

  @override
  Future<void> setString(String key, String value) async {
    if (failWrites) throw StateError('quota exceeded');
    await super.setString(key, value);
    await writeGate?.future;
  }
}

void main() {
  late bool offline;
  late int avatarFetches;

  /// While set, `/mobile/me` (profile) and `/mobile/me/avatar` requests wait on it.
  Completer<void>? profileGate;
  Completer<void>? avatarGate;

  Future<ProviderContainer> build({KeyValueStore? store}) async {
    final c = ProviderContainer(overrides: [
      keyValueStoreProvider.overrideWithValue(store ?? InMemoryKeyValueStore()),
      tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
      httpAdapterProvider.overrideWithValue(FakeAdapter((r) async {
        if (offline) {
          throw DioException.connectionError(requestOptions: RequestOptions(path: r.path), reason: 'x');
        }
        if (r.path == '/mobile/me/avatar') {
          avatarFetches++;
          await avatarGate?.future;
          return FakeReply.bytes(200, [7, 7, 7]);
        }
        if (r.path == '/mobile/me') await profileGate?.future;
        return FakeReply(200, profileBody(avatarVersion: 'v1'));
      })),
    ]);
    addTearDown(c.dispose);
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
    return c;
  }

  setUp(() {
    offline = false;
    avatarFetches = 0;
    profileGate = null;
    avatarGate = null;
  });

  test('online: fresh profile, cached for later', () async {
    final c = await build();
    final snap = await c.read(profileProvider.future);
    expect(snap.fromCache, isFalse);
    expect(snap.profile.position, 'Officer');
    expect(c.read(cacheStoreProvider).read('user-1', ProfileController.cacheKey), isNotNull);
  });

  test('offline: falls back to the cached profile; avatar comes from cache too', () async {
    final c = await build();
    await c.read(profileProvider.future);
    final sub = c.listen(avatarProvider, (_, _) {});
    addTearDown(sub.close);
    expect(await c.read(avatarProvider.future), [7, 7, 7]);
    expect(avatarFetches, 1);

    offline = true;
    c.invalidate(profileProvider);
    final snap = await c.read(profileProvider.future);
    expect(snap.fromCache, isTrue);
    expect(snap.savedAt, isNotNull);
    expect(await c.read(avatarProvider.future), [7, 7, 7]);
    expect(avatarFetches, 1);
  });

  test('apply replaces the state and the cache', () async {
    final c = await build();
    await c.read(profileProvider.future);
    await c.read(profileProvider.notifier).apply(UserProfile.fromJson({...profileBody(), 'name': 'Changed'}));
    expect(c.read(profileProvider).value!.profile.name, 'Changed');
    final cached = c.read(cacheStoreProvider).read('user-1', ProfileController.cacheKey)!;
    expect((cached.data as Map)['name'], 'Changed');
  });

  test('a profile fetch in flight at sign-out does not re-create the signed-out cache', () async {
    final c = await build();
    profileGate = Completer<void>();
    final sub = c.listen(profileProvider, (_, _) {});
    addTearDown(sub.close);
    await pumpEventQueue(); // the fetch is now waiting on the gate

    await c.read(sessionManagerProvider).signOut();
    profileGate!.complete();
    await pumpEventQueue();

    expect(c.read(cacheStoreProvider).read('user-1', ProfileController.cacheKey), isNull);
  });

  test('an avatar fetch in flight at sign-out does not re-create the signed-out cache', () async {
    final c = await build();
    await c.read(profileProvider.future);
    avatarGate = Completer<void>();
    final sub = c.listen(avatarProvider, (_, _) {});
    addTearDown(sub.close);
    await pumpEventQueue(); // the avatar fetch is now waiting on the gate
    expect(avatarFetches, 1);

    await c.read(sessionManagerProvider).signOut();
    avatarGate!.complete();
    await pumpEventQueue();

    expect(c.read(cacheStoreProvider).read('user-1', 'avatar'), isNull);
    expect(c.read(cacheStoreProvider).read('user-1', ProfileController.cacheKey), isNull);
  });

  test('apply with another user\'s profile (session changed meanwhile) is ignored', () async {
    final c = await build();
    final sessions = c.read(sessionManagerProvider);
    await sessions.signOut();
    await sessions.signIn(AuthSession.fromJson(sessionJson(id: 'user-2')));
    final snap = await c.read(profileProvider.future);
    expect(snap.profile.name, 'Ann');

    // user-1's PATCH finished after user-2 signed in.
    await c.read(profileProvider.notifier).apply(UserProfile.fromJson({...profileBody(), 'name': 'Stale'}));

    expect(c.read(profileProvider).value!.profile.name, 'Ann');
    expect(c.read(cacheStoreProvider).read('user-1', ProfileController.cacheKey), isNull);
    final cached = c.read(cacheStoreProvider).read('user-2', ProfileController.cacheKey)!;
    expect((cached.data as Map)['name'], 'Ann');
  });

  test('a save applied while an older load is in flight is not overwritten by that load', () async {
    var serverName = 'Ann';
    final olderLoad = Completer<void>();
    var holdNext = false;
    final c = ProviderContainer(overrides: [
      keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore()),
      tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
      httpAdapterProvider.overrideWithValue(FakeAdapter((r) async {
        // The reply reflects the server's data when the request arrived.
        final body = {...profileBody(), 'name': serverName};
        if (holdNext) {
          holdNext = false;
          await olderLoad.future;
        }
        return FakeReply(200, body);
      })),
    ]);
    addTearDown(c.dispose);
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
    final sub = c.listen(profileProvider, (_, _) {});
    addTearDown(sub.close);
    await c.read(profileProvider.future);

    holdNext = true;
    c.invalidate(profileProvider); // e.g. a resume refresh, answered with the old data
    await pumpEventQueue();
    expect(c.read(profileProvider).isLoading, isTrue);

    // A save lands meanwhile: the server now has the new name and returned it.
    serverName = 'Changed';
    await c.read(profileProvider.notifier).apply(UserProfile.fromJson({...profileBody(), 'name': 'Changed'}));
    olderLoad.complete();
    await pumpEventQueue();

    expect(c.read(profileProvider).value!.profile.name, 'Changed');
    expect(c.read(profileProvider).isLoading, isFalse);
  });

  test('a failing cache write does not fail a profile or avatar that loaded online', () async {
    final store = _FlakyStore()..failWrites = true;
    final c = await build(store: store);
    final snap = await c.read(profileProvider.future);
    expect(snap.fromCache, isFalse);
    expect(snap.profile.name, 'Ann');

    final sub = c.listen(avatarProvider, (_, _) {});
    addTearDown(sub.close);
    expect(await c.read(avatarProvider.future), [7, 7, 7]);
    expect(avatarFetches, 1);
  });

  test('apply still updates the state when the cache write fails', () async {
    final store = _FlakyStore();
    final c = await build(store: store);
    await c.read(profileProvider.future);
    store.failWrites = true;

    await c.read(profileProvider.notifier).apply(UserProfile.fromJson({...profileBody(), 'name': 'Changed'}));

    expect(c.read(profileProvider).value!.profile.name, 'Changed');
  });

  test('a sign-out during the cache write keeps the signed-out state', () async {
    final store = _FlakyStore();
    final c = await build(store: store);
    final sub = c.listen(profileProvider, (_, _) {});
    addTearDown(sub.close);
    await c.read(profileProvider.future);
    store.writeGate = Completer<void>();

    final applying =
        c.read(profileProvider.notifier).apply(UserProfile.fromJson({...profileBody(), 'name': 'Changed'}));
    await c.read(sessionManagerProvider).signOut();
    store.writeGate!.complete();
    await applying;
    await pumpEventQueue();

    expect(c.read(profileProvider).hasError, isTrue);
    expect(c.read(cacheStoreProvider).read('user-1', ProfileController.cacheKey), isNull);
  });
}
