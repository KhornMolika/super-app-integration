import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_dispatcher.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';

import 'support/account_harness.dart' show FakeExternalLauncher;
import 'support/fake_tnc_store.dart';
import 'support/l10n.dart';

const _ams = MiniAppSummary(
  id: '1',
  appId: 'miniapp_ams',
  name: 'AMS',
  integrationMethod: 'DEEP_LINK',
  integrationConfig: {'urlScheme': 'amsattendance://login'},
);

/// Pumps a button that opens [app] through the dispatcher (terms already
/// accepted) and returns the launcher the dispatcher will use.
Future<FakeExternalLauncher> _pump(WidgetTester tester, MiniAppSummary app) async {
  final launcher = FakeExternalLauncher();
  await tester.pumpWidget(ProviderScope(
    overrides: [
      tncStoreProvider.overrideWithValue(InMemoryTncStore({app.appId})),
      externalLauncherProvider.overrideWithValue(launcher),
    ],
    child: MaterialApp(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      home: Scaffold(
        body: Consumer(
          builder: (context, ref, _) => TextButton(
            onPressed: () => ref.read(miniAppDispatcherProvider).open(context, app),
            child: const Text('Open'),
          ),
        ),
      ),
    ),
  ));
  return launcher;
}

void main() {
  testWidgets('a DEEP_LINK app opens its urlScheme through the external launcher', (tester) async {
    final launcher = await _pump(tester, _ams);
    await tester.tap(find.text('Open'));
    await tester.pump();
    await tester.pump();
    expect(launcher.opened, [Uri.parse('amsattendance://login')]);
    expect(find.byType(SnackBar), findsNothing);
  });

  testWidgets('when the launcher cannot open it, a snackbar names the scheme', (tester) async {
    final launcher = await _pump(tester, _ams);
    launcher.result = false;
    await tester.tap(find.text('Open'));
    await tester.pump();
    await tester.pump();
    expect(launcher.opened, [Uri.parse('amsattendance://login')]);
    expect(find.text(l10nEn.miniAppExternalOpenFailed('amsattendance://login')), findsOneWidget);
  });

  testWidgets('a DEEP_LINK app without a scheme is not launched, and says so with its app id', (tester) async {
    final launcher = await _pump(
      tester,
      const MiniAppSummary(id: '1', appId: 'miniapp_ams', name: 'AMS', integrationMethod: 'DEEP_LINK'),
    );
    await tester.tap(find.text('Open'));
    await tester.pump();
    await tester.pump();
    expect(launcher.opened, isEmpty);
    expect(find.text(l10nEn.miniAppExternalOpenFailed('miniapp_ams')), findsOneWidget);
  });

  testWidgets("an app that is not launchable says until when and is never opened", (tester) async {
    const blocked = MiniAppSummary(
      id: "2",
      appId: "miniapp_nfc",
      name: "Tap Pay",
      integrationMethod: "DEEP_LINK",
      integrationConfig: {"urlScheme": "tappay://open"},
      launchable: false,
      availableFrom: "1.4.0",
    );
    final launcher = await _pump(tester, blocked);
    await tester.tap(find.text("Open"));
    await tester.pump();
    await tester.pump();
    expect(launcher.opened, isEmpty);
    expect(find.text(l10nEn.miniAppUnavailableUntil("1.4.0")), findsOneWidget);
    expect(find.text("Unavailable until Super App v1.4.0"), findsOneWidget);
  });

  testWidgets("with no known release it says a future release", (tester) async {
    const blocked = MiniAppSummary(
      id: "3",
      appId: "miniapp_x",
      name: "X",
      integrationMethod: "DEEP_LINK",
      integrationConfig: {"urlScheme": "x://open"},
      launchable: false,
    );
    final launcher = await _pump(tester, blocked);
    await tester.tap(find.text("Open"));
    await tester.pump();
    expect(launcher.opened, isEmpty);
    expect(find.text(l10nEn.miniAppUnavailableFuture), findsOneWidget);
  });
}
