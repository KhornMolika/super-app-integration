import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';

import 'support/l10n.dart';

const _switchKey = Key('mock-token-switch');

Future<ProviderContainer> _pump(
  WidgetTester tester, {
  required bool? showMockTokenSwitch,
  double width = 360,
  double textScale = 1.0,
  MockTokenMode mode = MockTokenMode.real,
}) async {
  tester.view.physicalSize = Size(width, 720);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final c = ProviderContainer();
  addTearDown(c.dispose);
  c.read(mockTokenModeProvider.notifier).set(mode);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Scaffold(
        body: CustomScrollView(slivers: [
          FsaSliverAppBar(onAccount: () {}, showMockTokenSwitch: showMockTokenSwitch),
        ]),
      ),
    ),
  ));
  await tester.pump();
  return c;
}

void main() {
  testWidgets('shows the switch on "Real" and flips the token mode when tapped', (tester) async {
    final semantics = tester.ensureSemantics();
    // The framework checks for open semantics handles before tearDown callbacks run, so close it in `finally`.
    try {
      final c = await _pump(tester, showMockTokenSwitch: true);
      expect(find.byKey(_switchKey), findsOneWidget);
      expect(find.text('Token'), findsOneWidget);
      expect(find.text('Real'), findsOneWidget);
      expect(find.text('Invalid'), findsNothing);
      expect(tester.widget<Switch>(find.descendant(of: find.byKey(_switchKey), matching: find.byType(Switch))).value,
          isTrue);
      expect(find.bySemanticsLabel('Mini app token: real'), findsOneWidget);
      expect(find.byTooltip('Mini app token'), findsOneWidget);

      await tester.tap(find.descendant(of: find.byKey(_switchKey), matching: find.byType(Switch)));
      await tester.pump();

      expect(c.read(mockTokenModeProvider), MockTokenMode.invalid);
      expect(find.text('Invalid'), findsOneWidget);
      expect(find.text('Real'), findsNothing);
      expect(tester.widget<Switch>(find.descendant(of: find.byKey(_switchKey), matching: find.byType(Switch))).value,
          isFalse);
      expect(find.bySemanticsLabel('Mini app token: invalid'), findsOneWidget);

      await tester.tap(find.descendant(of: find.byKey(_switchKey), matching: find.byType(Switch)));
      await tester.pump();
      expect(c.read(mockTokenModeProvider), MockTokenMode.real);
      expect(find.text('Real'), findsOneWidget);
    } finally {
      semantics.dispose();
    }
  });

  testWidgets('reflects a mode set elsewhere', (tester) async {
    final c = await _pump(tester, showMockTokenSwitch: true);
    c.read(mockTokenModeProvider.notifier).set(MockTokenMode.invalid);
    await tester.pump();
    expect(find.text('Invalid'), findsOneWidget);
  });

  testWidgets('is absent when showMockTokenSwitch is false', (tester) async {
    await _pump(tester, showMockTokenSwitch: false);
    expect(find.byKey(_switchKey), findsNothing);
    expect(find.text('Token'), findsNothing);
    expect(find.byIcon(Icons.notifications_outlined), findsOneWidget);
  });

  testWidgets('keeps the logo and name when the switch is off', (tester) async {
    await _pump(tester, showMockTokenSwitch: false);
    expect(find.text('FSA SUPERAPP'), findsOneWidget);
  });

  testWidgets('defaults to shown in debug builds (tests run in debug mode)', (tester) async {
    await _pump(tester, showMockTokenSwitch: null);
    expect(find.byKey(_switchKey), findsOneWidget);
  });

  testWidgets('sits before the bell in the header actions', (tester) async {
    await _pump(tester, showMockTokenSwitch: true);
    final switchRight = tester.getTopRight(find.byKey(_switchKey)).dx;
    final bellLeft = tester.getTopLeft(find.byIcon(Icons.notifications_outlined)).dx;
    expect(switchRight, lessThan(bellLeft));
  });

  testWidgets('the control keeps its size and place when toggled', (tester) async {
    final c = await _pump(tester, showMockTokenSwitch: true);
    final validRect = tester.getRect(find.byKey(_switchKey));
    final validSwitch = tester.getRect(find.byType(Switch));
    c.read(mockTokenModeProvider.notifier).set(MockTokenMode.invalid);
    await tester.pump();
    expect(find.text('Invalid'), findsOneWidget);
    expect(tester.getRect(find.byKey(_switchKey)), validRect);
    expect(tester.getRect(find.byType(Switch)), validSwitch);
  });

  for (final mode in MockTokenMode.values) {
    for (final scale in [1.0, 1.3, 2.0]) {
      testWidgets('renders at 360 dp, ${mode.name}, text scale $scale, without overflow', (tester) async {
        await _pump(tester, showMockTokenSwitch: true, width: 360, textScale: scale, mode: mode);
        expect(tester.takeException(), isNull);
        expect(find.byKey(_switchKey), findsOneWidget);
        expect(find.text(mode == MockTokenMode.invalid ? 'Invalid' : 'Real'), findsOneWidget);
        expect(find.byIcon(Icons.notifications_outlined), findsOneWidget);
        expect(find.byIcon(Icons.person_outline), findsOneWidget);
        // The control and both header buttons stay inside the screen.
        final inside = [
          find.byKey(_switchKey),
          find.byIcon(Icons.notifications_outlined),
          find.byIcon(Icons.person_outline),
        ];
        for (final f in inside) {
          expect(tester.getRect(f).right, lessThanOrEqualTo(360));
          expect(tester.getRect(f).left, greaterThanOrEqualTo(0));
        }
      });
    }
  }

  testWidgets('renders at 320 dp, invalid, text scale 2.0, without overflow', (tester) async {
    await _pump(tester, showMockTokenSwitch: true, width: 320, textScale: 2.0, mode: MockTokenMode.invalid);
    expect(tester.takeException(), isNull);
    expect(find.byKey(_switchKey), findsOneWidget);
  });
}
