import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/app_root.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/core/update/force_update_gate.dart';
import 'package:mobile_super_app/core/update/remote_config_controller.dart';

import 'support/fake_adapter.dart';
import 'support/l10n.dart';

class RecordingLauncher implements ExternalLauncher {
  final opened = <Uri>[];
  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return true;
  }
}

Map<String, Object?> _cfgMap(String min, String latest, {String? message}) => {
      'android': {'minVersion': min, 'latestVersion': latest, 'storeUrl': 'https://play.google.com/store/apps/details?id=x'},
      'ios': {'minVersion': '0.0.0', 'latestVersion': '0.0.0'},
      'updateMessage': {'en': message, 'km': null},
      'legal': {},
    };

String _cfg(String min, String latest, {String? message}) =>
    jsonEncode(_cfgMap(min, latest, message: message));

/// Pumps the app the way production composes it: the [ForceUpdateGate] sits in
/// the MaterialApp builder, above the navigator that hosts [AppRoot].
Future<(InMemoryKeyValueStore, RecordingLauncher)> _pumpRoot(
  WidgetTester tester, {
  required String config,
  InMemoryKeyValueStore? kv,
  FakeAdapter? adapter,
  double textScale = 1.0,
}) async {
  final store = kv ?? InMemoryKeyValueStore({AppPreferences.remoteConfigKey: config});
  final launcher = RecordingLauncher();
  await tester.pumpWidget(ProviderScope(
    overrides: [
      keyValueStoreProvider.overrideWithValue(store),
      tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
      httpAdapterProvider.overrideWithValue(adapter ?? FakeAdapter((r) => FakeReply(503, {}))),
      appVersionProvider.overrideWith((ref) async => const AppVersion('1.0.0', '1')),
      externalLauncherProvider.overrideWithValue(launcher),
    ],
    child: MaterialApp(
      locale: testLocale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: ForceUpdateGate(child: child!),
      ),
      home: const AppRoot(minSplash: Duration.zero),
    ),
  ));
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
  return (store, launcher);
}

// A variant (not setUp/tearDown) so the platform override is reset before the
// widget-test binding verifies that no foundation debug variable is left set.
final _android = TargetPlatformVariant.only(TargetPlatform.android);

void main() {
  testWidgets('below minVersion: blocking screen that opens the store', (tester) async {
    final (_, launcher) = await _pumpRoot(tester, config: _cfg('2.0.0', '2.0.0'));
    expect(find.text(l10nEn.forceUpdateTitle), findsOneWidget);
    expect(find.text(l10nEn.loginTitle), findsNothing);
    await tester.tap(find.text(l10nEn.forceUpdateButton));
    await tester.pump();
    expect(launcher.opened.single.host, 'play.google.com');
    final popScope = tester.widget<PopScope>(find.byType(PopScope).first);
    expect(popScope.canPop, isFalse);
  }, variant: _android);

  testWidgets('below latestVersion: dismissible prompt, remembered per version', (tester) async {
    final (kv, _) = await _pumpRoot(tester, config: _cfg('1.0.0', '1.1.0'));
    expect(find.text(l10nEn.updateAvailableTitle), findsOneWidget);
    await tester.tap(find.text(l10nEn.updateLater));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.updateAvailableTitle), findsNothing);
    expect(kv.getString(AppPreferences.dismissedUpdateKey), '1.1.0');
    expect(find.text(l10nEn.loginTitle), findsWidgets); // app continues

    await tester.pumpWidget(const SizedBox());
    await _pumpRoot(tester, config: _cfg('1.0.0', '1.1.0'), kv: kv);
    expect(find.text(l10nEn.updateAvailableTitle), findsNothing);
  }, variant: _android);

  testWidgets('up to date: no gate, no prompt', (tester) async {
    await _pumpRoot(tester, config: _cfg('1.0.0', '1.0.0'));
    expect(find.text(l10nEn.forceUpdateTitle), findsNothing);
    expect(find.text(l10nEn.updateAvailableTitle), findsNothing);
  }, variant: _android);

  testWidgets('a pushed route cannot hide the gate when the requirement turns required', (tester) async {
    var serverMin = '1.0.0'; // the app is 1.0.0: not blocked at first
    final adapter = FakeAdapter((r) => FakeReply(200, _cfgMap(serverMin, serverMin)));
    await _pumpRoot(tester, config: _cfg('1.0.0', '1.0.0'), adapter: adapter);
    expect(find.text(l10nEn.forceUpdateTitle), findsNothing);

    // Like a mini app opened with context.push: a route above AppRoot.
    Navigator.of(tester.element(find.byType(AppRoot))).push(
      MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('pushed page'))),
    );
    await tester.pumpAndSettle();
    expect(find.text('pushed page'), findsOneWidget);

    // A resume refresh now returns a minVersion above the installed build.
    serverMin = '2.0.0';
    final container = ProviderScope.containerOf(tester.element(find.byType(AppRoot, skipOffstage: false)));
    unawaited(container.read(remoteConfigProvider.notifier).refresh());
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }

    expect(find.text(l10nEn.forceUpdateTitle), findsOneWidget);
    expect(find.text('pushed page'), findsNothing);
  }, variant: _android);

  testWidgets('a long server message at 2x text scale scrolls and the button still opens the store',
      (tester) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final message = List.filled(40, 'Please update the app to keep using it.').join(' ');
    final (_, launcher) = await _pumpRoot(
      tester,
      config: _cfg('2.0.0', '2.0.0', message: message),
      textScale: 2.0,
    );

    expect(tester.takeException(), isNull); // no RenderFlex overflow
    expect(find.text(message), findsOneWidget);
    await tester.ensureVisible(find.text(l10nEn.forceUpdateButton));
    await tester.pump();
    await tester.tap(find.text(l10nEn.forceUpdateButton));
    await tester.pump();
    expect(launcher.opened.single.host, 'play.google.com');
  }, variant: _android);
}
