import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Synchronous-read key/value storage for non-secret preferences and caches.
/// Tokens never go here (they live in SecureTokenStore).
abstract class KeyValueStore {
  String? getString(String key);
  Future<void> setString(String key, String value);
  Future<void> remove(String key);
  Iterable<String> get keys;
}

class SharedPrefsKeyValueStore implements KeyValueStore {
  SharedPrefsKeyValueStore(this._prefs);
  final SharedPreferences _prefs;

  @override
  String? getString(String key) => _prefs.getString(key);

  @override
  Future<void> setString(String key, String value) => _prefs.setString(key, value);

  @override
  Future<void> remove(String key) => _prefs.remove(key);

  @override
  Iterable<String> get keys => _prefs.getKeys();
}

class InMemoryKeyValueStore implements KeyValueStore {
  InMemoryKeyValueStore([Map<String, String>? initial]) : _map = {...?initial};
  final Map<String, String> _map;

  @override
  String? getString(String key) => _map[key];

  @override
  Future<void> setString(String key, String value) async => _map[key] = value;

  @override
  Future<void> remove(String key) async => _map.remove(key);

  @override
  Iterable<String> get keys => _map.keys.toList();
}

/// Typed access to app preferences.
class AppPreferences {
  AppPreferences(this._kv);
  final KeyValueStore _kv;

  static const localeKey = 'pref.locale';
  static const dismissedUpdateKey = 'pref.update.dismissed';
  static const remoteConfigKey = 'pref.remote_config';

  String? get localeCode => _kv.getString(localeKey);
  Future<void> setLocaleCode(String code) => _kv.setString(localeKey, code);

  /// latestVersion the user answered "Later" to (optional-update prompt).
  String? get dismissedUpdateVersion => _kv.getString(dismissedUpdateKey);
  Future<void> setDismissedUpdateVersion(String v) => _kv.setString(dismissedUpdateKey, v);

  /// Last remote app config (JSON) so force-update works offline.
  String? get remoteConfigJson => _kv.getString(remoteConfigKey);
  Future<void> setRemoteConfigJson(String json) => _kv.setString(remoteConfigKey, json);
}

/// `main()` overrides this with [SharedPrefsKeyValueStore]; tests get memory.
final keyValueStoreProvider = Provider<KeyValueStore>((ref) => InMemoryKeyValueStore());

final appPreferencesProvider =
    Provider<AppPreferences>((ref) => AppPreferences(ref.watch(keyValueStoreProvider)));
