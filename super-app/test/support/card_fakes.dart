import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';
import 'package:mobile_super_app/features/cards/platform/card_image_exporter.dart';
import 'package:mobile_super_app/features/cards/platform/card_photo_picker.dart';
import 'package:mobile_super_app/features/cards/platform/card_scanner.dart';

/// A card for tests, using the bundled sample images.
const testCard = IdCard(
  number: 'FSA-TEST-0001',
  type: 'Electronic staff card',
  typeKm: 'កាតបុគ្គលិកអេឡិចត្រូនិក',
  holderName: 'SOK SATYA',
  holderNameKm: 'សុខ សត្យា',
  institution: 'NBFSA General Secretariat',
  institutionKm: 'អគ្គលេខាធិការដ្ឋាន អ.ស.ហ.',
  frontImage: 'assets/cards/sample-front.png',
  backImage: 'assets/cards/sample-back.png',
);

const otherCard = IdCard(
  number: 'FSA-TEST-0002',
  type: 'Electronic staff card',
  typeKm: 'កាតបុគ្គលិកអេឡិចត្រូនិក',
  holderName: 'CHAN DARA',
  holderNameKm: 'ចាន់ ដារា',
  institution: 'Insurance Regulator of Cambodia',
  institutionKm: 'និយតករធានារ៉ាប់រងកម្ពុជា',
  frontImage: 'assets/cards/sample-front.png',
  backImage: 'assets/cards/sample-back.png',
);

/// Records shares and saves. Set [error] to make them fail, or [gate] to
/// hold them until it completes.
class FakeCardImageExporter implements CardImageExporter {
  final calls = <String>[];
  Object? error;
  Completer<void>? gate;

  Future<void> _run(String call) async {
    calls.add(call);
    await gate?.future;
    if (error != null) throw error!;
  }

  @override
  Future<void> share(String image, {required String fileName, String? subject}) =>
      _run('share $image $fileName');

  @override
  Future<void> saveToPhotos(String image, {required String fileName}) => _run('save $image $fileName');
}

/// A scanner without a camera: [emit] a code as if the camera read it.
class FakeCardScanner implements CardScanner {
  final _codes = StreamController<String>.broadcast();

  /// When set, the preview shows the screen's error UI instead.
  CardScannerError? error;

  /// What [scanImage] finds; [imageError] makes it throw.
  String? imageCode;
  Object? imageError;

  /// `start`, `pause`, `resume`, `torch`, `scanImage <path>`, `dispose`, in order.
  final events = <String>[];

  void emit(String code) => _codes.add(code);

  @override
  Stream<String> get codes => _codes.stream;

  @override
  Widget buildPreview({
    required Widget overlay,
    required Widget Function(BuildContext context, CardScannerError error) errorBuilder,
  }) =>
      Builder(
        builder: (context) => error == null
            ? Stack(fit: StackFit.expand, children: [
                const ColoredBox(key: ValueKey('fakeCameraPreview'), color: Color(0xFF000000)),
                overlay,
              ])
            : errorBuilder(context, error!),
      );

  @override
  Future<void> start() async => events.add('start');

  @override
  Future<void> pause() async => events.add('pause');

  @override
  Future<void> resume() async => events.add('resume');

  @override
  Future<void> toggleTorch() async => events.add('torch');

  @override
  Future<String?> scanImage(String path) async {
    events.add('scanImage $path');
    if (imageError != null) throw imageError!;
    return imageCode;
  }

  @override
  Future<void> dispose() async {
    events.add('dispose');
    await _codes.close();
  }
}

class FakeCardPhotoPicker implements CardPhotoPicker {
  String? path;

  @override
  Future<String?> pickPath() async => path;
}
