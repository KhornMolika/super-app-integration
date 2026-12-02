import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../capability_bridge.dart';

/// Where secure values live. The default is the Keychain / Keystore; tests use a map.
abstract class SecureKeyValueStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class _PlatformSecureStore implements SecureKeyValueStore {
  static const _storage = FlutterSecureStorage();
  @override
  Future<String?> read(String key) => _storage.read(key: key);
  @override
  Future<void> write(String key, String value) => _storage.write(key: key, value: value);
  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

final _keyPattern = RegExp(r'^[A-Za-z0-9_.\-]{1,128}$');
const _maxValueLength = 64 * 1024;

/// `secure_storage`: encrypted key/value storage, separate for each mini app,
/// so one mini app can never read another's values or the Super App's own.
///
/// Params: `{ action: 'get' | 'set' | 'delete', key: string, value?: string }`.
/// Returns `{ value }` for get, `{ ok: true }` otherwise.
class SecureStorageHandler extends CapabilityHandler {
  SecureStorageHandler({SecureKeyValueStore? store}) : _store = store ?? _PlatformSecureStore();

  final SecureKeyValueStore _store;

  @override
  String get key => 'secure_storage';

  /// The stored key: prefixed with the mini app's id.
  static String scopedKey(String miniAppId, String key) => 'miniapp.$miniAppId.$key';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) async {
    final action = params['action'];
    final key = params['key'];
    if (key is! String || !_keyPattern.hasMatch(key)) {
      throw const BridgeException(
        BridgeErrorCode.invalidParams,
        'key must be 1-128 characters: letters, digits, "_", "." or "-".',
      );
    }
    final scoped = scopedKey(ctx.miniAppId, key);
    switch (action) {
      case 'get':
        return {'value': await _store.read(scoped)};
      case 'set':
        final value = params['value'];
        if (value is! String) {
          throw const BridgeException(BridgeErrorCode.invalidParams, 'value must be a string.');
        }
        if (value.length > _maxValueLength) {
          throw const BridgeException(BridgeErrorCode.invalidParams, 'value is larger than 64 KB.');
        }
        await _store.write(scoped, value);
        return {'ok': true};
      case 'delete':
        await _store.delete(scoped);
        return {'ok': true};
      default:
        throw const BridgeException(BridgeErrorCode.invalidParams, 'action must be "get", "set" or "delete".');
    }
  }
}
