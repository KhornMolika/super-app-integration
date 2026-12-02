import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/account/presentation/change_password_screen.dart';
import 'package:mobile_super_app/features/account/presentation/delete_account_screen.dart';

import 'support/account_harness.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';

Finder _field(String label) => find.widgetWithText(TextFormField, label);

Future<void> _fillChangePassword(WidgetTester tester) async {
  await tester.enterText(_field(l10nEn.fieldCurrentPassword), 'old-password-1');
  await tester.enterText(_field(l10nEn.fieldNewPassword), 'brand-new-password');
  await tester.enterText(_field(l10nEn.fieldConfirmPassword), 'brand-new-password');
}

Finder get _changeButton => find.widgetWithText(ElevatedButton, l10nEn.changePasswordTitle);
Finder get _deleteButton => find.widgetWithText(ElevatedButton, l10nEn.deleteAccountButton);

/// Ticks "I understand", types the password and taps Delete (the confirmation
/// dialog, if validation and the online check pass, is left open).
Future<void> _startDelete(WidgetTester tester) async {
  await tester.tap(find.text(l10nEn.deleteAccountUnderstand));
  await tester.enterText(_field(l10nEn.fieldPassword), 'my-password-1');
  await tester.pump();
  await tester.ensureVisible(_deleteButton);
  await tester.tap(_deleteButton);
  await settle(tester);
}

Future<void> _confirmDelete(WidgetTester tester) async {
  await tester.tap(find.widgetWithText(FilledButton, l10nEn.deleteAccountConfirm));
  await settle(tester);
}

void main() {
  group('change password', () {
    testWidgets('validates locally, then swaps in the new tokens and confirms', (tester) async {
      final a = FakeAdapter((r) => r.path == '/mobile/me/password'
          ? FakeReply(200, sessionJson(access: 'a2', refresh: 'r2'))
          : FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.changePassword);
      await settle(tester);
      for (final label in [l10nEn.fieldCurrentPassword, l10nEn.fieldNewPassword, l10nEn.fieldConfirmPassword]) {
        final editable = find.descendant(of: _field(label), matching: find.byType(EditableText));
        expect(tester.widget<EditableText>(editable).obscureText, isTrue, reason: label);
      }
      await tester.enterText(_field(l10nEn.fieldCurrentPassword), 'old-password-1');
      await tester.enterText(_field(l10nEn.fieldNewPassword), 'brand-new-password');
      await tester.enterText(_field(l10nEn.fieldConfirmPassword), 'different-password');
      await tester.tap(find.widgetWithText(ElevatedButton, l10nEn.changePasswordTitle));
      await settle(tester);
      expect(find.text(l10nEn.validationPasswordMismatch), findsOneWidget);
      expect(a.count('/mobile/me/password'), 0);

      await tester.enterText(_field(l10nEn.fieldConfirmPassword), 'brand-new-password');
      await tester.tap(find.widgetWithText(ElevatedButton, l10nEn.changePasswordTitle));
      await settle(tester);
      expect(a.requests.last.body, {'currentPassword': 'old-password-1', 'newPassword': 'brand-new-password'});
      expect(find.text(l10nEn.changePasswordSuccess), findsOneWidget);
      final store = h.container.read(tokenStoreProvider) as InMemoryTokenStore;
      expect(store.value!.refreshToken, 'r2');
      expect(h.container.read(sessionManagerProvider).status, SessionStatus.signedIn);
    });

    testWidgets('a wrong current password shows a localized error', (tester) async {
      final a = FakeAdapter((r) => r.path == '/mobile/me/password'
          ? FakeReply(400, {'message': 'Current password is incorrect'})
          : FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.changePassword);
      await settle(tester);
      await tester.enterText(_field(l10nEn.fieldCurrentPassword), 'wrong-password-1');
      await tester.enterText(_field(l10nEn.fieldNewPassword), 'brand-new-password');
      await tester.enterText(_field(l10nEn.fieldConfirmPassword), 'brand-new-password');
      await tester.tap(find.widgetWithText(ElevatedButton, l10nEn.changePasswordTitle));
      await settle(tester);
      expect(find.text(l10nEn.errorCurrentPasswordIncorrect), findsOneWidget);
    });

    testWidgets('offline: shows the blocked message and sends nothing', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.changePassword);
      await settle(tester);
      await _fillChangePassword(tester);
      final getsBefore = a.count('/mobile/me');
      h.container.read(networkStatusProvider.notifier).report(online: false);
      await tester.tap(_changeButton);
      await settle(tester);
      expect(find.text(l10nEn.offlineActionBlocked), findsOneWidget);
      expect(a.count('/mobile/me/password'), 0);
      // This screen does not watch the profile and the screens below it are
      // hidden (their subscriptions paused), yet the blocked tap still probes.
      expect(a.count('/mobile/me'), getsBefore + 1);
      expect(h.container.read(networkStatusProvider), NetworkState.online);
    });

    testWidgets('leaving the screen mid-request still stores the new tokens', (tester) async {
      // The server has already revoked the old session family by the time it
      // answers, so the new pair must be kept even if nobody is watching.
      final gate = Completer<FakeReply>();
      final a = FakeAdapter((r) => r.path == '/mobile/me/password' ? gate.future : FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.changePassword);
      await settle(tester);
      await tester.enterText(_field(l10nEn.fieldCurrentPassword), 'old-password-1');
      await tester.enterText(_field(l10nEn.fieldNewPassword), 'brand-new-password');
      await tester.enterText(_field(l10nEn.fieldConfirmPassword), 'brand-new-password');
      await tester.tap(find.widgetWithText(ElevatedButton, l10nEn.changePasswordTitle));
      await settle(tester);
      expect(a.count('/mobile/me/password'), 1); // pending

      h.router.pop();
      await settle(tester);
      expect(find.byType(ChangePasswordScreen), findsNothing);

      gate.complete(FakeReply(200, sessionJson(access: 'a2', refresh: 'r2')));
      await settle(tester);

      expect(tester.takeException(), isNull);
      final store = h.container.read(tokenStoreProvider) as InMemoryTokenStore;
      expect(store.value!.refreshToken, 'r2');
      final session = h.container.read(sessionManagerProvider);
      expect(session.status, SessionStatus.signedIn);
      expect(session.accessToken, 'a2');
    });

    testWidgets('a local sign-out while the request is pending is not undone when it completes', (tester) async {
      final gate = Completer<FakeReply>();
      final a = FakeAdapter((r) => switch (r.path) {
            '/mobile/me/password' => gate.future,
            '/mobile/auth/logout' => FakeReply(204),
            _ => FakeReply(200, profileJson()),
          });
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.changePassword);
      await settle(tester);
      await _fillChangePassword(tester);
      await tester.tap(_changeButton);
      await settle(tester);
      expect(a.count('/mobile/me/password'), 1); // pending

      // Not awaited: the logout round-trip only advances while the test pumps.
      unawaited(h.container.read(sessionManagerProvider).signOut());
      await settle(tester);
      gate.complete(FakeReply(200, sessionJson(access: 'a2', refresh: 'r2')));
      await settle(tester);

      expect(tester.takeException(), isNull);
      final session = h.container.read(sessionManagerProvider);
      expect(session.status, SessionStatus.signedOut);
      expect(session.accessToken, isNull);
      expect((h.container.read(tokenStoreProvider) as InMemoryTokenStore).value, isNull);
    });
  });

  group('delete account', () {
    testWidgets('needs the checkbox and a confirmation; signs out with the purge date', (tester) async {
      final a = FakeAdapter((r) => switch (r.path) {
            '/mobile/me/delete' => FakeReply(202, {'purgeAfter': '2026-11-01T10:00:00.000Z'}),
            '/mobile/auth/logout' => FakeReply(204),
            _ => FakeReply(200, profileJson()),
          });
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.security);
      await settle(tester);
      await tester.tap(find.text(l10nEn.deleteAccountTitle));
      await settle(tester);
      expect(find.text(l10nEn.deleteAccountPointGrace), findsOneWidget);
      final button = find.widgetWithText(ElevatedButton, l10nEn.deleteAccountButton);
      expect(tester.widget<ElevatedButton>(button).onPressed, isNull);

      await tester.tap(find.text(l10nEn.deleteAccountUnderstand));
      await tester.enterText(_field(l10nEn.fieldPassword), 'my-password-1');
      await tester.pump();
      await tester.ensureVisible(button);
      await tester.tap(button);
      await settle(tester);
      expect(find.text(l10nEn.deleteAccountDialogTitle), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, l10nEn.deleteAccountConfirm));
      await settle(tester);

      expect(a.requests.firstWhere((r) => r.path == '/mobile/me/delete').body, {'password': 'my-password-1'});
      final session = h.container.read(sessionManagerProvider);
      expect(session.status, SessionStatus.signedOut);
      expect(session.lastSignOutReason, SignOutReason.accountDeleted);
      expect(session.deletionPurgeAfter, DateTime.utc(2026, 11, 1, 10));
    });

    testWidgets('a reply without a readable purge date still signs out as deleted', (tester) async {
      final a = FakeAdapter((r) => switch (r.path) {
            '/mobile/me/delete' => FakeReply(202, {'purgeAfter': 'soon'}),
            '/mobile/auth/logout' => FakeReply(204),
            _ => FakeReply(200, profileJson()),
          });
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.deleteAccount);
      await settle(tester);
      await _startDelete(tester);
      await _confirmDelete(tester);

      expect(tester.takeException(), isNull);
      final session = h.container.read(sessionManagerProvider);
      expect(session.status, SessionStatus.signedOut);
      expect(session.lastSignOutReason, SignOutReason.accountDeleted);
      expect(session.deletionPurgeAfter, isNull);
    });

    testWidgets('a wrong password shows the error and keeps the user signed in', (tester) async {
      final a = FakeAdapter((r) => switch (r.path) {
            '/mobile/me/delete' => FakeReply(400, {'message': 'Password is incorrect'}),
            '/mobile/auth/logout' => FakeReply(204),
            _ => FakeReply(200, profileJson()),
          });
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.deleteAccount);
      await settle(tester);
      await _startDelete(tester);
      await _confirmDelete(tester);

      expect(find.text(l10nEn.errorPasswordIncorrect), findsOneWidget);
      final session = h.container.read(sessionManagerProvider);
      expect(session.status, SessionStatus.signedIn);
      expect(session.lastSignOutReason, isNull);
      expect(a.count('/mobile/auth/logout'), 0);
      expect(find.byType(DeleteAccountScreen), findsOneWidget);
      expect(tester.widget<ElevatedButton>(_deleteButton).onPressed, isNotNull); // can retry
    });

    testWidgets('offline: shows the blocked message, no confirmation, sends nothing', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.deleteAccount);
      await settle(tester);
      h.container.read(networkStatusProvider.notifier).report(online: false);
      await _startDelete(tester);
      expect(find.text(l10nEn.offlineActionBlocked), findsOneWidget);
      expect(find.text(l10nEn.deleteAccountDialogTitle), findsNothing);
      expect(a.count('/mobile/me/delete'), 0);
    });

    testWidgets('cancelling the confirmation sends nothing and keeps the user signed in', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.deleteAccount);
      await settle(tester);
      await _startDelete(tester);
      expect(find.text(l10nEn.deleteAccountDialogTitle), findsOneWidget);
      await tester.tap(find.widgetWithText(TextButton, l10nEn.commonCancel));
      await settle(tester);

      expect(find.text(l10nEn.deleteAccountDialogTitle), findsNothing);
      expect(a.count('/mobile/me/delete'), 0);
      expect(h.container.read(sessionManagerProvider).status, SessionStatus.signedIn);
      expect(find.byType(DeleteAccountScreen), findsOneWidget);
      expect(tester.widget<ElevatedButton>(_deleteButton).onPressed, isNotNull);
    });

    testWidgets('leaves the screen as soon as the local sign-out is done, not after the logout request',
        (tester) async {
      final logoutGate = Completer<FakeReply>();
      final a = FakeAdapter((r) => switch (r.path) {
            '/mobile/me/delete' => FakeReply(202, {'purgeAfter': '2026-11-01T10:00:00.000Z'}),
            '/mobile/auth/logout' => logoutGate.future,
            _ => FakeReply(200, profileJson()),
          });
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.deleteAccount);
      await settle(tester);
      await _startDelete(tester);
      await _confirmDelete(tester);

      expect(a.count('/mobile/auth/logout'), 1); // still in flight
      final session = h.container.read(sessionManagerProvider);
      expect(session.status, SessionStatus.signedOut);
      expect(session.lastSignOutReason, SignOutReason.accountDeleted);
      expect(find.byType(DeleteAccountScreen), findsNothing);

      logoutGate.complete(FakeReply(204));
      await settle(tester);
      expect(tester.takeException(), isNull);
    });

    testWidgets('leaving the screen mid-request still signs out with the deletion notice', (tester) async {
      // The server has already scheduled the deletion and revoked every
      // session, so the device must not stay signed in.
      final gate = Completer<FakeReply>();
      final a = FakeAdapter((r) => switch (r.path) {
            '/mobile/me/delete' => gate.future,
            '/mobile/auth/logout' => FakeReply(204),
            _ => FakeReply(200, profileJson()),
          });
      final h = await pumpAccount(tester, a);
      h.router.push(AccountRoutes.deleteAccount);
      await settle(tester);
      final button = find.widgetWithText(ElevatedButton, l10nEn.deleteAccountButton);
      await tester.tap(find.text(l10nEn.deleteAccountUnderstand));
      await tester.enterText(_field(l10nEn.fieldPassword), 'my-password-1');
      await tester.pump();
      await tester.ensureVisible(button);
      await tester.tap(button);
      await settle(tester);
      await tester.tap(find.widgetWithText(FilledButton, l10nEn.deleteAccountConfirm));
      await settle(tester);
      expect(a.count('/mobile/me/delete'), 1); // pending

      h.router.pop();
      await settle(tester);
      expect(find.byType(DeleteAccountScreen), findsNothing);

      gate.complete(FakeReply(202, {'purgeAfter': '2026-11-01T10:00:00.000Z'}));
      await settle(tester);

      expect(tester.takeException(), isNull);
      final session = h.container.read(sessionManagerProvider);
      expect(session.status, SessionStatus.signedOut);
      expect(session.lastSignOutReason, SignOutReason.accountDeleted);
      expect(session.deletionPurgeAfter, DateTime.utc(2026, 11, 1, 10));
    });
  });

  testWidgets('security screen at 360 dp in Khmer has no overflow', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
        locale: const Locale('km'), size: const Size(360, 780), textScale: 1.3);
    h.router.push(AccountRoutes.deleteAccount);
    await settle(tester);
    expect(find.text(l10nKm.deleteAccountTitle), findsWidgets); // the pushed screen really rendered
    expect(tester.takeException(), isNull);
  });

  // Each screen at 360 dp in Khmer; rows below the fold are laid out lazily,
  // so scroll to the end and check the last element too.
  final khmerCases = <({String name, String route, String Function() last})>[
    (name: 'security screen', route: AccountRoutes.security, last: () => l10nKm.deleteAccountTitle),
    (name: 'change password', route: AccountRoutes.changePassword, last: () => l10nKm.fieldConfirmPassword),
    (name: 'delete account', route: AccountRoutes.deleteAccount, last: () => l10nKm.deleteAccountButton),
  ];
  for (final scale in [1.0, 2.0]) {
    for (final c in khmerCases) {
      testWidgets('Khmer, 360 dp, scale $scale: ${c.name} does not overflow', (tester) async {
        final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
            locale: const Locale('km'), size: const Size(360, 780), textScale: scale);
        h.router.push(c.route);
        await settle(tester);
        expect(tester.takeException(), isNull);
        await tester.drag(find.byType(ListView), const Offset(0, -3000));
        await settle(tester);
        expect(find.text(c.last()), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
