import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/app_root.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/app/router.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/core/update/force_update_gate.dart';
import 'package:mobile_super_app/core/widgets/offline_banner.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/account/presentation/change_password_screen.dart';
import 'package:mobile_super_app/features/account/presentation/personal_info_screen.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/auth/presentation/login_screen.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

import 'support/account_harness.dart' show profileJson;
import 'support/fake_adapter.dart';
import 'support/fake_tnc_store.dart';
import 'support/l10n.dart';

FakeAdapter _backend() => FakeAdapter((r) => switch (r.path) {
      '/mobile/mini-apps' => FakeReply(200, {'items': [], 'total': 0, 'limit': 50, 'offset': 0}),
      '/mobile/me' => FakeReply(200, profileJson()),
      _ => FakeReply(503, {}),
    });

Future<void> _frames(WidgetTester tester, [int n = 20]) async {
  for (var i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

/// The app as production composes it (`MyApp`): `routerProvider`'s go_router
/// hosts `AppRoot`, with the offline banner and update gate in the builder,
/// already signed in.
Future<ProviderContainer> _pumpSignedIn(
  WidgetTester tester,
  FakeAdapter a, {
  List<Override> overrides = const [],
  Map<String, Object?>? session,
}) async {
  tester.view.physicalSize = const Size(400, 900);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(overrides: [
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(a),
    tncStoreProvider.overrideWithValue(InMemoryTncStore()),
    appVersionProvider.overrideWith((ref) async => const AppVersion('1.0.0', '1')),
    ...overrides,
  ]);
  addTearDown(c.dispose);
  await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(session ?? sessionJson()));
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp.router(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      builder: (context, child) => OfflineBanner(child: ForceUpdateGate(child: child!)),
      routerConfig: c.read(routerProvider),
    ),
  ));
  // Past the splash (AppRoot's 1.5 s minimum) and the session restore.
  await _frames(tester, 40);
  if (session?['must_change_password'] != true) {
    expect(find.byType(HomeScreen), findsOneWidget);
  }
  return c;
}

/// Login with the "session expired" notice, nothing stacked above it, and the
/// router back at '/'.
void _expectExpiredLogin(WidgetTester tester, ProviderContainer c) {
  expect(c.read(sessionManagerProvider).status, SessionStatus.signedOut);
  expect(find.byType(LoginScreen), findsOneWidget);
  expect(find.text(l10nEn.loginNoticeExpired), findsOneWidget);
  expect(find.byType(HomeScreen, skipOffstage: false), findsNothing);
  expect(c.read(routerProvider).routerDelegate.currentConfiguration.uri.path, '/');
  expect(tester.takeException(), isNull);
}

void main() {
  testWidgets('a forced sign-out drops a pushed account page and shows the expired notice', (tester) async {
    final c = await _pumpSignedIn(tester, _backend());
    c.read(routerProvider).push(AccountRoutes.personalInfo);
    await _frames(tester);
    expect(find.byType(PersonalInfoScreen), findsOneWidget);

    unawaited(c.read(sessionManagerProvider).signOut(reason: SignOutReason.expired));
    await _frames(tester);

    expect(find.byType(PersonalInfoScreen, skipOffstage: false), findsNothing);
    _expectExpiredLogin(tester, c);
  });

  testWidgets('a forced sign-out closes a dialog and a bottom sheet open over Home', (tester) async {
    final c = await _pumpSignedIn(tester, _backend());
    final homeContext = tester.element(find.byType(HomeScreen));
    showModalBottomSheet<void>(context: homeContext, builder: (_) => const Text('a sheet'));
    await _frames(tester, 10);
    showDialog<void>(context: homeContext, builder: (_) => const AlertDialog(content: Text('a dialog')));
    await _frames(tester, 10);
    expect(find.text('a sheet'), findsOneWidget);
    expect(find.text('a dialog'), findsOneWidget);

    unawaited(c.read(sessionManagerProvider).signOut(reason: SignOutReason.expired));
    await _frames(tester);

    expect(find.text('a sheet', skipOffstage: false), findsNothing);
    expect(find.text('a dialog', skipOffstage: false), findsNothing);
    _expectExpiredLogin(tester, c);
  });

  testWidgets('a forced sign-out drops a screen pushed with Navigator above an account page', (tester) async {
    final c = await _pumpSignedIn(tester, _backend());
    c.read(routerProvider).push(AccountRoutes.changePassword);
    await _frames(tester);
    expect(find.byType(ChangePasswordScreen), findsOneWidget);
    // A pageless route: pushed with Navigator, not through go_router.
    Navigator.of(tester.element(find.byType(ChangePasswordScreen))).push(MaterialPageRoute<void>(
      builder: (_) => const Scaffold(body: Text('a pushed screen')),
    ));
    await _frames(tester);
    expect(find.text('a pushed screen'), findsOneWidget);

    unawaited(c.read(sessionManagerProvider).signOut(reason: SignOutReason.expired));
    await _frames(tester);

    expect(find.text('a pushed screen', skipOffstage: false), findsNothing);
    expect(find.byType(ChangePasswordScreen, skipOffstage: false), findsNothing);
    _expectExpiredLogin(tester, c);
  });

  group('deep links', () {
    testWidgets('offline: a mini-app link shows the offline message and looks nothing up', (tester) async {
      final links = StreamController<Uri>.broadcast();
      addTearDown(links.close);
      final a = _backend();
      final c = await _pumpSignedIn(tester, a, overrides: [appLinkStreamProvider.overrideWithValue(links.stream)]);
      final catalogCalls = a.count('/mobile/mini-apps');
      c.read(networkStatusProvider.notifier).report(online: false);

      links.add(Uri.parse('superapp://miniapp?id=app-1'));
      await _frames(tester, 10);
      await tester.tap(find.text(l10nEn.commonProceed));
      await _frames(tester, 10);

      expect(find.text(l10nEn.offlineOpenMiniApp), findsOneWidget);
      expect(find.text(l10nEn.deepLinkAppNotFound), findsNothing);
      expect(a.count('/mobile/mini-apps'), catalogCalls);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox()); // stop the carousel timer
    });
  });

  testWidgets('a password someone else chose: only the change-password screen, until replaced', (tester) async {
    final c = await _pumpSignedIn(
      tester,
      _backend(),
      session: {...sessionJson(), 'must_change_password': true},
    );
    expect(find.byType(ChangePasswordScreen), findsOneWidget);
    expect(find.byType(HomeScreen), findsNothing);
    expect(find.byType(BackButton), findsNothing);

    // The change answers with a new session without the flag: the app opens
    await c.read(sessionManagerProvider).replaceTokens(
          AuthSession.fromJson({...sessionJson(access: 'a2', refresh: 'r2'), 'must_change_password': false}),
        );
    await _frames(tester);
    expect(find.byType(HomeScreen), findsOneWidget);
    expect(find.byType(ChangePasswordScreen), findsNothing);
  });
}
