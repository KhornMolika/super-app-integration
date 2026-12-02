import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/features/splash/splash_screen.dart';

import 'support/l10n.dart';

const _duration = Duration(milliseconds: 800);

Widget _app({required bool ready}) => MaterialApp(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      home: SplashScreen(duration: _duration, ready: ready),
    );

double _value(WidgetTester tester) =>
    tester.widget<SplashProgressBar>(find.byType(SplashProgressBar)).value;

void main() {
  testWidgets('starts at 0% with the loading caption', (tester) async {
    await tester.pumpWidget(_app(ready: false));
    expect(_value(tester), 0);
    // Two-tone label: one copy over the track, one clipped to the fill.
    expect(find.text('0%'), findsNWidgets(2));
    expect(find.text(l10nEn.splashLoading), findsOneWidget);
  });

  testWidgets('reaches 100% by the minimum time when already ready', (tester) async {
    await tester.pumpWidget(_app(ready: true));
    await tester.pump(_duration ~/ 2);
    expect(_value(tester), inExclusiveRange(0, 1));
    await tester.pump(_duration);
    expect(_value(tester), 1);
    expect(find.text('100%'), findsNWidgets(2));
  });

  testWidgets('waits at 90% while not ready, then finishes when ready', (tester) async {
    await tester.pumpWidget(_app(ready: false));
    await tester.pump(_duration);
    expect(_value(tester), SplashScreen.holdAt);

    // The creep's ticker picks up within a frame or two.
    for (var i = 0; i < 3; i++) {
      await tester.pump(const Duration(milliseconds: 16));
    }
    await tester.pump(const Duration(seconds: 2));
    expect(_value(tester), greaterThan(SplashScreen.holdAt));
    expect(_value(tester), lessThan(0.99));

    await tester.pumpWidget(_app(ready: true));
    await tester.pump(const Duration(milliseconds: 250));
    expect(_value(tester), 1);
  });

  testWidgets('ready arriving mid-way retargets to 100% at the minimum time', (tester) async {
    await tester.pumpWidget(_app(ready: false));
    await tester.pump(_duration ~/ 4);
    final before = _value(tester);
    await tester.pumpWidget(_app(ready: true));
    await tester.pump(_duration ~/ 4);
    expect(_value(tester), greaterThan(before));
    await tester.pump(_duration);
    expect(_value(tester), 1);
  });
}
