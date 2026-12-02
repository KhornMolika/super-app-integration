import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/features/catalog/data/catalog_repository.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';

/// Catalog with an offline fallback: the unfiltered first page is cached per
/// user; when the network is unreachable the cached page is served (search
/// filters it locally) and flagged [CatalogPage.fromCache].
class CachedCatalog {
  CachedCatalog({
    required this._repo,
    required this._cache,
    required this._userId,
  });

  static const cacheKey = 'catalog';

  final CatalogRepository _repo;
  final CacheStore _cache;
  final String? _userId;

  Future<CatalogPage> load(String query) async {
    final uid = _userId;
    try {
      final page = await _repo.list(query: query, limit: 50);
      if (query.trim().isEmpty && uid != null) {
        try {
          await _cache.write(uid, cacheKey, page.toJson());
        } catch (_) {
          // A cache only ever helps: a storage failure must not fail a load
          // that succeeded online.
        }
      }
      return page;
    } on ApiException catch (e) {
      if (uid == null || !e.isConnectivityFailure) rethrow;
      final cached = _cache.read(uid, cacheKey);
      if (cached == null) rethrow;
      return CatalogPage.fromJson(cached.data)
          .filtered(query)
          .copyWith(fromCache: true, savedAt: cached.savedAt);
    }
  }
}
