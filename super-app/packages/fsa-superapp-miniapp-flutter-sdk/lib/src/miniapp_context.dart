import 'dart:convert';

import 'capabilities.generated.dart';

/// The signed-in user, as named in the token the Super App issued for this
/// mini app (so the mini app learns only what the server put in it).
class SuperAppUser {
  final String id;
  final String displayName;
  final String email;
  final String? phoneNumber;
  final String? avatarUrl;
  final String? organizationName;

  const SuperAppUser({
    required this.id,
    required this.displayName,
    required this.email,
    this.phoneNumber,
    this.avatarUrl,
    this.organizationName,
  });

  /// Reads the user from a token's claims (`sub`, `name`, `email`...).
  factory SuperAppUser.fromTokenClaims(Map<String, Object?> claims) => SuperAppUser(
        id: '${claims['sub'] ?? ''}',
        displayName: '${claims['name'] ?? ''}',
        email: '${claims['email'] ?? ''}',
        phoneNumber: claims['phoneNumber'] as String?,
        avatarUrl: claims['avatarUrl'] as String?,
        organizationName: claims['organizationName'] as String?,
      );
}

/// Sign-in for the mini app. The Super App exchanges its own session for a
/// short-lived token whose audience is this mini app; verify it on your server
/// against the Super App JWKS (check `aud` = your app id).
class SuperAppAuth {
  SuperAppAuth({required Future<String> Function() getToken}) : _getToken = getToken;

  final Future<String> Function() _getToken;

  /// A token only this mini app accepts (about 10 minutes; ask again when needed).
  Future<String> getAccessToken() => _getToken();

  /// The signed-in user, read from that token.
  Future<SuperAppUser> getCurrentUser() async => SuperAppUser.fromTokenClaims(tokenClaims(await _getToken()));

  /// The claims of a JWT, without verifying it (the mini app's server verifies).
  static Map<String, Object?> tokenClaims(String token) {
    final parts = token.split('.');
    if (parts.length != 3) return const {};
    try {
      final decoded = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))));
      return decoded is Map ? decoded.cast<String, Object?>() : const {};
    } catch (_) {
      return const {};
    }
  }
}

/// A capability call the Super App refused or that failed.
/// [code] is one of [CapabilityErrorCodes].
class CapabilityException implements Exception {
  final String code;
  final String capability;
  final String message;

  /// What this mini app can use in this Super App (when the Super App says).
  final List<String> supportedCapabilities;

  CapabilityException({
    required this.code,
    required this.capability,
    required this.message,
    this.supportedCapabilities = const [],
  });

  @override
  String toString() => 'CapabilityException($code, $capability): $message';
}

/// The capability is not in this Super App version, or not approved for this
/// mini app ([code] tells which).
class CapabilityUnsupportedException extends CapabilityException {
  CapabilityUnsupportedException({
    required super.capability,
    super.code = CapabilityErrorCodes.unsupported,
    super.supportedCapabilities,
    String? message,
  }) : super(message: message ?? 'The Super App does not offer "$capability" to this mini app.');
}

/// Runs one capability call in the Super App. Replies with the bridge envelope:
/// `{ok: true, data}` or `{ok: false, error: {code, message, supportedCapabilities}}`.
typedef CapabilityInvoker = Future<Map<String, Object?>> Function(String key, Map<String, dynamic> params);

/// Device features (capabilities) the Super App runs for the mini app. The
/// typed calls (getLocation, scanQRCode, takePhoto...) come from the Mini App
/// Contract; see [CapabilityCalls].
class SuperAppCapabilities {
  SuperAppCapabilities({required CapabilityInvoker invoke, required List<String> supportedCapabilities})
      : _invoke = invoke,
        supportedCapabilities = List.unmodifiable(supportedCapabilities.map(normalizeKey));

  final CapabilityInvoker _invoke;

  /// What this mini app can use here: in this Super App and approved for it.
  final List<String> supportedCapabilities;

  /// Check before showing a button for a feature, e.g. `canIUse(CapabilityKeys.scanQRCode)`.
  Future<bool> canIUse(String capabilityKey) async => supportedCapabilities.contains(normalizeKey(capabilityKey));

  /// Calls any capability by key. Returns its data, or throws
  /// [CapabilityException] ([CapabilityUnsupportedException] when it is not offered).
  Future<Object?> requestCapability(String capabilityKey, [Map<String, dynamic> params = const {}]) async {
    final key = normalizeKey(capabilityKey);
    final reply = await _invoke(key, params);
    if (reply['ok'] == true) return reply['data'];

    final error = reply['error'] is Map ? (reply['error'] as Map).cast<String, Object?>() : const <String, Object?>{};
    final code = error['code'] as String? ?? CapabilityErrorCodes.error;
    final message = error['message'] as String? ?? 'Could not complete "$key".';
    final supported = (error['supportedCapabilities'] as List?)?.map((e) => '$e').toList() ?? const <String>[];
    if (code == CapabilityErrorCodes.unsupported || code == CapabilityErrorCodes.notApproved) {
      throw CapabilityUnsupportedException(
        capability: key,
        code: code,
        message: message,
        supportedCapabilities: supported,
      );
    }
    throw CapabilityException(code: code, capability: key, message: message, supportedCapabilities: supported);
  }

  /// [requestCapability] for calls that answer with an object.
  Future<Map<String, Object?>> requestCapabilityMap(String capabilityKey, [Map<String, dynamic> params = const {}]) async {
    final data = await requestCapability(capabilityKey, params);
    if (data is Map) return data.cast<String, Object?>();
    throw CapabilityException(
      code: CapabilityErrorCodes.error,
      capability: normalizeKey(capabilityKey),
      message: 'The Super App answered "$capabilityKey" without data.',
    );
  }

  /// Reads a value saved with [setSecureStorage]; null when not set.
  Future<String?> getSecureStorage(String key) async =>
      (await secureStorage(action: SecureStorageAction.get, key: key)).value;

  /// Saves a value in the Keychain / Keystore, visible only to this mini app.
  Future<void> setSecureStorage(String key, String value) =>
      secureStorage(action: SecureStorageAction.set, key: key, value: value);

  /// Removes a value saved with [setSecureStorage].
  Future<void> removeSecureStorage(String key) => secureStorage(action: SecureStorageAction.delete, key: key);

  /// "Get Location" / "get-location" / " GET_LOCATION " -> "get_location" (as the Super App does).
  static String normalizeKey(String key) => key
      .trim()
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9]+'), '_')
      .replaceAll(RegExp(r'^_+|_+$'), '');
}

/// Navigation controls for the MiniApp runtime.
abstract class SuperAppNavigation {
  /// Closes the mini app and returns to the Super App.
  void close();

  /// Shows a short message from the Super App.
  void showToast(String message);
}

/// Runtime context the Super App gives every mini app ([MiniAppContextScope]).
class MiniAppContext {
  final String appId;
  final SuperAppAuth auth;
  final SuperAppCapabilities capabilities;
  final SuperAppNavigation navigation;

  const MiniAppContext({
    required this.appId,
    required this.auth,
    required this.capabilities,
    required this.navigation,
  });
}
