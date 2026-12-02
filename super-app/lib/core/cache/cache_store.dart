import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';

class CachedValue {
  const CachedValue(this.data, this.savedAt);
  final Object? data;
  final DateTime savedAt;
}

/// Last-known API responses per user, for offline reads. Never for secrets:
/// tokens live in SecureTokenStore. Wiped per user when their session ends.
/// Also keeps small per-user UI state (the Mini apps tab layout, Home's
/// workspace layout), which is cleared with the user's cache on sign-out.
class CacheStore {
  CacheStore(this._kv, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;

  final KeyValueStore _kv;
  final DateTime Function() _clock;

  static String _prefix(String userId) => 'cache:$userId:';

  Future<void> write(String userId, String key, Object? data) => _kv.setString(
        '${_prefix(userId)}$key',
        jsonEncode({'savedAt': _clock().millisecondsSinceEpoch, 'data': data}),
      );

  CachedValue? read(String userId, String key) {
    final raw = _kv.getString('${_prefix(userId)}$key');
    if (raw == null) return null;
    try {
      final m = jsonDecode(raw);
      if (m is! Map || m['savedAt'] is! int) return null;
      return CachedValue(
        m['data'],
        DateTime.fromMillisecondsSinceEpoch(m['savedAt'] as int),
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> clearUser(String userId) async {
    final prefix = _prefix(userId);
    for (final k in _kv.keys.where((k) => k.startsWith(prefix)).toList()) {
      await _kv.remove(k);
    }
  }
}

final cacheStoreProvider =
    Provider<CacheStore>((ref) => CacheStore(ref.watch(keyValueStoreProvider)));
