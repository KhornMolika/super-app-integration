import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

/// Picks a photo (of a card's QR code) from the library. Overridden in tests.
abstract class CardPhotoPicker {
  /// The picked file's path, or null when the user cancels.
  Future<String?> pickPath();
}

class ImagePickerCardPhotoPicker implements CardPhotoPicker {
  final _picker = ImagePicker();

  @override
  Future<String?> pickPath() async => (await _picker.pickImage(source: ImageSource.gallery))?.path;
}

final cardPhotoPickerProvider = Provider<CardPhotoPicker>((ref) => ImagePickerCardPhotoPicker());
