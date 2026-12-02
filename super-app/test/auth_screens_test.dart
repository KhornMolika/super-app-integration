import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_validators.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_widgets.dart';
import 'package:mobile_super_app/features/auth/presentation/login_screen.dart';
import 'package:mobile_super_app/features/auth/presentation/register_screen.dart';

import 'support/fake_adapter.dart';
import 'support/l10n.dart';

Future<ProviderContainer> _pump(
  WidgetTester tester,
  Widget screen, {
  FakeAdapter? adapter,
  InMemoryTokenStore? store,
  double textScale = 1.0,
  Size size = const Size(360, 640),
  Locale locale = testLocale,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final container = ProviderContainer(overrides: [
    tokenStoreProvider.overrideWithValue(store ?? InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(adapter ?? FakeAdapter((r) => FakeReply(500))),
  ]);
  addTearDown(container.dispose);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: container,
    child: MaterialApp(
      locale: locale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: screen,
    ),
  ));
  await tester.pump();
  return container;
}

Future<void> _tapButton(WidgetTester tester, String label) async {
  final f = find.widgetWithText(ElevatedButton, label);
  await tester.ensureVisible(f);
  await tester.pump();
  await tester.tap(f);
}

void main() {
  group('validators', () {
    final v = AuthValidators(l10nEn);
    test('email', () {
      expect(v.email(''), isNotNull);
      expect(v.email('nope'), isNotNull);
      expect(v.email(' a@b.co '), isNull);
    });
    test('new password policy', () {
      expect(v.newPassword('short', email: 'a@b.co'), isNotNull);
      expect(v.newPassword('a@b.co-long', email: 'x@y.co'), isNull);
      expect(v.newPassword('A@B.CO', email: 'a@b.co'), isNotNull);
      expect(v.newPassword('a' * 129, email: 'a@b.co'), isNotNull);
      expect(v.newPassword('0123456789', email: 'a@b.co'), isNull);
    });
    test('extractToken accepts a bare token or the deep link', () {
      expect(AuthValidators.extractToken(' abc_DEF-123 '), 'abc_DEF-123');
      expect(
        AuthValidators.extractToken('superapp://verify-email?token=abc_DEF-123'),
        'abc_DEF-123',
      );
    });
  });

  group('LoginScreen', () {
    testWidgets('empty submit shows field errors and makes no request', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, sessionJson()));
      await _pump(tester, const LoginScreen(), adapter: a);
      await _tapButton(tester, 'Sign in');
      await tester.pump();
      expect(find.text('Enter your email address'), findsOneWidget);
      expect(find.text('Enter your password'), findsOneWidget);
      expect(a.requests, isEmpty);
    });

    testWidgets('invalid email is flagged', (tester) async {
      await _pump(tester, const LoginScreen());
      await tester.enterText(find.byType(TextFormField).first, 'not-an-email');
      await tester.enterText(find.byType(TextFormField).last, 'pw');
      await _tapButton(tester, 'Sign in');
      await tester.pump();
      expect(find.text('Enter a valid email address'), findsOneWidget);
    });

    testWidgets('401 shows a generic inline error (no lockout/unknown-user claims)',
        (tester) async {
      final a = FakeAdapter((r) => FakeReply(401, {'message': 'Invalid credentials'}));
      await _pump(tester, const LoginScreen(), adapter: a);
      await tester.enterText(find.byType(TextFormField).first, 'a@b.co');
      await tester.enterText(find.byType(TextFormField).last, 'wrong-password');
      await _tapButton(tester, 'Sign in');
      await tester.pumpAndSettle();
      final banner = find.textContaining("Invalid email or password");
      expect(banner, findsOneWidget);
      final text = (tester.widget<Text>(banner)).data!.toLowerCase();
      expect(text, isNot(contains('locked')));
      expect(text, isNot(contains('no account')));
      expect(text, isNot(contains('wrong-password')));
    });

    testWidgets('successful login stores the session', (tester) async {
      final store = InMemoryTokenStore();
      final a = FakeAdapter((r) => FakeReply(200, sessionJson()));
      final c = await _pump(tester, const LoginScreen(), adapter: a, store: store);
      await tester.enterText(find.byType(TextFormField).first, 'a@b.co');
      await tester.enterText(find.byType(TextFormField).last, 'right-password');
      await _tapButton(tester, 'Sign in');
      await tester.pumpAndSettle();
      expect(c.read(sessionManagerProvider).status, SessionStatus.signedIn);
      expect(store.value?.userId, 'user-1');
    });

    testWidgets('a sign-in that completes after the screen went away still signs in', (tester) async {
      final gate = Completer<FakeReply>();
      final store = InMemoryTokenStore();
      final c = await _pump(tester, const LoginScreen(), adapter: FakeAdapter((r) => gate.future), store: store);
      await tester.enterText(find.byType(TextFormField).first, 'a@b.co');
      await tester.enterText(find.byType(TextFormField).last, 'right-password');
      await _tapButton(tester, 'Sign in');
      await tester.pump();
      await tester.pumpWidget(const SizedBox()); // the login request is still pending
      gate.complete(FakeReply(200, sessionJson()));
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 20));
      }
      expect(tester.takeException(), isNull);
      expect(c.read(sessionManagerProvider).status, SessionStatus.signedIn);
      expect(store.value?.userId, 'user-1');
    });

    testWidgets("a late sign-in does not replace the session of a user who signed in meanwhile", (tester) async {
      final gate = Completer<FakeReply>();
      final store = InMemoryTokenStore();
      final c = await _pump(tester, const LoginScreen(), adapter: FakeAdapter((r) => gate.future), store: store);
      await tester.enterText(find.byType(TextFormField).first, 'a@b.co');
      await tester.enterText(find.byType(TextFormField).last, 'right-password');
      await _tapButton(tester, 'Sign in');
      await tester.pump();
      final session = c.read(sessionManagerProvider);
      await session.signIn(AuthSession.fromJson(sessionJson(access: 'b-access', refresh: 'b-refresh', id: 'user-b')));
      gate.complete(FakeReply(200, sessionJson()));
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 20));
      }
      expect(tester.takeException(), isNull);
      expect(session.userId, 'user-b');
      expect(session.accessToken, 'b-access');
      expect(store.value?.refreshToken, 'b-refresh');
    });

    testWidgets('explains an expired session once, then forgets it', (tester) async {
      final c = await _pump(tester, const SizedBox());
      final session = c.read(sessionManagerProvider);
      await session.signIn(AuthSession.fromJson(sessionJson()));
      // The best-effort logout request runs through Dio, whose zero-duration
      // timers never fire inside the test's fake-async zone.
      await tester.runAsync(() => session.signOut(reason: SignOutReason.expired));
      await tester.pumpWidget(UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(
          locale: testLocale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates,
          home: LoginScreen(),
        ),
      ));
      await tester.pump();
      expect(find.text(l10nEn.loginNoticeExpired), findsOneWidget);
      expect(session.lastSignOutReason, isNull);
    });

    for (final locale in [testLocale, const Locale('km')]) {
      testWidgets('explains a deleted account with the purge date (${locale.languageCode})',
          (tester) async {
        final c = await _pump(tester, const SizedBox(), locale: locale);
        final session = c.read(sessionManagerProvider);
        await session.signIn(AuthSession.fromJson(sessionJson()));
        await tester.runAsync(() => session.signOut(
            reason: SignOutReason.accountDeleted, purgeAfter: DateTime(2026, 11, 1, 12)));
        await tester.pumpWidget(UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            locale: locale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates,
            home: const LoginScreen(),
          ),
        ));
        await tester.pump();
        expect(tester.takeException(), isNull);
        final banner = find.byType(AuthNoticeBanner);
        expect(banner, findsOneWidget);
        if (locale == testLocale) {
          expect(find.text(l10nEn.loginNoticeAccountDeleted('Nov 1, 2026')), findsOneWidget);
        }
        expect(session.deletionPurgeAfter, isNull);
      });
    }

    testWidgets('explains a deleted account without a date when none is known', (tester) async {
      final c = await _pump(tester, const SizedBox());
      final session = c.read(sessionManagerProvider);
      await session.signIn(AuthSession.fromJson(sessionJson()));
      await tester.runAsync(() => session.signOut(reason: SignOutReason.accountDeleted));
      await tester.pumpWidget(UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(
          locale: testLocale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates,
          home: LoginScreen(),
        ),
      ));
      await tester.pump();
      expect(find.text(l10nEn.loginNoticeAccountDeletedNoDate), findsOneWidget);
      expect(session.lastSignOutReason, isNull);
    });

    testWidgets('a user-initiated sign-out shows no notice', (tester) async {
      final c = await _pump(tester, const SizedBox());
      final session = c.read(sessionManagerProvider);
      await session.signIn(AuthSession.fromJson(sessionJson()));
      await tester.runAsync(() => session.signOut());
      await tester.pumpWidget(UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(
          locale: testLocale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates,
          home: LoginScreen(),
        ),
      ));
      await tester.pump();
      expect(find.text(l10nEn.loginNoticeExpired), findsNothing);
    });

    testWidgets('password visibility toggle works', (tester) async {
      await _pump(tester, const LoginScreen());
      EditableText field() => tester.widget<EditableText>(find.byType(EditableText).last);
      expect(field().obscureText, isTrue);
      await tester.tap(find.byTooltip('Show password'));
      await tester.pump();
      expect(field().obscureText, isFalse);
    });

    for (final scale in [1.0, 2.0]) {
      testWidgets('no overflow at 360 dp, text scale $scale', (tester) async {
        await _pump(tester, const LoginScreen(), textScale: scale);
        expect(tester.takeException(), isNull);
        await _pump(tester, const RegisterScreen(),
            textScale: scale, size: const Size(360, 640));
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('RegisterScreen', () {
    testWidgets('shows the password rules hint and validates', (tester) async {
      final a = FakeAdapter((r) => FakeReply(202, {'message': 'ok'}));
      await _pump(tester, const RegisterScreen(), adapter: a);
      expect(find.text(l10nEn.passwordHint), findsOneWidget);
      await tester.enterText(find.byType(TextFormField).at(0), 'Ann');
      await tester.enterText(find.byType(TextFormField).at(1), 'a@b.co');
      await tester.enterText(find.byType(TextFormField).at(2), 'short');
      await _tapButton(tester, 'Create account');
      await tester.pump();
      expect(find.text('Use at least 10 characters'), findsOneWidget);
      expect(a.requests, isEmpty);
    });

    testWidgets('success moves to "Check your email" without carrying the password',
        (tester) async {
      final a = FakeAdapter((r) => FakeReply(202, {'message': 'ok'}));
      await _pump(tester, const RegisterScreen(), adapter: a);
      await tester.enterText(find.byType(TextFormField).at(0), 'Ann');
      await tester.enterText(find.byType(TextFormField).at(1), 'a@b.co');
      await tester.enterText(find.byType(TextFormField).at(2), 'long-enough-pw');
      await _tapButton(tester, 'Create account');
      await tester.pumpAndSettle();
      expect(a.requests.single.path, '/mobile/auth/register');
      expect(find.text('Check your email'), findsOneWidget);
      expect(find.textContaining('a@b.co'), findsOneWidget);
    });

    testWidgets('verification disabled (201 + session): signs in and skips the verify screen',
        (tester) async {
      final a = FakeAdapter((r) => FakeReply(201, sessionJson()));
      final c = await _pump(tester, const RegisterScreen(), adapter: a);
      await tester.enterText(find.byType(TextFormField).at(0), 'Ann');
      await tester.enterText(find.byType(TextFormField).at(1), 'a@b.co');
      await tester.enterText(find.byType(TextFormField).at(2), 'long-enough-pw');
      await _tapButton(tester, 'Create account');
      await tester.pumpAndSettle();
      expect(a.requests.single.path, '/mobile/auth/register');
      expect(c.read(sessionManagerProvider).status, SessionStatus.signedIn);
      expect(find.text('Check your email'), findsNothing);
    });

    testWidgets('verification disabled: an already-registered email (409) shows the server message',
        (tester) async {
      final a = FakeAdapter((r) => FakeReply(409, {
            'message': 'An account with this email already exists. Sign in instead.'
          }));
      final c = await _pump(tester, const RegisterScreen(), adapter: a);
      await tester.enterText(find.byType(TextFormField).at(0), 'Ann');
      await tester.enterText(find.byType(TextFormField).at(1), 'a@b.co');
      await tester.enterText(find.byType(TextFormField).at(2), 'long-enough-pw');
      await _tapButton(tester, 'Create account');
      await tester.pumpAndSettle();
      expect(find.textContaining('already exists'), findsOneWidget);
      expect(c.read(sessionManagerProvider).status, isNot(SessionStatus.signedIn));
      expect(find.text('Check your email'), findsNothing);
    });

    testWidgets('verify screen sends token from a pasted link plus password',
        (tester) async {
      final a = FakeAdapter((r) => r.path == '/mobile/auth/register'
          ? FakeReply(202, {'message': 'ok'})
          : FakeReply(200, {'message': 'Email verified'}));
      await _pump(tester, const RegisterScreen(), adapter: a);
      await tester.enterText(find.byType(TextFormField).at(0), 'Ann');
      await tester.enterText(find.byType(TextFormField).at(1), 'a@b.co');
      await tester.enterText(find.byType(TextFormField).at(2), 'long-enough-pw');
      await _tapButton(tester, 'Create account');
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextFormField).at(0),
          'superapp://verify-email?token=TOK123');
      await tester.enterText(find.byType(TextFormField).at(1), 'long-enough-pw');
      await _tapButton(tester, 'Verify email');
      await tester.pumpAndSettle();
      final v = a.requests.last;
      expect(v.path, '/mobile/auth/verify-email');
      expect(v.body, {'token': 'TOK123', 'password': 'long-enough-pw'});
      expect(find.text('Create account'), findsWidgets); // popped back to first route
    });
  });

  group('Khmer', () {
    testWidgets('login renders in Khmer', (tester) async {
      await _pump(tester, const LoginScreen(), locale: const Locale('km'));
      expect(find.text(l10nKm.loginTitle), findsOneWidget);
      expect(find.widgetWithText(ElevatedButton, l10nKm.loginButton), findsOneWidget);
      expect(find.text(l10nKm.fieldEmail), findsOneWidget);
    });
  });
}
