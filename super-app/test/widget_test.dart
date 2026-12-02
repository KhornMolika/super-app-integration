// Smoke test: the whole app boots into the splash, restores an empty session
// and lands on the login screen. (Replaces the stale counter template.)

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/main.dart';

import 'support/fake_adapter.dart';

void main() {
  testWidgets('App boots: splash, then Login when signed out', (tester) async {
    GoogleFonts.config.allowRuntimeFetching = false;
    tester.view.physicalSize = const Size(400, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(ProviderScope(
      overrides: [
        tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
        httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(503, {}))),
        keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore({'pref.locale': 'en'})),
        appVersionProvider.overrideWith((ref) async => const AppVersion('1.0.0', '1')),
      ],
      child: const MyApp(),
    ));
    expect(find.text('FSA'), findsOneWidget); // splash
    await tester.pump(const Duration(seconds: 2));
    await tester.pump();
    expect(find.text('Sign in'), findsWidgets);
    expect(find.widgetWithText(ElevatedButton, 'Sign in'), findsOneWidget);
  });
}
