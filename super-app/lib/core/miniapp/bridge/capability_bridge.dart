import 'package:flutter/material.dart';

/// Error codes of the ADR-004 §4 rejection envelope.
abstract final class BridgeErrorCode {
  /// The Super App has no handler for this capability (yet).
  static const unsupported = 'CAPABILITY_UNSUPPORTED';

  /// The mini app was not approved for this capability in the Backoffice.
  static const notApproved = 'CAPABILITY_NOT_APPROVED';

  /// The user (or the OS) refused the device permission.
  static const permissionDenied = 'PERMISSION_DENIED';

  /// The user closed the scanner, prompt or picker without a result.
  static const cancelled = 'CANCELLED';

  /// The device cannot do it (no NFC chip, location services off...).
  static const unavailable = 'CAPABILITY_UNAVAILABLE';

  /// Bad or missing parameters from the mini app.
  static const invalidParams = 'INVALID_PARAMS';

  /// Anything else that went wrong in the handler.
  static const error = 'CAPABILITY_ERROR';
}

/// A failure a handler reports back to the mini app.
class BridgeException implements Exception {
  const BridgeException(this.code, this.message);

  final String code;
  final String message;

  @override
  String toString() => 'BridgeException($code): $message';
}

/// What a handler knows about the call.
class BridgeContext {
  const BridgeContext({required this.miniAppId, this.buildContext});

  /// Which mini app is calling: used to keep its data apart from other apps.
  final String miniAppId;

  /// For handlers that show UI (scanner, picker). Null in tests.
  final BuildContext? buildContext;
}

/// One device feature mini apps can call through
/// `FSASuperApp.requestCapability(key, params)`.
abstract class CapabilityHandler {
  /// Catalog key, e.g. `get_location`.
  String get key;

  /// false for a generated skeleton nobody has implemented yet: it is not
  /// offered to mini apps (canIUse is false) until a developer sets it true.
  bool get implemented => true;

  /// Does the work. Returns JSON-encodable data or throws [BridgeException].
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx);
}

/// Routes mini-app calls to the registered handlers, but only for the
/// capabilities the mini app was approved for.
class CapabilityBridge {
  CapabilityBridge({
    required this.miniAppId,
    this.miniAppName,
    required Iterable<String> approvedCapabilities,
    Map<String, String> capabilityPurposes = const {},
    Iterable<CapabilityHandler> handlers = const [],
    this.confirmCapability,
  })  : _approved = approvedCapabilities.map(normalizeKey).where((k) => k.isNotEmpty).toSet(),
        _purposes = {
          for (final e in capabilityPurposes.entries)
            if (normalizeKey(e.key).isNotEmpty && e.value.trim().isNotEmpty)
              normalizeKey(e.key): e.value.trim(),
        } {
    handlers.forEach(register);
  }

  final String miniAppId;
  final String? miniAppName;
  final Set<String> _approved;
  final Map<String, String> _purposes;
  final Map<String, CapabilityHandler> _handlers = {};
  final Set<String> _sessionAllowed = {};
  final Future<bool> Function(BuildContext context, String miniAppId, String key)? confirmCapability;

  void register(CapabilityHandler handler) => _handlers[normalizeKey(handler.key)] = handler;

  /// What this mini app can actually use: implemented here AND approved for it.
  List<String> get supportedCapabilities => (_handlers.entries
      .where((e) => e.value.implemented && _approved.contains(e.key))
      .map((e) => e.key)
      .toList()
    ..sort());

  bool canIUse(String key) => supportedCapabilities.contains(normalizeKey(key));

  /// Runs a call and returns the reply envelope sent back to the mini app:
  /// `{ok: true, data}` or `{ok: false, error: {code, message, capability}}`.
  Future<Map<String, Object?>> invoke(
    String rawKey,
    Map<String, dynamic>? params, {
    BuildContext? buildContext,
  }) async {
    final key = normalizeKey(rawKey);
    Map<String, Object?> fail(String code, String message) => {
          'ok': false,
          'error': {
            'code': code,
            'message': message,
            'capability': key,
            'supportedCapabilities': supportedCapabilities,
          },
        };

    final handler = _handlers[key];
    if (handler == null || !handler.implemented) {
      return fail(BridgeErrorCode.unsupported, 'The Super App does not support "$key" yet.');
    }
    if (!_approved.contains(key)) {
      return fail(BridgeErrorCode.notApproved, 'This mini app is not approved to use "$key".');
    }
    if (buildContext != null && buildContext.mounted && !_sessionAllowed.contains(key)) {
      final allowed = confirmCapability != null
          ? await confirmCapability!(buildContext, miniAppId, key)
          : await _defaultConfirmCapability(
              buildContext,
              miniAppName ?? miniAppId,
              key,
              purpose: _resolvePurpose(key),
            );
      if (!allowed) {
        return fail(BridgeErrorCode.permissionDenied, 'User denied access to "$key".');
      }
      _sessionAllowed.add(key);
    }
    try {
      // buildContext.mounted is checked before passing to handlers.
      // ignore: use_build_context_synchronously
      final safeContext = buildContext != null && buildContext.mounted ? buildContext : null;
      final data = await handler.handle(
        params ?? const {},
        BridgeContext(miniAppId: miniAppId, buildContext: safeContext),
      );
      return {'ok': true, 'data': data};
    } on BridgeException catch (e) {
      return fail(e.code, e.message);
    } catch (e) {
      return fail(BridgeErrorCode.error, 'Could not complete "$key": $e');
    }
  }

  static String _humanCapabilityLabel(String key) => switch (key) {
        'get_location' => 'Location Services',
        'biometric_auth' => 'Biometric Authentication',
        'scan_qr_code' => 'QR Code Scanner',
        'take_photo' => 'Camera',
        'photo_library' => 'Photo Library',
        'secure_storage' => 'Secure Vault Storage',
        'nfc' => 'NFC Reader',
        _ => key.replaceAll('_', ' '),
      };

  static IconData _capabilityIcon(String key) => switch (key) {
        'get_location' => Icons.location_on_outlined,
        'biometric_auth' => Icons.fingerprint,
        'scan_qr_code' => Icons.qr_code_scanner,
        'take_photo' => Icons.camera_alt_outlined,
        'photo_library' => Icons.photo_library_outlined,
        'secure_storage' => Icons.lock_outline,
        'nfc' => Icons.nfc,
        _ => Icons.verified_user_outlined,
      };

  String? _resolvePurpose(String key) {
    final direct = _purposes[key];
    if (direct != null && direct.isNotEmpty) return direct;
    const aliases = <String, List<String>>{
      'take_photo': ['camera', 'camera_access', 'photo'],
      'scan_qr_code': ['camera', 'qr', 'qr_scanner', 'scanner'],
      'get_location': ['location', 'gps', 'geolocation', 'location_services'],
      'biometric_auth': ['biometrics', 'biometric', 'face_id', 'fingerprint'],
      'photo_library': ['photos', 'gallery', 'media', 'storage'],
      'secure_storage': ['storage', 'vault', 'keychain'],
    };
    for (final alias in aliases[key] ?? const <String>[]) {
      final match = _purposes[alias];
      if (match != null && match.isNotEmpty) return match;
    }
    return null;
  }

  static Future<bool> _defaultConfirmCapability(
    BuildContext context,
    String appLabel,
    String key, {
    String? purpose,
  }) async {
    if (!context.mounted) return false;
    final label = _humanCapabilityLabel(key);
    final icon = _capabilityIcon(key);
    final hasPurpose = purpose != null && purpose.trim().isNotEmpty;
    final description = hasPurpose
        ? purpose.trim()
        : '"$appLabel" is requesting access to $label while you use this feature.';

    final res = await showModalBottomSheet<bool>(
      context: context,
      isDismissible: false,
      enableDrag: false,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => Container(
        decoration: const BoxDecoration(
          color: Color(0xFF0F172A),
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          border: Border(top: BorderSide(color: Color(0xFF1E293B), width: 1.5)),
        ),
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(
                    color: const Color(0xFF334155),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981).withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: const Color(0xFF10B981).withValues(alpha: 0.35),
                      ),
                    ),
                    child: Icon(icon, color: const Color(0xFF34D399), size: 22),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Allow $appLabel to use $label?',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 2),
                        const Text(
                          'MiniApp Feature Permission',
                          style: TextStyle(
                            color: Color(0xFF94A3B8),
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFF1E293B),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF334155)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      hasPurpose ? 'Stated Purpose' : 'Permission Details',
                      style: const TextStyle(
                        color: Color(0xFF94A3B8),
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.4,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      description,
                      style: const TextStyle(
                        color: Color(0xFFF1F5F9),
                        fontSize: 14,
                        height: 1.4,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFFCBD5E1),
                        side: const BorderSide(color: Color(0xFF334155)),
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      onPressed: () => Navigator.of(sheetCtx).pop(false),
                      child: const Text("Don't Allow"),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF10B981),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      onPressed: () => Navigator.of(sheetCtx).pop(true),
                      child: const Text('Allow'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
    return res == true;
  }

  /// "Get Location" / "get-location" / " GET_LOCATION " -> "get_location"
  static String normalizeKey(String key) => key
      .trim()
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9]+'), '_')
      .replaceAll(RegExp(r'^_+|_+$'), '');

  /// Capability keys from a mini app's declared list as the catalog sends it:
  /// strings or `{type|key|code|permission|name, required}` objects.
  static List<String> approvedKeys(Object? declared) {
    if (declared is! List) return const [];
    final keys = <String>[];
    for (final entry in declared) {
      final raw = entry is String
          ? entry
          : entry is Map
              ? (entry['type'] ?? entry['key'] ?? entry['code'] ?? entry['permission'] ?? entry['name'])
              : null;
      if (raw is String && raw.trim().isNotEmpty) keys.add(normalizeKey(raw));
    }
    return keys;
  }

  /// Declared `{ key: purpose }` map from the catalog's permissions list.
  static Map<String, String> purposesByKey(Object? declared) {
    if (declared is! List) return const {};
    final out = <String, String>{};
    for (final entry in declared) {
      if (entry is! Map) continue;
      final raw = entry['type'] ?? entry['key'] ?? entry['code'] ?? entry['permission'] ?? entry['name'];
      final purpose = entry['purpose'] ?? entry['reason'] ?? entry['description'];
      if (raw is String && raw.trim().isNotEmpty && purpose is String && purpose.trim().isNotEmpty) {
        out[normalizeKey(raw)] = purpose.trim();
      }
    }
    return out;
  }
}
