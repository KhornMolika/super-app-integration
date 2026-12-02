import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gal/gal.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

/// Shares a card image or saves it to Photos. Both throw on failure
/// (including denied photo access). Overridden in tests.
abstract class CardImageExporter {
  /// Opens the share sheet with [image] (an `assets/` path or http(s) URL).
  Future<void> share(String image, {required String fileName, String? subject});

  /// Saves [image] to the photo library.
  Future<void> saveToPhotos(String image, {required String fileName});
}

class DeviceCardImageExporter implements CardImageExporter {
  @override
  Future<void> share(String image, {required String fileName, String? subject}) async {
    final file = await _toTempFile(image, fileName);
    await SharePlus.instance.share(ShareParams(files: [XFile(file.path)], subject: subject));
  }

  @override
  Future<void> saveToPhotos(String image, {required String fileName}) async {
    final file = await _toTempFile(image, fileName);
    if (!await Gal.hasAccess() && !await Gal.requestAccess()) {
      throw StateError('Photo library access denied');
    }
    await Gal.putImage(file.path);
  }

  /// Both APIs take files, so the image is written to the temp directory.
  Future<File> _toTempFile(String image, String fileName) async {
    final data = image.startsWith('assets/')
        ? await rootBundle.load(image)
        : await NetworkAssetBundle(Uri.parse(image)).load(image);
    final dir = await getTemporaryDirectory();
    final file = File('${dir.path}/$fileName');
    await file.writeAsBytes(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes), flush: true);
    return file;
  }
}

final cardImageExporterProvider = Provider<CardImageExporter>((ref) => DeviceCardImageExporter());
