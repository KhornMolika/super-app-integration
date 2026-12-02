import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Everything persisted about a signed-in user. Tokens live ONLY behind a
/// [TokenStore] (Keychain / Android Keystore backed in production).
class StoredSession {
  const StoredSession({
    required this.accessToken,
    required this.refreshToken,
    required this.accessExpiresAt,
    required this.userId,
    required this.email,
    required this.name,
    this.mustChangePassword = false,
  });

  final String accessToken;
  final String refreshToken;
  final DateTime accessExpiresAt;
  final String userId;
  final String email;
  final String name;

  /// The user must replace a password someone else chose (kept across restarts).
  final bool mustChangePassword;

  Map<String, Object?> toJson() => {
    'accessToken': accessToken,
    'refreshToken': refreshToken,
    'accessExpiresAt': accessExpiresAt.millisecondsSinceEpoch,
    'userId': userId,
    'email': email,
    'name': name,
    'mustChangePassword': mustChangePassword,
  };

  /// Returns null for anything that is not a complete, well-formed record.
  static StoredSession? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final access = raw['accessToken'];
    final refresh = raw['refreshToken'];
    final exp = raw['accessExpiresAt'];
    final userId = raw['userId'];
    if (access is! String || access.isEmpty) return null;
    if (refresh is! String || refresh.isEmpty) return null;
    if (exp is! num) return null;
    if (userId is! String || userId.isEmpty) return null;
    final email = raw['email'];
    final name = raw['name'];
    return StoredSession(
      accessToken: access,
      refreshToken: refresh,
      accessExpiresAt: DateTime.fromMillisecondsSinceEpoch(exp.toInt()),
      userId: userId,
      email: email is String ? email : '',
      name: name is String ? name : '',
      mustChangePassword: raw['mustChangePassword'] == true,
    );
  }
}

abstract class TokenStore {
  Future<StoredSession?> read();
  Future<void> write(StoredSession session);
  Future<void> clear();
}

/// Production store: one JSON blob in the platform secure storage.
class SecureTokenStore implements TokenStore {
  SecureTokenStore({FlutterSecureStorage? storage})
    : _storage =
          storage ??
          const FlutterSecureStorage(
            iOptions: IOSOptions(
              accessibility: KeychainAccessibility.first_unlock_this_device,
            ),
          );

  static const _key = 'fsa_session_v1';
  final FlutterSecureStorage _storage;

  @override
  Future<StoredSession?> read() async {
    try {
      final raw = await _storage.read(key: _key);
      if (raw == null) return null;
      return StoredSession.tryParse(jsonDecode(raw));
    } catch (_) {
      // Corrupt or unreadable entry: behave as signed out.
      return null;
    }
  }

  @override
  Future<void> write(StoredSession session) =>
      _storage.write(key: _key, value: jsonEncode(session.toJson()));

  @override
  Future<void> clear() async {
    try {
      await _storage.delete(key: _key);
    } catch (_) {}
  }
}

/// Test double.
class InMemoryTokenStore implements TokenStore {
  InMemoryTokenStore([this.value]);
  StoredSession? value;

  @override
  Future<StoredSession?> read() async => value;

  @override
  Future<void> write(StoredSession session) async => value = session;

  @override
  Future<void> clear() async => value = null;
}
