import 'dart:async';
import 'dart:ui' show SemanticsAction;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/cards/card_routes.dart';
import 'package:mobile_super_app/features/cards/card_wallet.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';
import 'package:mobile_super_app/features/cards/platform/card_image_exporter.dart';

import 'support/card_fakes.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';

typedef _Harness = ({ProviderContainer container, FakeCardImageExporter exporter});

Future<_Harness> _pump(
  WidgetTester tester, {
  List<IdCard> wallet = const [testCard],
  String number = 'FSA-TEST-0001',
  Locale locale = testLocale,
  Size size = const Size(400, 900),
  double textScale = 1.0,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final exporter = FakeCardImageExporter();
  final c = ProviderContainer(overrides: [
    keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore()),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
    cardImageExporterProvider.overrideWithValue(exporter),
  ]);
  addTearDown(c.dispose);
  for (final card in wallet.reversed) {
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
      routerConfig: GoRouter(initialLocation: CardRoutes.card(number), routes: [
        GoRoute(path: '/', builder: (_, _) => const Scaffold(body: Text('home'))),
        ...cardRoutes,
      ]),
    ),
  ));
  await tester.pumpAndSettle();
  return (container: c, exporter: exporter);
}

final _flip = find.byKey(const ValueKey('cardFlip'));

Future<void> _turn(WidgetTester tester) async {
  await tester.tap(_flip);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('the header shows the card type; tapping the card shows its back', (tester) async {
    await _pump(tester);
    expect(find.text(testCard.type), findsOneWidget);
    expect(tester.getSize(find.byKey(const ValueKey('cardDotFront'))).width, 20);
    await _turn(tester);
    expect(tester.getSize(find.byKey(const ValueKey('cardDotBack'))).width, 20);
  });

  testWidgets('the card is labelled with its type, holder and side', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
    expect(find.semantics.byLabel('Electronic staff card, SOK SATYA, front'), findsOneWidget);
    await _turn(tester);
    expect(find.semantics.byLabel('Electronic staff card, SOK SATYA, back'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('Report lost asks first, then marks the card and disables the button', (tester) async {
    final h = await _pump(tester);
    await tester.tap(find.text(l10nEn.cardReportLost));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardReportLostTitle), findsOneWidget);
    await tester.tap(find.text(l10nEn.commonCancel));
    await tester.pumpAndSettle();
    expect(h.container.read(cardWalletProvider).single.isLost, isFalse);

    await tester.tap(find.text(l10nEn.cardReportLost));
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10nEn.cardReportLostConfirm));
    await tester.pumpAndSettle();
    expect(h.container.read(cardWalletProvider).single.isLost, isTrue);
    expect(find.widgetWithText(SnackBar, l10nEn.cardMarkedLost), findsOneWidget);
    expect(find.text(l10nEn.cardsReportedLost), findsOneWidget); // ribbon
    expect(find.text(l10nEn.cardReportLost), findsNothing);
    await tester.tap(find.text(l10nEn.cardLostReported));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardReportLostTitle), findsNothing);
  });

  testWidgets('Share and Download use the side showing', (tester) async {
    final h = await _pump(tester);
    await tester.tap(find.text(l10nEn.cardShare));
    await tester.pumpAndSettle();
    await _turn(tester);
    await tester.tap(find.text(l10nEn.cardDownload));
    await tester.pumpAndSettle();
    expect(h.exporter.calls, [
      'share assets/cards/sample-front.png FSA-TEST-0001-front.png',
      'save assets/cards/sample-back.png FSA-TEST-0001-back.png',
    ]);
    expect(find.widgetWithText(SnackBar, l10nEn.cardSaved), findsOneWidget);
  });

  testWidgets('a failed save or share says so', (tester) async {
    final h = await _pump(tester);
    h.exporter.error = StateError('denied');
    await tester.tap(find.text(l10nEn.cardDownload));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(SnackBar, l10nEn.cardSaveFailed), findsOneWidget);
    await tester.tap(find.text(l10nEn.cardShare));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(SnackBar, l10nEn.cardShareFailed), findsOneWidget);
  });

  testWidgets('one export at a time', (tester) async {
    final h = await _pump(tester);
    h.exporter.gate = Completer<void>();
    await tester.tap(find.text(l10nEn.cardDownload));
    await tester.pump();
    await tester.tap(find.text(l10nEn.cardDownload));
    await tester.tap(find.text(l10nEn.cardShare));
    await tester.pump();
    expect(h.exporter.calls, hasLength(1));
    h.exporter.gate!.complete();
    await tester.pumpAndSettle();
    expect(find.widgetWithText(SnackBar, l10nEn.cardSaved), findsOneWidget);
    await tester.tap(find.text(l10nEn.cardShare));
    await tester.pumpAndSettle();
    expect(h.exporter.calls, hasLength(2));
  });

  testWidgets('an unknown or removed card says it is not in the wallet', (tester) async {
    await _pump(tester, number: 'FSA-NOPE-0000');
    expect(find.text(l10nEn.cardNotInWallet), findsOneWidget);
    expect(find.text(l10nEn.cardScreenTitle), findsOneWidget);

    final h = await _pump(tester);
    await h.container.read(cardWalletProvider.notifier).remove(testCard.number);
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardNotInWallet), findsOneWidget);
    expect(tester.takeException(), isNull);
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
    testWidgets('Khmer, 360 dp, text scale $scale: no overflow, lost card included', (tester) async {
      final h = await _pump(tester, locale: const Locale('km'), size: const Size(360, 780), textScale: scale);
      await h.container.read(cardWalletProvider.notifier).reportLost(testCard.number);
      await tester.pumpAndSettle();
      expect(find.text(testCard.typeKm), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
