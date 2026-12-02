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
import 'package:mobile_super_app/features/cards/platform/card_scanner.dart';
import 'package:mobile_super_app/features/cards/presentation/card_scanner_screen.dart';
import 'package:mobile_super_app/features/cards/presentation/card_screen.dart';
import 'package:mobile_super_app/features/cards/presentation/cards_tab.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';

import 'support/card_fakes.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';

class _Harness {
  _Harness(this.container);
  final ProviderContainer container;
  int accountTaps = 0;
  List<String> get wallet => [for (final w in container.read(cardWalletProvider)) w.card.number];
}

Future<_Harness> _pump(
  WidgetTester tester, {
  List<IdCard> cards = const [],
  Locale locale = testLocale,
  Size size = const Size(400, 900),
  double textScale = 1.0,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(overrides: [
    keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore()),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
    cardScannerProvider.overrideWithValue(FakeCardScanner.new),
    cardImageExporterProvider.overrideWithValue(FakeCardImageExporter()),
  ]);
  addTearDown(c.dispose);
  final h = _Harness(c);
  for (final card in cards) {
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
        GoRoute(path: '/', builder: (_, _) => Scaffold(body: CardsTab(onOpenAccount: () => h.accountTaps++))),
        ...cardRoutes,
      ]),
    ),
  ));
  await tester.pumpAndSettle();
  return h;
}

Finder _entry(IdCard card) => find.byKey(ValueKey('cardEntry:${card.number}'));

void main() {
  testWidgets('empty: the invitation, and its button opens the scanner', (tester) async {
    await _pump(tester);
    expect(find.byType(FsaSliverAppBar), findsOneWidget);
    expect(find.text(l10nEn.cardsEmpty), findsOneWidget);
    await tester.tap(find.text(l10nEn.cardsScanToAdd));
    await tester.pumpAndSettle();
    expect(find.byType(CardScannerScreen), findsOneWidget);
  });

  testWidgets('cards are listed newest first, each with holder and type', (tester) async {
    await _pump(tester, cards: const [testCard, otherCard]);
    expect(find.text(l10nEn.cardsEmpty), findsNothing);
    expect(find.text(l10nEn.cardsHeading), findsOneWidget);
    expect(tester.getTopLeft(_entry(otherCard)).dy, lessThan(tester.getTopLeft(_entry(testCard)).dy));
    expect(find.text(testCard.holderName), findsOneWidget);
    expect(find.text(otherCard.holderName), findsOneWidget);
  });

  testWidgets('tapping a card opens its card screen', (tester) async {
    await _pump(tester, cards: const [testCard, otherCard]);
    await tester.tap(find.text(otherCard.holderName));
    await tester.pumpAndSettle();
    expect(tester.widget<CardScreen>(find.byType(CardScreen)).number, otherCard.number);
  });

  testWidgets('Add card opens the scanner', (tester) async {
    await _pump(tester, cards: const [testCard]);
    await tester.tap(find.text(l10nEn.cardsAdd));
    await tester.pumpAndSettle();
    expect(find.byType(CardScannerScreen), findsOneWidget);
  });

  testWidgets('a lost card shows the ribbon in the list', (tester) async {
    final h = await _pump(tester, cards: const [testCard]);
    await h.container.read(cardWalletProvider.notifier).reportLost(testCard.number);
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardsReportedLost), findsOneWidget);
  });

  testWidgets('Remove from the menu asks first; Cancel keeps the card', (tester) async {
    final h = await _pump(tester, cards: const [testCard, otherCard]);
    Future<void> openRemove() async {
      await tester.tap(find.descendant(of: _entry(testCard), matching: find.byTooltip(l10nEn.cardsMoreTooltip)));
      await tester.pumpAndSettle();
      await tester.tap(find.text(l10nEn.cardsRemove));
      await tester.pumpAndSettle();
      expect(find.text(l10nEn.cardsRemoveTitle), findsOneWidget);
    }

    await openRemove();
    await tester.tap(find.text(l10nEn.commonCancel));
    await tester.pumpAndSettle();
    expect(h.wallet, [otherCard.number, testCard.number]);

    await openRemove();
    await tester.tap(find.text(l10nEn.cardsRemoveConfirm));
    await tester.pumpAndSettle();
    expect(h.wallet, [otherCard.number]);
    expect(_entry(testCard), findsNothing);
    expect(find.widgetWithText(SnackBar, l10nEn.cardsRemoved), findsOneWidget);
  });

  testWidgets('a long press also offers Remove', (tester) async {
    await _pump(tester, cards: const [testCard]);
    await tester.longPress(find.text(testCard.holderName));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardsRemoveTitle), findsOneWidget);
  });

  testWidgets('removing the last card shows the invitation again', (tester) async {
    final h = await _pump(tester, cards: const [testCard]);
    await h.container.read(cardWalletProvider.notifier).remove(testCard.number);
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardsEmpty), findsOneWidget);
  });

  testWidgets('the header person button opens the Account tab', (tester) async {
    final h = await _pump(tester);
    await tester.tap(find.byTooltip(l10nEn.homeAccountTooltip));
    expect(h.accountTaps, 1);
  });

  testWidgets('every tappable element has a label for screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, cards: const [testCard]);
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
    testWidgets('Khmer, 360 dp, text scale $scale: empty and listed tabs do not overflow', (tester) async {
      await _pump(tester, locale: const Locale('km'), size: const Size(360, 780), textScale: scale);
      expect(find.text(l10nKm.cardsEmpty), findsOneWidget);
      expect(tester.takeException(), isNull);
      await _pump(tester,
          cards: const [testCard, otherCard], locale: const Locale('km'), size: const Size(360, 780), textScale: scale);
      expect(find.text(l10nKm.cardsHeading), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
