import 'dart:async';
import 'dart:typed_data';

import 'package:nfc_manager/nfc_manager.dart';

import '../capability_bridge.dart';

/// `nfc`: reads one NFC tag or contactless card.
///
/// Params: `{ timeoutMs?: number, message?: string }` (message is shown on iOS).
/// Returns `{ tag }`: the raw tag data, with byte arrays as hex strings.
class NfcHandler extends CapabilityHandler {
  @override
  String get key => 'nfc';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) async {
    final nfc = NfcManager.instance;
    if (!await nfc.isAvailable()) {
      throw const BridgeException(BridgeErrorCode.unavailable, 'NFC is not available or is turned off on this device.');
    }
    final timeoutMs = params['timeoutMs'] is num ? (params['timeoutMs'] as num).toInt().clamp(3000, 120000) : 30000;
    final completer = Completer<Map<String, Object?>>();

    await nfc.startSession(
      alertMessage: params['message'] is String ? params['message'] as String : 'Hold the card near the phone.',
      onDiscovered: (NfcTag tag) async {
        if (!completer.isCompleted) completer.complete({'tag': _jsonSafe(tag.data)});
        await nfc.stopSession();
      },
      onError: (error) async {
        if (!completer.isCompleted) {
          completer.completeError(BridgeException(BridgeErrorCode.error, error.message));
        }
      },
    );

    try {
      return await completer.future.timeout(Duration(milliseconds: timeoutMs));
    } on TimeoutException {
      await nfc.stopSession();
      throw const BridgeException(BridgeErrorCode.cancelled, 'No tag was read in time.');
    }
  }

  /// Platform tag data contains byte arrays; mini apps get them as hex strings.
  static Object? _jsonSafe(Object? value) {
    if (value is Uint8List) {
      return value.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    }
    if (value is Map) {
      return value.map((k, v) => MapEntry(k.toString(), _jsonSafe(v)));
    }
    if (value is List) return value.map(_jsonSafe).toList();
    return value;
  }
}
