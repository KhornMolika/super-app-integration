import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout.dart';

/// Where the Home workspace layout is kept, per user. Reads are synchronous
/// so Home never flashes the default layout first: a store backed by
/// something asynchronous (Isar, secure storage) should load into memory at
/// startup, as `main()` does for shared_preferences.
///
/// To use another storage, implement this and override
/// [workspaceLayoutStoreProvider] in `main()`.
abstract interface class WorkspaceLayoutStore {
  WorkspaceLayout? read(String userId);
  Future<void> write(String userId, WorkspaceLayout layout);
}

/// Keeps the layout in the per-user [CacheStore] (shared_preferences), which
/// is wiped when the user's session ends.
class CacheWorkspaceLayoutStore implements WorkspaceLayoutStore {
  const CacheWorkspaceLayoutStore(this._cache);

  final CacheStore _cache;

  static const cacheKey = 'home.workspace';

  @override
  WorkspaceLayout? read(String userId) {
    final cached = _cache.read(userId, cacheKey);
    return cached == null ? null : WorkspaceLayout.fromJson(cached.data);
  }

  @override
  Future<void> write(String userId, WorkspaceLayout layout) =>
      _cache.write(userId, cacheKey, layout.toJson());
}

final workspaceLayoutStoreProvider = Provider<WorkspaceLayoutStore>(
    (ref) => CacheWorkspaceLayoutStore(ref.watch(cacheStoreProvider)));
