import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/features/cards/card_routes.dart';
import 'package:mobile_super_app/features/cards/card_wallet.dart';
import 'package:mobile_super_app/features/cards/data/card_repository.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';
import 'package:mobile_super_app/features/cards/platform/card_photo_picker.dart';
import 'package:mobile_super_app/features/cards/platform/card_scanner.dart';
import 'package:mobile_super_app/features/cards/presentation/card_image.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// Scans the QR code on an FSA card (live, or in a picked photo), shows the
/// card for the user to confirm, adds it to the wallet and opens it.
class CardScannerScreen extends ConsumerStatefulWidget {
  const CardScannerScreen({super.key});

  @override
  ConsumerState<CardScannerScreen> createState() => _CardScannerScreenState();
}

class _CardScannerScreenState extends ConsumerState<CardScannerScreen> {
  late final CardScanner _scanner = ref.read(cardScannerProvider)();
  StreamSubscription<String>? _codes;

  /// A code is being handled (looked up, or its sheet is open); others wait.
  bool _handling = false;

  /// Navigating to the card screen: the camera stays off.
  bool _leaving = false;

  /// The camera keeps reading a code while it stays in view, so the last
  /// code the user cancelled (or that wasn't a card) is ignored until it has
  /// been out of view for [_ignoreFor]; otherwise Cancel would reopen the
  /// sheet at once and an unknown code would loop.
  static const _ignoreFor = Duration(seconds: 2);
  String? _ignoredCode;
  Timer? _ignoreTimer;

  @override
  void initState() {
    super.initState();
    _codes = _scanner.codes.listen((code) => _handle(code, fromCamera: true));
    unawaited(_startCamera());
  }

  Future<void> _startCamera() async {
    try {
      await _scanner.start();
    } catch (e) {
      debugPrint('Camera not started: $e');
    }
  }

  @override
  void dispose() {
    _ignoreTimer?.cancel();
    _codes?.cancel();
    _scanner.dispose();
    super.dispose();
  }

  void _say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  void _ignore(String code) {
    _ignoredCode = code;
    _ignoreTimer?.cancel();
    _ignoreTimer = Timer(_ignoreFor, () => _ignoredCode = null);
  }

  /// Handles one code at a time; the camera is paused meanwhile. A camera
  /// read of the ignored code only extends its ignore window; a photo or a
  /// typed code is always handled.
  Future<void> _handle(String code, {bool fromCamera = false}) async {
    if (_handling || _leaving) return;
    if (fromCamera && code == _ignoredCode) {
      _ignore(code);
      return;
    }
    _handling = true;
    try {
      await _scanner.pause();
      // The screen may have closed while the camera paused.
      if (!mounted) return;
      await _resolve(code);
    } finally {
      _handling = false;
      if (mounted && !_leaving) await _scanner.resume();
    }
  }

  Future<void> _resolve(String code) async {
    final l = context.l10n;
    final card = await ref.read(cardRepositoryProvider).lookup(code);
    if (!mounted) return;
    if (card == null) {
      _ignore(code);
      _say(l.cardScanNotFsa);
      return;
    }
    if (ref.read(cardWalletProvider).byNumber(card.number) != null) {
      _say(l.cardScanAlreadyAdded);
      _open(card);
      return;
    }
    final add = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.white,
      builder: (_) => _CardPreviewSheet(card: card),
    );
    if (!mounted) return;
    if (add != true) {
      _ignore(code);
      return;
    }
    await ref.read(cardWalletProvider.notifier).add(card);
    if (!mounted) return;
    _say(l.cardAdded);
    _open(card);
  }

  void _open(IdCard card) {
    _leaving = true;
    context.pushReplacement(CardRoutes.card(card.number));
  }

  Future<void> _fromPhoto() async {
    if (_handling || _leaving) return;
    final l = context.l10n;
    final path = await ref.read(cardPhotoPickerProvider).pickPath();
    if (path == null || !mounted) return;
    String? code;
    try {
      code = await _scanner.scanImage(path);
    } catch (e) {
      debugPrint('QR in photo not read: $e');
    }
    if (!mounted) return;
    if (code == null) {
      _say(l.cardScanNoQr);
      return;
    }
    await _handle(code);
  }

  Future<void> _toggleTorch() async {
    try {
      await _scanner.toggleTorch();
    } catch (e) {
      debugPrint('Torch not toggled: $e');
    }
  }

  Future<void> _retryCamera() async {
    try {
      await _scanner.resume();
    } catch (e) {
      debugPrint('Camera not restarted: $e');
    }
  }

  /// Debug builds only: type a code. The iOS Simulator has no camera, and
  /// mobile_scanner can't read photos there.
  Future<void> _enterCode() async {
    var typed = '';
    final code = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Enter code (debug)'),
        content: TextField(
          autofocus: true,
          onChanged: (v) => typed = v,
          decoration: const InputDecoration(hintText: 'FSACARD:FSA-STAFF-0001'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(context.l10n.commonCancel)),
          TextButton(onPressed: () => Navigator.of(context).pop(typed), child: const Text('OK')),
        ],
      ),
    );
    if (code != null && code.trim().isNotEmpty && mounted) await _handle(code);
  }

  Widget _cameraError(BuildContext context, CardScannerError error) {
    final l = context.l10n;
    final denied = error == CardScannerError.permissionDenied;
    final openSettings = denied && Theme.of(context).platform == TargetPlatform.iOS;
    return ColoredBox(
      color: Colors.black,
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.no_photography_outlined, color: Colors.white70, size: 40),
              const SizedBox(height: 12),
              Text(
                denied ? l.cardScanPermissionDenied : l.cardScanCameraError,
                textAlign: TextAlign.center,
                style: const TextStyle(color: Colors.white, fontSize: 15),
              ),
              const SizedBox(height: 16),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: HomeScreen.primaryGreen),
                onPressed: openSettings
                    ? () => ref.read(externalLauncherProvider).open(Uri.parse('app-settings:'))
                    : _retryCamera,
                child: Text(openSettings ? l.cardScanOpenSettings : l.commonRetry),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        centerTitle: true,
        leading: const CloseButton(),
        title: Text(
          l.cardScanTitle,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
        ),
        actions: [
          IconButton(tooltip: l.cardScanTorch, icon: const Icon(Icons.flashlight_on_outlined), onPressed: _toggleTorch),
        ],
      ),
      body: Column(
        children: [
          Expanded(child: _scanner.buildPreview(overlay: const _ScanFrame(), errorBuilder: _cameraError)),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l.cardScanHint,
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white, fontSize: 14),
                  ),
                  const SizedBox(height: 16),
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.white,
                      side: const BorderSide(color: Colors.white54),
                      minimumSize: const Size.fromHeight(48),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    onPressed: _fromPhoto,
                    icon: const Icon(Icons.photo_library_outlined),
                    label: Text(l.cardScanFromPhoto),
                  ),
                  if (kDebugMode)
                    TextButton(
                      style: TextButton.styleFrom(foregroundColor: Colors.white70),
                      onPressed: _enterCode,
                      child: const Text('Enter code (debug)'),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Rounded square guide over the middle of the camera preview.
class _ScanFrame extends StatelessWidget {
  const _ScanFrame();

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, constraints) {
        final side = math.min(constraints.maxWidth, constraints.maxHeight) * 0.65;
        return IgnorePointer(
          child: Center(
            child: Container(
              width: side,
              height: side,
              decoration: BoxDecoration(
                border: Border.all(color: Colors.white, width: 3),
                borderRadius: BorderRadius.circular(20),
              ),
            ),
          ),
        );
      });
}

/// The scanned card for the user to confirm: its front, holder and type,
/// with Cancel and Add card.
class _CardPreviewSheet extends StatelessWidget {
  const _CardPreviewSheet({required this.card});

  final IdCard card;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final locale = Localizations.localeOf(context);
    ButtonStyle style(Color background, Color foreground) => FilledButton.styleFrom(
          backgroundColor: background,
          foregroundColor: foreground,
          minimumSize: const Size.fromHeight(48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
        );
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(l.cardPreviewTitle, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
            ),
            const SizedBox(height: 16),
            Semantics(
              image: true,
              label: l.cardImageLabel(card.typeIn(locale), card.holderIn(locale), l.cardSideFront),
              child: CardImage(image: card.frontImage),
            ),
            const SizedBox(height: 12),
            Text(card.holderIn(locale), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
            const SizedBox(height: 2),
            Text(
              '${card.typeIn(locale)} · ${card.institutionIn(locale)}',
              style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
            ),
            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(
                  child: FilledButton(
                    style: style(const Color(0xFFE5E7EB), Colors.grey.shade700),
                    onPressed: () => Navigator.of(context).pop(false),
                    child: Text(l.commonCancel, textAlign: TextAlign.center),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: FilledButton(
                    style: style(HomeScreen.primaryGreen, Colors.white),
                    onPressed: () => Navigator.of(context).pop(true),
                    child: Text(l.cardsAdd, textAlign: TextAlign.center),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
