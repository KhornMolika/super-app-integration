import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/app/router.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/core/update/force_update_gate.dart';
import 'package:mobile_super_app/core/widgets/offline_banner.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/auth/presentation/login_screen.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/l10n/app_localizations.dart';

import 'support/fake_adapter.dart';
import 'support/fake_tnc_store.dart';
import 'support/l10n.dart';

/// Signing in cancels a pending account deletion (`account_restored`), and
/// Home then welcomes the user back once.

Future<ProviderContainer> _pump(WidgetTester tester, Widget home, FakeAdapter a) async {
  tester.view.physicalSize = const Size(400, 900);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(overrides: [
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(a),
    tncStoreProvider.overrideWithValue(InMemoryTncStore()),
  ]);
  addTearDown(c.dispose);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      home: home,
    ),
  ));
  await tester.pump();
  return c;
}

Future<void> _enterCredentialsAndTap(WidgetTester tester, String label) async {
  await tester.enterText(find.byType(TextFormField).first, 'a@b.co');
  await tester.enterText(find.byType(TextFormField).last, 'right-password');
  final b = find.widgetWithText(ElevatedButton, label);
  await tester.ensureVisible(b);
  await tester.tap(b);
}

Future<void> _signIn(WidgetTester tester) async {
  await _enterCredentialsAndTap(tester, 'Sign in');
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('account_restored: Home welcomes the user back once', (tester) async {
    final a = FakeAdapter((r) => FakeReply(200, {'items': [], 'total': 0, 'limit': 50, 'offset': 0}));
    final c = ProviderContainer(overrides: [
      tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
      httpAdapterProvider.overrideWithValue(a),
      tncStoreProvider.overrideWithValue(InMemoryTncStore()),
    ]);
    addTearDown(c.dispose);
    final session = c.read(sessionManagerProvider);
    session.markAccountRestored();
    await session.signIn(AuthSession.fromJson(sessionJson()));
    await tester.pumpWidget(UncontrolledProviderScope(
      container: c,
      child: const MaterialApp(locale: testLocale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates, home: HomeScreen()),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text(l10nEn.accountRestoredNotice), findsOneWidget);
    expect(session.consumeAccountRestored(), isFalse);
    await tester.pumpWidget(const SizedBox()); // stop the carousel timer
  });

  testWidgets('Home shows no welcome-back notice when the account was not restored', (tester) async {
    final a = FakeAdapter((r) => FakeReply(200, {'items': [], 'total': 0, 'limit': 50, 'offset': 0}));
    final c = ProviderContainer(overrides: [
      tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
      httpAdapterProvider.overrideWithValue(a),
      tncStoreProvider.overrideWithValue(InMemoryTncStore()),
    ]);
    addTearDown(c.dispose);
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
    await tester.pumpWidget(UncontrolledProviderScope(
      container: c,
      child: const MaterialApp(locale: testLocale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates, home: HomeScreen()),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text(l10nEn.accountRestoredNotice), findsNothing);
    expect(find.byType(SnackBar), findsNothing);
    await tester.pumpWidget(const SizedBox()); // stop the carousel timer
  });

  group('sign-in with a restored account', () {
    testWidgets('the login flags the restored account for Home', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, {...sessionJson(), 'account_restored': true}));
      final c = await _pump(tester, const LoginScreen(), a);
      await _signIn(tester);
      final session = c.read(sessionManagerProvider);
      expect(session.status, SessionStatus.signedIn);
      expect(session.consumeAccountRestored(), isTrue);
      expect(session.consumeAccountRestored(), isFalse);
    });

    testWidgets('an ordinary sign-in does not flag it', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, sessionJson()));
      final c = await _pump(tester, const LoginScreen(), a);
      await _signIn(tester);
      expect(c.read(sessionManagerProvider).consumeAccountRestored(), isFalse);
    });
  });

  group('through the real gate (AppRoot under the app router)', () {
    /// The app as production composes it (`MyApp`): `routerProvider`'s go_router
    /// hosts `AppRoot`, with the offline banner and update gate in the builder.
    /// Only the theme is left out (it fetches fonts) and the platform services
    /// are faked.
    Future<ProviderContainer> pumpApp(
      WidgetTester tester,
      FakeAdapter a, {
      Locale locale = testLocale,
      Size size = const Size(400, 900),
      double textScale = 1.0,
    }) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(overrides: [
        tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
        httpAdapterProvider.overrideWithValue(a),
        appVersionProvider.overrideWith((ref) async => const AppVersion('1.0.0', '1')),
      ]);
      addTearDown(c.dispose);
      await tester.pumpWidget(UncontrolledProviderScope(
        container: c,
        child: MaterialApp.router(
          locale: locale,
          supportedLocales: l10nLocales,
          localizationsDelegates: l10nDelegates,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
            child: OfflineBanner(child: ForceUpdateGate(child: child!)),
          ),
          routerConfig: c.read(routerProvider),
        ),
      ));
      // Past the splash (AppRoot's 1.5 s minimum) and the session restore.
      for (var i = 0; i < 40; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
      return c;
    }

    /// Signs in, then lets the gate swap to Home and the snackbar animation run
    /// (Home's carousel never settles).
    Future<void> signIn(WidgetTester tester, AppLocalizations l) async {
      await _enterCredentialsAndTap(tester, l.loginButton);
      for (var i = 0; i < 30; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
    }

    FakeAdapter backend() => FakeAdapter((r) => switch (r.path) {
          '/mobile/auth/login' => FakeReply(200, {...sessionJson(), 'account_restored': true}),
          '/mobile/mini-apps' => FakeReply(200, {'items': [], 'total': 0, 'limit': 50, 'offset': 0}),
          _ => FakeReply(503, {}),
        });

    testWidgets('signing in lands on Home and welcomes the user back once', (tester) async {
      final c = await pumpApp(tester, backend());
      expect(find.byType(LoginScreen), findsOneWidget);

      await signIn(tester, l10nEn);

      expect(c.read(sessionManagerProvider).status, SessionStatus.signedIn);
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.byType(LoginScreen), findsNothing);
      expect(find.text(l10nEn.accountRestoredNotice), findsOneWidget);
      expect(c.read(sessionManagerProvider).consumeAccountRestored(), isFalse);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox()); // stop the carousel timer
    });

    testWidgets('the same at 360 dp, scale 1.3, in Khmer', (tester) async {
      final c = await pumpApp(tester, backend(),
          locale: const Locale('km'), size: const Size(360, 720), textScale: 1.3);
      await signIn(tester, l10nKm);

      expect(c.read(sessionManagerProvider).status, SessionStatus.signedIn);
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.text(l10nKm.accountRestoredNotice), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    });
  });
}
