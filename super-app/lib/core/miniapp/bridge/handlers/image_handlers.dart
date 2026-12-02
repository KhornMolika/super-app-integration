import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../capability_bridge.dart';

/// Largest image handed back to a mini app (after resizing).
const _maxImageBytes = 5 * 1024 * 1024;

Future<Object?> _pick(ImageSource source, Map<String, dynamic> params) async {
  final double maxWidth = params['maxWidth'] is num ? (params['maxWidth'] as num).clamp(100, 4000).toDouble() : 1600.0;
  final quality = params['quality'] is num ? (params['quality'] as num).toInt().clamp(10, 100) : 80;
  final XFile? file;
  try {
    file = await ImagePicker().pickImage(
      source: source,
      maxWidth: maxWidth,
      imageQuality: quality,
      requestFullMetadata: false,
    );
  } on PlatformException catch (e) {
    if (e.code.contains('access_denied')) {
      throw const BridgeException(BridgeErrorCode.permissionDenied, 'Camera or photo access was not granted.');
    }
    rethrow;
  }
  if (file == null) {
    throw const BridgeException(BridgeErrorCode.cancelled, 'No image was chosen.');
  }
  final bytes = await file.readAsBytes();
  if (bytes.length > _maxImageBytes) {
    throw const BridgeException(BridgeErrorCode.invalidParams, 'The image is too large; use a smaller maxWidth or quality.');
  }
  return {
    'name': file.name,
    'mimeType': file.mimeType ?? 'image/jpeg',
    'size': bytes.length,
    'base64': base64Encode(bytes),
  };
}

/// `take_photo`: opens the camera. Params: `{ maxWidth?, quality? }`.
/// Returns `{ name, mimeType, size, base64 }`.
class TakePhotoHandler extends CapabilityHandler {
  @override
  String get key => 'take_photo';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) => _pick(ImageSource.camera, params);
}

/// `photo_library`: lets the user choose an existing photo. Same params and result as `take_photo`.
class PhotoLibraryHandler extends CapabilityHandler {
  @override
  String get key => 'photo_library';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) => _pick(ImageSource.gallery, params);
}
