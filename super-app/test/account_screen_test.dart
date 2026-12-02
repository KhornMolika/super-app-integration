import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/account/presentation/account_screen.dart';
import 'package:mobile_super_app/features/account/presentation/account_widgets.dart';
import 'package:mobile_super_app/features/account/presentation/profile_card.dart';
import 'package:mobile_super_app/features/account/presentation/settings_screen.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'support/account_harness.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';
import 'support/pull_to_refresh.dart';

void main() {
  testWidgets('profile card shows the work info, status, version', (tester) async {
    await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    expect(find.text('Ann'), findsOneWidget);
    expect(find.text(l10nEn.honorificMrs), findsOneWidget);
    expect(find.text(l10nEn.accountStatusActive), findsOneWidget);
    for (final label in [l10nEn.accountPosition, l10nEn.accountUnit, l10nEn.accountStaffId]) {
      expect(find.text(l10nEn.labelWithColon(label)), findsOneWidget);
    }
    expect(find.text('Officer'), findsOneWidget);
    expect(find.text('Non-Bank Financial Services Authority'), findsOneWidget);
    expect(find.text('1870200369'), findsOneWidget);
    expect(find.byIcon(Icons.verified), findsOneWidget);
    expect(find.text(l10nEn.appVersionLabel('1.0.6')), findsOneWidget);
    for (final row in [l10nEn.accountPersonalInfo, l10nEn.accountLanguage, l10nEn.accountSettings, l10nEn.accountSecurity, l10nEn.signOut]) {
      expect(find.text(row), findsOneWidget);
    }
  });

  testWidgets('empty work fields are hidden', (tester) async {
    await pumpAccount(tester, FakeAdapter((r) =>
        FakeReply(200, profileJson(honorific: null, position: null, unit: null, staffId: null))));
    for (final label in [l10nEn.accountPosition, l10nEn.accountUnit, l10nEn.accountStaffId]) {
      expect(find.text(l10nEn.labelWithColon(label)), findsNothing);
    }
    expect(find.text(l10nEn.honorificMrs), findsNothing);
    expect(find.text('Ann'), findsOneWidget);
  });

  testWidgets('an empty profile name and session name fall back to "Signed in"', (tester) async {
    await pumpAccount(
      tester,
      FakeAdapter((r) => FakeReply(200, profileJson(name: ''))),
      beforePump: (c) => c.read(sessionManagerProvider).signIn(AuthSession.fromJson({
            ...sessionJson(),
            'user': {'id': 'user-1', 'email': 'a@b.co', 'name': ''},
          })),
    );
    expect(find.text(l10nEn.homeSignedIn), findsOneWidget);
  });

  testWidgets('share sends the visible profile as text', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    await tester.tap(find.byTooltip(l10nEn.accountShare));
    await tester.pump();
    final text = h.share.shared.single;
    expect(text, contains('Mrs. Ann'));
    expect(text, contains('Officer'));
    expect(text, contains(l10nEn.shareStaffIdLine('1870200369')));
    expect(text, contains('a@b.co'));
  });

  testWidgets('a failing share sheet shows a message instead of an uncaught error', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    h.share.error = PlatformException(code: 'share_failed');
    await tester.tap(find.byTooltip(l10nEn.accountShare));
    await settle(tester);
    expect(find.text(l10nEn.errorUnknown), findsOneWidget);
    expect(h.share.shared, isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('language dropdown switches the whole UI to Khmer and persists', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    await tester.tap(find.text(l10nEn.languageEnglish));
    await settle(tester);
    await tester.tap(find.text(l10nEn.languageKhmer).last);
    await settle(tester);
    expect(find.text(l10nKm.accountLanguage), findsOneWidget);
    expect(find.text(l10nKm.signOut), findsOneWidget);
    expect(h.kv.getString(AppPreferences.localeKey), 'km');
  });

  testWidgets('the Settings row opens the settings screen', (tester) async {
    await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    expect(find.byType(SettingsScreen), findsNothing);
    await tester.tap(find.text(l10nEn.accountSettings));
    await settle(tester);
    expect(find.byType(SettingsScreen), findsOneWidget);
    expect(find.text(l10nEn.legalPrivacyPolicy), findsOneWidget);
    expect(find.text(l10nEn.legalTerms), findsOneWidget);
  });

  testWidgets('sign out asks for confirmation', (tester) async {
    final adapter = FakeAdapter((r) =>
        r.path == '/mobile/auth/logout' ? FakeReply(204) : FakeReply(200, profileJson()));
    final h = await pumpAccount(tester, adapter);
    final session = h.container.read(sessionManagerProvider);
    await tester.tap(find.text(l10nEn.signOut));
    await settle(tester);
    expect(find.text(l10nEn.signOutConfirmTitle), findsOneWidget);
    await tester.tap(find.text(l10nEn.commonCancel));
    await settle(tester);
    expect(session.status, SessionStatus.signedIn);
    expect(session.lastSignOutReason, isNull);
    expect(adapter.count('/mobile/auth/logout'), 0);
    await tester.tap(find.text(l10nEn.signOut));
    await settle(tester);
    await tester.tap(find.widgetWithText(FilledButton, l10nEn.signOut));
    await settle(tester);
    expect(session.status, SessionStatus.signedOut);
    expect(session.lastSignOutReason, SignOutReason.user);
    expect(adapter.count('/mobile/auth/logout'), 1);
  });

  testWidgets('the share button looks disabled while there is no profile', (tester) async {
    await pumpAccount(tester, FakeAdapter((r) => FakeReply(500, {})));
    final share = tester.widget<IconButton>(find.widgetWithIcon(IconButton, Icons.share_outlined));
    expect(share.onPressed, isNull);
    expect(share.disabledColor, isNotNull);
    expect(share.disabledColor, isNot(share.color));
  });

  testWidgets('dark status-bar icons over the light Account background', (tester) async {
    await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    final region = tester.widget<AnnotatedRegion<SystemUiOverlayStyle>>(find.descendant(
        of: find.byType(AccountScreen), matching: find.byType(AnnotatedRegion<SystemUiOverlayStyle>)));
    expect(region.value.statusBarIconBrightness, Brightness.dark);
    expect(region.value.statusBarColor, Colors.transparent);
  });

  testWidgets('the camera badge is a 48 dp target that reaches beyond the avatar', (tester) async {
    await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    final badge = find.ancestor(of: find.byIcon(Icons.photo_camera), matching: find.byType(InkWell));
    final size = tester.getSize(badge);
    expect(size.width, greaterThanOrEqualTo(48));
    expect(size.height, greaterThanOrEqualTo(48));

    // Near the outer edge of the target, outside the avatar itself.
    final point = tester.getRect(badge).bottomRight - const Offset(4, 4);
    expect(tester.getRect(find.byType(ProfileAvatar)).contains(point), isFalse);
    await tester.tapAt(point);
    await settle(tester);
    expect(find.text(l10nEn.avatarTakePhoto), findsOneWidget);
  });

  testWidgets('the camera badge is its own labelled button, not merged into the whole card', (tester) async {
    final semantics = tester.ensureSemantics();
    await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    final node = tester.getSemantics(find.bySemanticsLabel(l10nEn.accountChangePhoto));
    expect(node.label, l10nEn.accountChangePhoto);
    expect(node.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);
    semantics.dispose();
  });

  group('guardOnline', () {
    Future<(AccountHarness, FakeAdapter, List<bool>)> pumpGuard(WidgetTester tester) async {
      final adapter = FakeAdapter((r) => FakeReply(200, profileJson()));
      final results = <bool>[];
      final h = await pumpAccount(
        tester,
        adapter,
        home: Consumer(
          builder: (context, ref, _) => TextButton(
            onPressed: () => results.add(guardOnline(context, ref)),
            child: const Text('go'),
          ),
        ),
      );
      return (h, adapter, results);
    }

    testWidgets('offline: shows the blocked message, returns false and only probes the network', (tester) async {
      final (h, adapter, results) = await pumpGuard(tester);
      h.container.read(networkStatusProvider.notifier).report(online: false);
      await tester.tap(find.text('go'));
      await settle(tester);
      expect(results, [false]);
      expect(find.text(l10nEn.offlineActionBlocked), findsOneWidget);
      // No write; the profile reload is the probe that can clear a false "offline".
      expect(adapter.requests.map((r) => '${r.method} ${r.path}'), ['GET /mobile/me']);
    });

    testWidgets('online: returns true without a message', (tester) async {
      final (_, adapter, results) = await pumpGuard(tester);
      await tester.tap(find.text('go'));
      await tester.pump();
      expect(results, [true]);
      expect(find.byType(SnackBar), findsNothing);
      expect(adapter.requests, isEmpty);
    });
  });

  testWidgets('offline: cached profile with "Last updated"', (tester) async {
    await pumpAccount(
      tester,
      FakeAdapter((r) =>
          throw DioException.connectionError(requestOptions: RequestOptions(path: r.path), reason: 'x')),
      beforePump: (c) => c.read(cacheStoreProvider).write('user-1', ProfileController.cacheKey, profileJson(name: 'Cached Ann')),
    );
    expect(find.text('Cached Ann'), findsOneWidget);
    expect(find.textContaining('Last updated'), findsOneWidget);
  });

  testWidgets('a failed reload keeps the card details it already showed', (tester) async {
    var fail = false;
    final h = await pumpAccount(tester, FakeAdapter((r) => fail ? FakeReply(500, {}) : FakeReply(200, profileJson())));
    expect(find.text('Officer'), findsOneWidget);

    fail = true;
    h.container.invalidate(profileProvider);
    await settle(tester);
    expect(h.container.read(profileProvider).hasError, isTrue);
    expect(find.text('Officer'), findsOneWidget);
    expect(find.text('1870200369'), findsOneWidget);
    expect(find.text(l10nEn.honorificMrs), findsOneWidget);
    expect(find.text(l10nEn.accountLoadFailed), findsNothing);
  });

  testWidgets('pulling down reloads the profile', (tester) async {
    var position = 'Officer';
    await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson(position: position))));
    expect(find.text('Officer'), findsOneWidget);
    position = 'Senior officer';
    await pullDown(tester);
    await settle(tester, 40);
    expect(find.text('Senior officer'), findsOneWidget);
  }, variant: bothPlatforms);

  testWidgets('a failed pull keeps the card details and says so', (tester) async {
    var fail = false;
    await pumpAccount(tester, FakeAdapter((r) => fail ? FakeReply(500, {}) : FakeReply(200, profileJson())));
    fail = true;
    await pullDown(tester);
    await settle(tester, 40);
    expect(find.text('Officer'), findsOneWidget);
    expect(find.text(l10nEn.accountLoadFailed), findsOneWidget);
    expect(find.text(l10nEn.commonRetry), findsNothing);
  });

  testWidgets('profile error without cache falls back to the session name', (tester) async {
    await pumpAccount(tester, FakeAdapter((r) => FakeReply(500, {})));
    expect(find.text('Ann'), findsOneWidget); // from the stored session (sessionJson)
    expect(find.text(l10nEn.accountLoadFailed), findsOneWidget);
  });

  for (final scale in [1.0, 1.3, 2.0]) {
    testWidgets('Khmer, 360 dp, scale $scale: no overflow', (tester) async {
      await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
          locale: const Locale('km'), size: const Size(360, 780), textScale: scale);
      expect(tester.takeException(), isNull);
      // The rows below the fold are laid out lazily: scroll to the end too.
      await tester.drag(find.byType(ListView), const Offset(0, -3000));
      await settle(tester);
      expect(find.text(l10nKm.appVersionLabel('1.0.6')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
