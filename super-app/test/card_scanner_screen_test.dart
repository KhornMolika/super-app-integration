import 'dart:async';
import 'dart:ui' show SemanticsAction;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/cards/card_routes.dart';
import 'package:mobile_super_app/features/cards/card_wallet.dart';
import 'package:mobile_super_app/features/cards/data/card_repository.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';
import 'package:mobile_super_app/features/cards/platform/card_image_exporter.dart';
import 'package:mobile_super_app/features/cards/platform/card_photo_picker.dart';
import 'package:mobile_super_app/features/cards/platform/card_scanner.dart';
import 'package:mobile_super_app/features/cards/presentation/card_scanner_screen.dart';
import 'package:mobile_super_app/features/cards/presentation/card_screen.dart';

import 'support/account_harness.dart' show FakeExternalLauncher;
import 'support/card_fakes.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';

class _SlowRepository extends CardRepository {
  _SlowRepository() : super(const [testCard]);
  final gate = Completer<void>();

  @override
  Future<IdCard?> lookup(String scanned) async {
    await gate.future;
    return super.lookup(scanned);
  }
}

class _Harness {
  _Harness(this.container, this.scanner, this.picker, this.launcher);
  final ProviderContainer container;
  final FakeCardScanner scanner;
  final FakeCardPhotoPicker picker;
  final FakeExternalLauncher launcher;
  List<String> get wallet => [for (final w in container.read(cardWalletProvider)) w.card.number];
}

Future<_Harness> _pump(
  WidgetTester tester, {
  CardRepository repository = const CardRepository([testCard, otherCard]),
  List<IdCard> wallet = const [],
  CardScannerError? cameraError,
  Locale locale = testLocale,
  Size size = const Size(400, 900),
  double textScale = 1.0,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final scanner = FakeCardScanner()..error = cameraError;
  final picker = FakeCardPhotoPicker();
  final launcher = FakeExternalLauncher();
  final c = ProviderContainer(overrides: [
    keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore()),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
    cardRepositoryProvider.overrideWithValue(repository),
    cardScannerProvider.overrideWithValue(() => scanner),
    cardPhotoPickerProvider.overrideWithValue(picker),
    cardImageExporterProvider.overrideWithValue(FakeCardImageExporter()),
    externalLauncherProvider.overrideWithValue(launcher),
  ]);
  addTearDown(c.dispose);
  for (final card in wallet) {
    await c.read(cardWalletProvider.notifier).add(card);
  }
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp.router(
      locale: locale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      routerConfig: GoRouter(routes: [
        GoRoute(
          path: '/',
          builder: (context, _) => Scaffold(
            body: Center(child: TextButton(onPressed: () => context.push(CardRoutes.scan), child: const Text('open'))),
          ),
        ),
        ...cardRoutes,
      ]),
    ),
  ));
  await tester.pumpAndSettle();
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  return _Harness(c, scanner, picker, launcher);
}

void main() {
  testWidgets('a new card: preview, Add, then its card screen; Back returns home', (tester) async {
    final h = await _pump(tester);
    expect(find.byKey(const ValueKey('fakeCameraPreview')), findsOneWidget);
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardPreviewTitle), findsOneWidget);
    expect(find.text(testCard.holderName), findsOneWidget);
    await tester.tap(find.text(l10nEn.cardsAdd));
    await tester.pumpAndSettle();
    expect(h.wallet, [testCard.number]);
    expect(find.byType(CardScreen), findsOneWidget);
    expect(find.byType(CardScannerScreen), findsNothing);
    expect(find.widgetWithText(SnackBar, l10nEn.cardAdded), findsOneWidget);
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('open'), findsOneWidget);
  });

  testWidgets('Cancel keeps scanning and adds nothing', (tester) async {
    final h = await _pump(tester);
    h.scanner.emit(testCard.number);
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10nEn.commonCancel));
    await tester.pumpAndSettle();
    expect(h.wallet, isEmpty);
    expect(find.byType(CardScannerScreen), findsOneWidget);
    expect(h.scanner.events, ['start', 'pause', 'resume']);
  });

  testWidgets('a code read many times opens one sheet', (tester) async {
    final h = await _pump(tester);
    for (var i = 0; i < 3; i++) {
      h.scanner.emit('FSACARD:${testCard.number}');
    }
    await tester.pumpAndSettle();
    h.scanner.emit('FSACARD:${testCard.number}'); // still in view under the sheet
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardPreviewTitle), findsOneWidget);
    expect(h.scanner.events, ['start', 'pause']);
  });

  testWidgets('after Cancel, the same code still in view does not reopen the sheet', (tester) async {
    final h = await _pump(tester);
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10nEn.commonCancel));
    await tester.pumpAndSettle();
    // The camera keeps reading the card while it stays in view.
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pumpAndSettle();
    await tester.pump(const Duration(milliseconds: 1500));
    h.scanner.emit('FSACARD:${testCard.number}'); // still in view: stays ignored
    await tester.pump(const Duration(milliseconds: 1500));
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardPreviewTitle), findsNothing);
    expect(h.scanner.events, ['start', 'pause', 'resume']);
  });

  testWidgets('a code that is not a card is handled once while it stays in view', (tester) async {
    final h = await _pump(tester);
    for (var i = 0; i < 3; i++) {
      h.scanner.emit('https://example.com/');
      await tester.pumpAndSettle();
    }
    expect(h.scanner.events, ['start', 'pause', 'resume']);
  });

  testWidgets('a code out of view for 2 s is handled again', (tester) async {
    final h = await _pump(tester);
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10nEn.commonCancel));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 3));
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardPreviewTitle), findsOneWidget);
  });

  testWidgets('a photo or typed code is handled even if the camera just ignored it', (tester) async {
    final h = await _pump(tester);
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10nEn.commonCancel));
    await tester.pumpAndSettle();
    h.picker.path = '/tmp/card.png';
    h.scanner.imageCode = 'FSACARD:${testCard.number}';
    await tester.tap(find.text(l10nEn.cardScanFromPhoto));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardPreviewTitle), findsOneWidget);
  });

  testWidgets('a card already in the wallet opens it', (tester) async {
    final h = await _pump(tester, wallet: const [testCard]);
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardPreviewTitle), findsNothing);
    expect(find.widgetWithText(SnackBar, l10nEn.cardScanAlreadyAdded), findsOneWidget);
    expect(find.byType(CardScreen), findsOneWidget);
    expect(h.wallet, [testCard.number]);
  });

  testWidgets('a code that is not an FSA card says so and keeps scanning', (tester) async {
    final h = await _pump(tester);
    h.scanner.emit('https://example.com/');
    await tester.pumpAndSettle();
    expect(find.widgetWithText(SnackBar, l10nEn.cardScanNotFsa), findsOneWidget);
    expect(find.byType(CardScannerScreen), findsOneWidget);
    expect(h.scanner.events, ['start', 'pause', 'resume']);
  });

  testWidgets('From photo reads the QR in the picked picture', (tester) async {
    final h = await _pump(tester);
    h.picker.path = '/tmp/card.png';
    h.scanner.imageCode = 'FSACARD:${otherCard.number}';
    await tester.tap(find.text(l10nEn.cardScanFromPhoto));
    await tester.pumpAndSettle();
    expect(h.scanner.events, contains('scanImage /tmp/card.png'));
    expect(find.text(otherCard.holderName), findsOneWidget);
  });

  testWidgets('From photo without a QR, or a failed read, says no QR was found', (tester) async {
    final h = await _pump(tester);
    h.picker.path = '/tmp/cat.png';
    await tester.tap(find.text(l10nEn.cardScanFromPhoto));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(SnackBar, l10nEn.cardScanNoQr), findsOneWidget);
    h.scanner.imageError = UnsupportedError('Simulator');
    await tester.tap(find.text(l10nEn.cardScanFromPhoto));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(SnackBar, l10nEn.cardScanNoQr), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('cancelling the photo picker does nothing', (tester) async {
    final h = await _pump(tester);
    await tester.tap(find.text(l10nEn.cardScanFromPhoto));
    await tester.pumpAndSettle();
    expect(h.scanner.events, ['start']);
    expect(find.byType(SnackBar), findsNothing);
  });

  testWidgets('camera denied on Android: the message and Retry', (tester) async {
    final h = await _pump(tester, cameraError: CardScannerError.permissionDenied);
    expect(find.text(l10nEn.cardScanPermissionDenied), findsOneWidget);
    expect(find.text(l10nEn.cardScanOpenSettings), findsNothing);
    await tester.tap(find.text(l10nEn.commonRetry));
    await tester.pump();
    expect(h.scanner.events, ['start', 'resume']);
    expect(find.text(l10nEn.cardScanFromPhoto), findsOneWidget);
  });

  testWidgets('camera denied on iOS: Open Settings opens the app settings', (tester) async {
    final h = await _pump(tester, cameraError: CardScannerError.permissionDenied);
    await tester.tap(find.text(l10nEn.cardScanOpenSettings));
    await tester.pump();
    expect(h.launcher.opened, [Uri.parse('app-settings:')]);
  }, variant: TargetPlatformVariant.only(TargetPlatform.iOS));

  testWidgets('another camera failure says the camera could not start', (tester) async {
    await _pump(tester, cameraError: CardScannerError.unavailable);
    expect(find.text(l10nEn.cardScanCameraError), findsOneWidget);
    expect(find.text(l10nEn.commonRetry), findsOneWidget);
  });

  testWidgets('leaving during a lookup is safe', (tester) async {
    final repo = _SlowRepository();
    final h = await _pump(tester, repository: repo);
    h.scanner.emit('FSACARD:${testCard.number}');
    await tester.pump();
    await tester.tap(find.byType(CloseButton));
    await tester.pumpAndSettle();
    expect(find.byType(CardScannerScreen), findsNothing);
    repo.gate.complete();
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(h.scanner.events, ['start', 'pause', 'dispose']);
    expect(h.wallet, isEmpty);
  });

  testWidgets('the flashlight button toggles the torch', (tester) async {
    final h = await _pump(tester);
    await tester.tap(find.byTooltip(l10nEn.cardScanTorch));
    await tester.pump();
    expect(h.scanner.events, ['start', 'torch']);
  });

  testWidgets('debug builds can type a code (for the Simulator)', (tester) async {
    expect(kDebugMode, isTrue);
    await _pump(tester);
    await tester.tap(find.text('Enter code (debug)'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'FSACARD:${testCard.number}');
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardPreviewTitle), findsOneWidget);
  });

  testWidgets('every tappable element has a label for screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
    expect(
      find.semantics.byPredicate((n) {
        final data = n.getSemanticsData();
        return data.hasAction(SemanticsAction.tap) && data.label.isEmpty && data.tooltip.isEmpty;
      }),
      findsNothing,
    );
    handle.dispose();
  });

  for (final scale in [1.0, 2.0]) {
    testWidgets('Khmer, 360 dp, text scale $scale: scanner and preview do not overflow', (tester) async {
      final h = await _pump(tester, locale: const Locale('km'), size: const Size(360, 780), textScale: scale);
      expect(tester.takeException(), isNull);
      h.scanner.emit('FSACARD:${testCard.number}');
      await tester.pumpAndSettle();
      expect(find.text(l10nKm.cardPreviewTitle), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
