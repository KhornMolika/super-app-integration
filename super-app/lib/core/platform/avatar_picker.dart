import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

enum AvatarSource { camera, gallery }

class PickedImage {
  const PickedImage(this.bytes, this.filename);
  final Uint8List bytes;
  final String filename;
}

/// Picks a photo already reduced on-device to at most 512x512 (the server
/// accepts <= 2 MB JPEG/PNG/WebP and does not resize).
abstract class AvatarPicker {
  Future<PickedImage?> pick(AvatarSource source);
}

class ImagePickerAvatarPicker implements AvatarPicker {
  final _picker = ImagePicker();

  @override
  Future<PickedImage?> pick(AvatarSource source) async {
    final file = await _picker.pickImage(
      source: source == AvatarSource.camera ? ImageSource.camera : ImageSource.gallery,
      maxWidth: 512,
      maxHeight: 512,
      imageQuality: 85,
      preferredCameraDevice: CameraDevice.front,
    );
    if (file == null) return null;
    return PickedImage(await file.readAsBytes(), file.name);
  }
}

final avatarPickerProvider = Provider<AvatarPicker>((ref) => ImagePickerAvatarPicker());
