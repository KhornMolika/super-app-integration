// GENERATED from packages/contract/capabilities.json by packages/contract/generate.mjs. Do not edit by hand.
// Mini App Contract version 2.0.0.

import 'dart:convert';

import 'miniapp_context.dart';

const contractVersion = '2.0.0';

/// Every capability key the Super App offers.
abstract final class CapabilityKeys {
  /// The device's current position.
  static const getLocation = 'get_location';
  /// Opens a full-screen scanner and returns the first code it reads.
  static const scanQRCode = 'scan_qr_code';
  /// Opens the camera and returns the photo.
  static const takePhoto = 'take_photo';
  /// Lets the user choose an existing photo.
  static const pickPhoto = 'photo_library';
  /// Asks the user to confirm with fingerprint, face or device PIN. A refusal is an error, never authenticated: false.
  static const authenticateBiometric = 'biometric_auth';
  /// Reads one NFC tag or contactless card.
  static const readNfc = 'nfc';
  /// Encrypted key/value storage (Keychain / Keystore), separate for each mini app.
  static const secureStorage = 'secure_storage';

  static const all = [getLocation, scanQRCode, takePhoto, pickPhoto, authenticateBiometric, readNfc, secureStorage];
}

/// Error codes a capability call can fail with ([CapabilityException.code]).
abstract final class CapabilityErrorCodes {
  /// This Super App version has no handler for the capability.
  static const unsupported = 'CAPABILITY_UNSUPPORTED';
  /// The mini app was not approved for the capability in the Backoffice.
  static const notApproved = 'CAPABILITY_NOT_APPROVED';
  /// The user or the OS refused the device permission.
  static const permissionDenied = 'PERMISSION_DENIED';
  /// The user closed the scanner, prompt or picker without a result.
  static const cancelled = 'CANCELLED';
  /// The device cannot do it right now (no NFC chip, location services off...).
  static const unavailable = 'CAPABILITY_UNAVAILABLE';
  /// Bad or missing parameters.
  static const invalidParams = 'INVALID_PARAMS';
  /// Anything else that went wrong.
  static const error = 'CAPABILITY_ERROR';
}

/// Values of getLocation(accuracy: ...), sent by name.
enum GetLocationAccuracy { high, balanced, low }

/// Values of secureStorage(action: ...), sent by name.
enum SecureStorageAction { get, set, delete }

class GetLocationResult {
  const GetLocationResult({required this.latitude, required this.longitude, required this.accuracy, required this.altitude, required this.timestamp});

  factory GetLocationResult.fromJson(Map<String, Object?> json) => GetLocationResult(
        latitude: (json['latitude'] as num).toDouble(),
        longitude: (json['longitude'] as num).toDouble(),
        accuracy: (json['accuracy'] as num).toDouble(),
        altitude: (json['altitude'] as num).toDouble(),
        timestamp: json['timestamp'] as String,
      );

  final double latitude;
  final double longitude;
  /// Meters.
  final double accuracy;
  final double altitude;
  /// ISO 8601, UTC.
  final String timestamp;

  Map<String, Object?> toJson() => {
        'latitude': latitude,
        'longitude': longitude,
        'accuracy': accuracy,
        'altitude': altitude,
        'timestamp': timestamp,
      };
}

class ScanQrCodeResult {
  const ScanQrCodeResult({required this.value, required this.format});

  factory ScanQrCodeResult.fromJson(Map<String, Object?> json) => ScanQrCodeResult(
        value: json['value'] as String,
        format: json['format'] as String,
      );

  /// The text in the code.
  final String value;
  /// qrCode, ean13, code128...
  final String format;

  Map<String, Object?> toJson() => {
        'value': value,
        'format': format,
      };
}

class PhotoResult {
  const PhotoResult({required this.name, required this.mimeType, required this.size, required this.base64});

  factory PhotoResult.fromJson(Map<String, Object?> json) => PhotoResult(
        name: json['name'] as String,
        mimeType: json['mimeType'] as String,
        size: (json['size'] as num).toInt(),
        base64: json['base64'] as String,
      );

  final String name;
  final String mimeType;
  /// Bytes.
  final int size;
  /// The image, base64 encoded. At most 5 MB before encoding.
  final String base64;

  Map<String, Object?> toJson() => {
        'name': name,
        'mimeType': mimeType,
        'size': size,
        'base64': base64,
      };
}

class BiometricAuthResult {
  const BiometricAuthResult({required this.authenticated});

  factory BiometricAuthResult.fromJson(Map<String, Object?> json) => BiometricAuthResult(
        authenticated: json['authenticated'] as bool,
      );

  final bool authenticated;

  Map<String, Object?> toJson() => {
        'authenticated': authenticated,
      };
}

class NfcResult {
  const NfcResult({required this.tag});

  factory NfcResult.fromJson(Map<String, Object?> json) => NfcResult(
        tag: (json['tag'] as Map).cast<String, Object?>(),
      );

  /// Raw tag data; byte arrays are hex strings.
  final Map<String, Object?> tag;

  Map<String, Object?> toJson() => {
        'tag': tag,
      };
}

class SecureStorageResult {
  const SecureStorageResult({this.value, this.ok});

  factory SecureStorageResult.fromJson(Map<String, Object?> json) => SecureStorageResult(
        value: json['value'] as String?,
        ok: json['ok'] as bool?,
      );

  /// For get: the value, or null when not set.
  final String? value;
  /// For set and delete.
  final bool? ok;

  Map<String, Object?> toJson() => {
        'value': value,
        'ok': ok,
      };
}

/// Typed calls for each capability. Each one runs [SuperAppCapabilities.requestCapability]
/// and throws [CapabilityException] when the Super App refuses or the call fails.
extension CapabilityCalls on SuperAppCapabilities {
  /// The device's current position. (`get_location`)
  Future<GetLocationResult> getLocation({GetLocationAccuracy? accuracy, int? timeoutMs}) async {
    final data = await requestCapabilityMap(CapabilityKeys.getLocation, {
      if (accuracy != null) 'accuracy': accuracy.name,
      if (timeoutMs != null) 'timeoutMs': timeoutMs,
    });
    return GetLocationResult.fromJson(data);
  }

  /// Opens a full-screen scanner and returns the first code it reads. (`scan_qr_code`)
  Future<ScanQrCodeResult> scanQRCode() async {
    final data = await requestCapabilityMap(CapabilityKeys.scanQRCode, const {});
    return ScanQrCodeResult.fromJson(data);
  }

  /// Opens the camera and returns the photo. (`take_photo`)
  Future<PhotoResult> takePhoto({double? maxWidth, int? quality}) async {
    final data = await requestCapabilityMap(CapabilityKeys.takePhoto, {
      if (maxWidth != null) 'maxWidth': maxWidth,
      if (quality != null) 'quality': quality,
    });
    return PhotoResult.fromJson(data);
  }

  /// Lets the user choose an existing photo. (`photo_library`)
  Future<PhotoResult> pickPhoto({double? maxWidth, int? quality}) async {
    final data = await requestCapabilityMap(CapabilityKeys.pickPhoto, {
      if (maxWidth != null) 'maxWidth': maxWidth,
      if (quality != null) 'quality': quality,
    });
    return PhotoResult.fromJson(data);
  }

  /// Asks the user to confirm with fingerprint, face or device PIN. A refusal is an error, never authenticated: false. (`biometric_auth`)
  Future<BiometricAuthResult> authenticateBiometric({String? reason, bool? biometricOnly}) async {
    final data = await requestCapabilityMap(CapabilityKeys.authenticateBiometric, {
      if (reason != null) 'reason': reason,
      if (biometricOnly != null) 'biometricOnly': biometricOnly,
    });
    return BiometricAuthResult.fromJson(data);
  }

  /// Reads one NFC tag or contactless card. (`nfc`)
  Future<NfcResult> readNfc({int? timeoutMs, String? message}) async {
    final data = await requestCapabilityMap(CapabilityKeys.readNfc, {
      if (timeoutMs != null) 'timeoutMs': timeoutMs,
      if (message != null) 'message': message,
    });
    return NfcResult.fromJson(data);
  }

  /// Encrypted key/value storage (Keychain / Keystore), separate for each mini app. (`secure_storage`)
  Future<SecureStorageResult> secureStorage({required SecureStorageAction action, required String key, String? value}) async {
    final data = await requestCapabilityMap(CapabilityKeys.secureStorage, {
      'action': action.name,
      'key': key,
      if (value != null) 'value': value,
    });
    return SecureStorageResult.fromJson(data);
  }
}

/// Sample results by capability key, used by the sandbox runner.
final Map<String, Map<String, Object?>> capabilityExamples = (jsonDecode(_examples) as Map).map(
  (k, v) => MapEntry(k as String, (v as Map).cast<String, Object?>()),
);

const _examples = r'''{"get_location":{"latitude":11.5564,"longitude":104.9282,"accuracy":5,"altitude":12,"timestamp":"2026-01-01T00:00:00.000Z"},"scan_qr_code":{"value":"00020101021229370016A000000727010701000010100060000015303840540510.005802KH5912MerchantDemo6010Phnom Penh6304E8A2","format":"qrCode"},"take_photo":{"name":"photo.jpg","mimeType":"image/jpeg","size":68,"base64":"/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2Q=="},"photo_library":{"name":"photo.jpg","mimeType":"image/jpeg","size":68,"base64":"/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2Q=="},"biometric_auth":{"authenticated":true},"nfc":{"tag":{"nfca":{"identifier":"04a224b2c35e80"}}},"secure_storage":{"ok":true}}''';
