import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/network/api_client.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/features/catalog/data/cached_catalog.dart';
import 'package:mobile_super_app/features/catalog/data/catalog_repository.dart';

import 'support/fake_adapter.dart';

Map<String, Object?> _page(List<String> names) => {
      'items': [
        for (final n in names) {'id': n, 'appId': n, 'name': n, 'integrationMethod': 'NATIVE_SDK'}
      ],
      'total': names.length,
      'limit': 50,
      'offset': 0,
    };

void main() {
  late bool offline;
  late FakeAdapter adapter;
  late CacheStore cache;

  CachedCatalog build({String? userId = 'u1'}) => CachedCatalog(
        repo: CatalogRepository(
            createDio(baseUrl: 'https://api.test', allowCleartext: false, adapter: adapter)),
        cache: cache,
        userId: userId,
      );

  setUp(() {
    offline = false;
    adapter = FakeAdapter((r) {
      if (offline) {
        throw DioException.connectionError(requestOptions: RequestOptions(path: r.path), reason: 'down');
      }
      return FakeReply(200, _page(['Spa Booking', 'Shop']));
    });
    cache = CacheStore(InMemoryKeyValueStore(), clock: () => DateTime(2026, 10, 2, 9, 41));
  });

  test('online: returns fresh data and caches only the unfiltered page', () async {
    final page = await build().load('');
    expect(page.fromCache, isFalse);
    expect(page.items.map((a) => a.name), ['Spa Booking', 'Shop']);
    expect(cache.read('u1', CachedCatalog.cacheKey), isNotNull);
    await cache.clearUser('u1');
    await build().load('spa');
    expect(cache.read('u1', CachedCatalog.cacheKey), isNull);
  });

  test('offline: serves the cached page flagged fromCache, filtered locally', () async {
    await build().load('');
    offline = true;
    final page = await build().load('');
    expect(page.fromCache, isTrue);
    expect(page.savedAt, DateTime(2026, 10, 2, 9, 41));
    final searched = await build().load('spa');
    expect(searched.items.map((a) => a.name), ['Spa Booking']);
  });

  test('a failing cache write never fails a successful online load', () async {
    cache = CacheStore(_ThrowingStore(), clock: () => DateTime(2026, 10, 2, 9, 41));
    final page = await build().load('');
    expect(page.fromCache, isFalse);
    expect(page.items.map((a) => a.name), ['Spa Booking', 'Shop']);
  });

  test('offline without a cache rethrows the connectivity error', () async {
    offline = true;
    await expectLater(build().load(''),
        throwsA(isA<ApiException>().having((e) => e.kind, 'kind', ApiErrorKind.network)));
  });

  test('offline with a cache but no signed-in user rethrows (never serves another user\'s page)',
      () async {
    await build().load('');
    offline = true;
    await expectLater(build(userId: null).load(''),
        throwsA(isA<ApiException>().having((e) => e.kind, 'kind', ApiErrorKind.network)));
  });

  test('a non-connectivity error rethrows even when a cache exists', () async {
    await build().load('');
    adapter = FakeAdapter((r) => FakeReply(500, {}));
    await expectLater(build().load(''),
        throwsA(isA<ApiException>().having((e) => e.kind, 'kind', ApiErrorKind.server)));
  });
}

/// A store whose writes always fail, like a full disk or a platform error.
class _ThrowingStore extends InMemoryKeyValueStore {
  @override
  Future<void> setString(String key, String value) => throw StateError('disk full');
}
