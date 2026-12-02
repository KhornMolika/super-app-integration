import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../capability_bridge.dart';

/// `scan_qr_code`: opens a full-screen scanner and returns the first code.
/// Returns `{ value, format }`.
class ScanQrCodeHandler extends CapabilityHandler {
  @override
  String get key => 'scan_qr_code';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) async {
    final context = ctx.buildContext;
    if (context == null || !context.mounted) {
      throw const BridgeException(BridgeErrorCode.unavailable, 'The scanner cannot be shown right now.');
    }
    final result = await Navigator.of(context).push<Barcode>(
      MaterialPageRoute(fullscreenDialog: true, builder: (_) => const _ScannerPage()),
    );
    if (result == null || (result.rawValue ?? '').isEmpty) {
      throw const BridgeException(BridgeErrorCode.cancelled, 'No code was scanned.');
    }
    return {'value': result.rawValue, 'format': result.format.name};
  }
}

class _ScannerPage extends StatefulWidget {
  const _ScannerPage();

  @override
  State<_ScannerPage> createState() => _ScannerPageState();
}

class _ScannerPageState extends State<_ScannerPage> {
  bool _done = false;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: const Text('Scan a code'),
      ),
      body: MobileScanner(
        onDetect: (capture) {
          if (_done) return;
          final code = capture.barcodes.where((b) => (b.rawValue ?? '').isNotEmpty).firstOrNull;
          if (code == null) return;
          _done = true;
          Navigator.of(context).pop(code);
        },
        errorBuilder: (context, error) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(
              error.errorCode == MobileScannerErrorCode.permissionDenied
                  ? 'Camera access is needed to scan codes. Allow it in Settings.'
                  : 'The camera could not be started.',
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white),
            ),
          ),
        ),
      ),
    );
  }
}
