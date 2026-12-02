import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class TncStore {
  TncStore({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              iOptions: IOSOptions(
                accessibility: KeychainAccessibility.first_unlock_this_device,
              ),
            );

  final FlutterSecureStorage _storage;
  static final Set<String> _inMemoryAccepted = <String>{};

  String _key(String appId) => 'tnc_accepted_$appId';

  Future<bool> hasAccepted(String appId) async {
    if (_inMemoryAccepted.contains(appId)) return true;
    try {
      final value = await _storage.read(key: _key(appId));
      if (value == 'true') {
        _inMemoryAccepted.add(appId);
        return true;
      }
      return false;
    } catch (_) {
      return _inMemoryAccepted.contains(appId);
    }
  }

  Future<void> setAccepted(String appId) async {
    _inMemoryAccepted.add(appId);
    try {
      await _storage.write(key: _key(appId), value: 'true');
    } catch (_) {
      // Gracefully fall back to in-memory set when secure storage is unavailable (e.g. web iframes)
    }
  }
}
