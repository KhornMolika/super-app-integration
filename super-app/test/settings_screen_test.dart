import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/account/presentation/legal_document_screen.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'support/account_harness.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';

String _config({String? privacyEn, String? privacyKm}) => jsonEncode({
      'ios': {}, 'android': {}, 'updateMessage': {},
      'legal': {
        'privacyPolicyUrl': {'en': privacyEn, 'km': privacyKm},
        'termsUrl': {},
      },
    });

void main() {
  testWidgets('settings lists the legal documents; privacy opens the localized URL in the web view', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
        beforePump: (c) => c.read(keyValueStoreProvider)
            .setString(AppPreferences.remoteConfigKey, _config(privacyEn: 'https://fsa.gov.kh/privacy')));
    h.router.push(AccountRoutes.settings);
    await settle(tester);
    expect(find.text(l10nEn.legalTerms), findsOneWidget);
    await tester.tap(find.text(l10nEn.legalPrivacyPolicy));
    await settle(tester);
    expect(find.text('webview:https://fsa.gov.kh/privacy'), findsOneWidget);
    await tester.tap(find.byTooltip(l10nEn.legalOpenInBrowser));
    await tester.pump();
    expect(h.launcher.opened.single.toString(), 'https://fsa.gov.kh/privacy');
  });

  testWidgets('an unknown document says it is not available instead of opening the terms', (tester) async {
    final config = jsonEncode({
      'ios': {}, 'android': {}, 'updateMessage': {},
      'legal': {
        'privacyPolicyUrl': {'en': 'https://fsa.gov.kh/privacy'},
        'termsUrl': {'en': 'https://fsa.gov.kh/terms'},
      },
    });
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
        beforePump: (c) => c.read(keyValueStoreProvider).setString(AppPreferences.remoteConfigKey, config));
    h.router.push(AccountRoutes.legal('cookies'));
    await settle(tester);
    expect(find.text(l10nEn.legalNotAvailable), findsOneWidget);
    expect(find.textContaining('webview:'), findsNothing);
    expect(find.text(l10nEn.legalTerms), findsNothing);
    expect(find.byTooltip(l10nEn.legalOpenInBrowser), findsNothing);
  });

  testWidgets('an unconfigured document says so', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    h.router.push(AccountRoutes.legal('terms'));
    await settle(tester);
    expect(find.text(l10nEn.legalNotAvailable), findsOneWidget);
  });

  for (final bad in ['http://fsa.gov.kh/privacy', 'https:foo', 'https://', 'https:///privacy']) {
    testWidgets('a non-https or host-less URL is not loaded: $bad', (tester) async {
      final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
          beforePump: (c) => c.read(keyValueStoreProvider)
              .setString(AppPreferences.remoteConfigKey, _config(privacyEn: bad)));
      h.router.push(AccountRoutes.legal('privacy'));
      await settle(tester);
      expect(find.text(l10nEn.legalNotAvailable), findsOneWidget);
      expect(find.textContaining('webview:'), findsNothing);
      expect(find.byTooltip(l10nEn.legalOpenInBrowser), findsNothing);
    });
  }

  testWidgets('a launcher that cannot open the browser tells the user', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
        beforePump: (c) => c.read(keyValueStoreProvider)
            .setString(AppPreferences.remoteConfigKey, _config(privacyEn: 'https://fsa.gov.kh/privacy')));
    h.launcher.result = false;
    h.router.push(AccountRoutes.legal('privacy'));
    await settle(tester);
    expect(find.text(l10nEn.legalOpenFailed), findsNothing);
    await tester.tap(find.byTooltip(l10nEn.legalOpenInBrowser));
    await tester.pump();
    await tester.pump();
    expect(h.launcher.opened.single.toString(), 'https://fsa.gov.kh/privacy');
    expect(find.text(l10nEn.legalOpenFailed), findsOneWidget);
  });

  testWidgets('Khmer falls back to the en URL when there is no km URL', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
        locale: const Locale('km'),
        beforePump: (c) => c.read(keyValueStoreProvider)
            .setString(AppPreferences.remoteConfigKey, _config(privacyEn: 'https://x/en')));
    h.router.push(AccountRoutes.legal('privacy'));
    await settle(tester);
    expect(find.text('webview:https://x/en'), findsOneWidget);
  });

  testWidgets('Khmer picks the km URL', (tester) async {
    final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
        locale: const Locale('km'),
        beforePump: (c) => c.read(keyValueStoreProvider).setString(AppPreferences.remoteConfigKey,
            _config(privacyEn: 'https://x/en', privacyKm: 'https://x/km')));
    h.router.push(AccountRoutes.legal('privacy'));
    await settle(tester);
    expect(find.text('webview:https://x/km'), findsOneWidget);
  });

  group('legalNavigationDecision', () {
    const prevent = NavigationDecision.prevent;
    const navigate = NavigationDecision.navigate;
    // url, main frame, subframe
    final cases = <(String, NavigationDecision, NavigationDecision)>[
      ('https://fsa.gov.kh/privacy', navigate, navigate),
      ('HTTPS://fsa.gov.kh/privacy?x=1#top', navigate, navigate),
      ('http://fsa.gov.kh/privacy', prevent, prevent),
      ('javascript:alert(1)', prevent, prevent),
      ('data:text/html,hello', prevent, prevent),
      ('file:///etc/passwd', prevent, prevent),
      ('intent://scan#Intent;scheme=zxing;end', prevent, prevent),
      ('myapp://open', prevent, prevent),
      ('tel:+85512345678', prevent, prevent),
      ('mailto:a@b.co', prevent, prevent),
      ('https:foo', prevent, prevent),
      ('https://', prevent, prevent),
      ('https:///privacy', prevent, prevent),
      ('about:blank', prevent, navigate),
      ('about:srcdoc', prevent, navigate),
      ('about:config', prevent, prevent),
      ('', prevent, prevent),
    ];
    for (final (url, main, sub) in cases) {
      test('"$url": main frame ${main.name}, subframe ${sub.name}', () {
        expect(legalNavigationDecision(url, isMainFrame: true), main);
        expect(legalNavigationDecision(url, isMainFrame: false), sub);
      });
    }
  });
}
