import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

/// Why the camera preview can't run.
enum CardScannerError { permissionDenied, unavailable }

/// The camera side of QR scanning, behind an interface so widget tests can
/// feed codes without a camera. One instance per scanner screen.
abstract class CardScanner {
  /// The raw text of each QR code the camera reads (repeats while one stays
  /// in view).
  Stream<String> get codes;

  /// The camera preview with [overlay] on top; [errorBuilder] replaces both
  /// when the camera can't run.
  Widget buildPreview({
    required Widget overlay,
    required Widget Function(BuildContext context, CardScannerError error) errorBuilder,
  });

  /// Starts the camera (the screen calls this once it opens).
  Future<void> start();

  Future<void> pause();

  /// Starts the camera again (on Android this asks for a denied permission again).
  Future<void> resume();

  Future<void> toggleTorch();

  /// The raw text of the first QR code in the picture at [path], or null.
  /// Throws where reading pictures is unsupported (the iOS Simulator).
  Future<String?> scanImage(String path);

  Future<void> dispose();
}

class MobileCardScanner implements CardScanner {
  /// Started by the screen rather than the preview widget, so that every
  /// camera call goes through [_queue].
  final _controller = MobileScannerController(autoStart: false, formats: const [BarcodeFormat.qrCode]);

  /// Camera calls run one after another. mobile_scanner skips a stop sent
  /// while the camera is still starting, which would leave the camera on
  /// after the scanner closes; queued, the final stop waits for the start.
  Future<void> _last = Future.value();

  Future<void> _queue(Future<void> Function() call) {
    final run = _last.then((_) => call());
    _last = run.catchError((Object e) => debugPrint('Camera call failed: $e'));
    return run;
  }

  static String? _firstValue(BarcodeCapture? capture) {
    for (final barcode in capture?.barcodes ?? const <Barcode>[]) {
      if (barcode.rawValue case final String raw) return raw;
    }
    return null;
  }

  @override
  Stream<String> get codes => _controller.barcodes.map(_firstValue).where((v) => v != null).cast<String>();

  @override
  Widget buildPreview({
    required Widget overlay,
    required Widget Function(BuildContext context, CardScannerError error) errorBuilder,
  }) =>
      MobileScanner(
        controller: _controller,
        overlayBuilder: (context, constraints) => overlay,
        errorBuilder: (context, error) => errorBuilder(
          context,
          error.errorCode == MobileScannerErrorCode.permissionDenied
              ? CardScannerError.permissionDenied
              : CardScannerError.unavailable,
        ),
      );

  @override
  Future<void> start() => _queue(_controller.start);

  @override
  Future<void> pause() => _queue(_controller.pause);

  @override
  Future<void> resume() => _queue(_controller.start);

  @override
  Future<void> toggleTorch() => _queue(_controller.toggleTorch);

  @override
  Future<String?> scanImage(String path) async =>
      _firstValue(await _controller.analyzeImage(path, formats: const [BarcodeFormat.qrCode]));

  @override
  Future<void> dispose() => _queue(() async {
        await _controller.stop();
        await _controller.dispose();
      });
}

/// Makes the scanner for each scanner screen. Overridden in tests.
final cardScannerProvider = Provider<CardScanner Function()>((ref) => MobileCardScanner.new);
