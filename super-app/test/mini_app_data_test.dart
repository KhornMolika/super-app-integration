import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_dispatcher.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/catalog/presentation/mini_app_availability.dart';
import 'package:mobile_super_app/features/mini_apps/data/mock_mini_apps.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_category.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_icon.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/regulators.dart';

import 'support/l10n.dart';

const _claims = MiniAppSummary(
  id: '1',
  appId: 'claims',
  name: 'Insurance Claims',
  nameKm: 'ទាមទារសំណង',
  description: 'Track a claim',
  category: 'insurance',
  regulator: 'irc',
  integrationMethod: 'MOCK',
);

void main() {
  test('displayName is the Khmer name in Khmer when there is one, else the name', () {
    expect(_claims.displayName(const Locale('km')), 'ទាមទារសំណង');
    expect(_claims.displayName(const Locale('en')), 'Insurance Claims');
    const noKm = MiniAppSummary(id: '2', appId: 'b', name: 'Shop', integrationMethod: 'WEBVIEW');
    expect(noKm.displayName(const Locale('km')), 'Shop');
  });

  test('matches the name, the Khmer name or the description, ignoring case', () {
    expect(_claims.matches('CLAIMS'), isTrue);
    expect(_claims.matches('សំណង'), isTrue);
    expect(_claims.matches('track'), isTrue);
    expect(_claims.matches(''), isTrue);
    expect(_claims.matches('zzz'), isFalse);
  });

  test('nameKm and regulator survive a JSON round-trip (the offline cache)', () {
    final parsed = MiniAppSummary.tryParse(_claims.toJson())!;
    expect(parsed.nameKm, 'ទាមទារសំណង');
    expect(parsed.regulator, 'irc');
    final bare = MiniAppSummary.tryParse({'appId': 'x', 'name': 'X', 'integrationMethod': 'WEBVIEW'})!;
    expect(bare.nameKm, isNull);
    expect(bare.regulator, isNull);
  });

  test('the widget spec and integration config come from the catalog and survive the cache', () {
    final app = MiniAppSummary.tryParse({
      'appId': 'miniapp_ams',
      'name': 'AMS',
      'integrationMethod': 'FLUTTER_PACKAGE',
      'widget': {'widgetClass': 'HrHomeWidget'},
      'integrationConfig': {'urlScheme': 'amsattendance://login'},
    })!;
    expect(app.widget?.widgetClass, 'HrHomeWidget');
    expect(app.widget?.viewId, isNull);
    expect(app.widget?.url, isNull);
    expect(app.integrationConfig, {'urlScheme': 'amsattendance://login'});
    final back = MiniAppSummary.tryParse(app.toJson())!;
    expect(back.widget?.widgetClass, 'HrHomeWidget');
    expect(back.integrationConfig, {'urlScheme': 'amsattendance://login'});
    expect(HomeWidgetSpec.fromJson(app.widget!.toJson())?.widgetClass, 'HrHomeWidget');

    final web = MiniAppSummary.tryParse({
      'appId': 'w',
      'integrationMethod': 'WEBVIEW',
      'widget': {'url': 'https://example.com/w'},
    })!;
    expect(web.widget?.url, 'https://example.com/w');
    final sdk = MiniAppSummary.tryParse({
      'appId': 's',
      'integrationMethod': 'NATIVE_SDK',
      'widget': {'viewId': 'hr_view'},
    })!;
    expect(sdk.widget?.viewId, 'hr_view');
  });

  test('an empty, malformed or old-shape widget parses to null', () {
    for (final widget in <Object?>[{}, 'x', {'type': 'hr_summary'}, {'widgetClass': ' '}, null]) {
      final app = MiniAppSummary.tryParse({'appId': 'x', 'integrationMethod': 'MOCK', 'widget': widget})!;
      expect(app.widget, isNull, reason: '$widget');
      expect(app.integrationConfig, isNull);
      expect(MiniAppSummary.tryParse(app.toJson())!.widget, isNull);
    }
    expect(HomeWidgetSpec.fromJson('x'), isNull);
    expect(HomeWidgetSpec.fromJson({}), isNull);
    expect(HomeWidgetSpec.fromJson({'type': 'hr_summary'}), isNull);
  });

  test('only the integration config keys the app reads are kept: no tokens, nested maps or non-strings', () {
    final app = MiniAppSummary.tryParse({
      'appId': 'miniapp_ams',
      'name': 'AMS',
      'integrationMethod': 'DEEP_LINK',
      'integrationConfig': {
        'urlScheme': 'amsattendance://login',
        'packageName': 'com.example.ams',
        'verificationToken': 'secret-1',
        'gitAccessToken': 'secret-2',
        'nested': {'deployKey': 'secret-3'},
        'webUrl': 42,
        'bundleUrl': '',
      },
    })!;
    const kept = {'urlScheme': 'amsattendance://login', 'packageName': 'com.example.ams'};
    expect(app.integrationConfig, kept);
    expect(app.toJson()['integrationConfig'], kept);
    expect(MiniAppSummary.tryParse(app.toJson())!.integrationConfig, kept);

    final onlySecrets = MiniAppSummary.tryParse({
      'appId': 'x',
      'integrationMethod': 'DEEP_LINK',
      'integrationConfig': {'verificationToken': 'secret-1', 'deployKey': 'secret-3'},
    })!;
    expect(onlySecrets.integrationConfig, isNull);
  });

  test("launching a catalog app passes its integration config on (a DEEP_LINK app's urlScheme)", () {
    const app = MiniAppSummary(
      id: '1',
      appId: 'miniapp_ams',
      name: 'AMS',
      integrationMethod: 'DEEP_LINK',
      integrationConfig: {'urlScheme': 'amsattendance://login'},
    );
    expect(MiniAppDispatcher.appMap(app)['integrationConfig'], {'urlScheme': 'amsattendance://login'});
    expect(MiniAppDispatcher.appMap({'appId': 'a'}), {'appId': 'a'});
  });

  test('every mock app has a Khmer name, a known category and regulator, its own icon and no logo', () {
    expect(mockMiniApps, hasLength(14));
    expect(mockMiniApps.map((a) => a.appId).toSet(), hasLength(14));
    for (final app in mockMiniApps) {
      expect(app.nameKm, isNotNull, reason: app.appId);
      expect(miniAppCategoryLabel(l10nKm, app.category), isNot(app.category), reason: app.appId);
      expect(regulatorLogo(app.regulator!), isNotNull, reason: app.appId);
      expect(miniAppOwnIcon(app.appId), isNotNull, reason: app.appId);
      expect(app.logo, isNull, reason: app.appId);
    }
    expect(mockMiniApps.map((a) => miniAppOwnIcon(a.appId)!.$1).toSet(), hasLength(14));
  });

  test("Home's first eight mock apps cover every regulator", () {
    expect(mockMiniApps.take(8).map((a) => a.regulator).toSet(), {'ftc', 'acar', 'irc', 'ssr', 'tr'});
  });

  test('regulators: a bundled logo and a translated name for each FSA organization key', () {
    for (final key in ['fsa', 'ftc', 'acar', 'irc', 'ssr', 'tr', 'iau', 'rpr', 'serc']) {
      final logo = regulatorLogo(key);
      expect(logo, isNotNull, reason: key);
      expect(File(logo!).existsSync(), isTrue, reason: key);
      expect(regulatorName(l10nEn, Regulator(key: key, name: 'x')), isNot('x'), reason: key);
    }
    expect(regulatorLogo('new'), isNull);
    expect(regulatorName(l10nEn, const Regulator(key: 'new', name: 'New Regulator')), 'New Regulator');
  });

  test('Regulator.fromJson lowercases the key and rejects entries without a key or name', () {
    final r = Regulator.fromJson({'key': ' IRC ', 'name': ' Insurance '})!;
    expect((r.key, r.name), ('irc', 'Insurance'));
    expect(Regulator.fromJson({'key': 'IRC'}), isNull);
    expect(Regulator.fromJson({'name': 'x', 'key': ''}), isNull);
    expect(Regulator.fromJson('IRC'), isNull);
  });

  testWidgets("MiniAppIcon shows a logo, else the app's own icon, else its category icon", (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: Column(children: [
        const MiniAppIcon(
          app: MiniAppSummary(
              id: 'a', appId: 'a', name: 'A', integrationMethod: 'MOCK', logo: 'assets/images/irc-regulator.png'),
        ),
        MiniAppIcon(app: mockMiniApps.firstWhere((a) => a.appId == 'mock.insurance-claims')),
        const MiniAppIcon(
          app: MiniAppSummary(id: 'c', appId: 'c', name: 'C', integrationMethod: 'MOCK', category: 'insurance'),
        ),
      ]),
    ));
    expect(find.byType(Image), findsOneWidget);
    expect(find.byIcon(miniAppOwnIcon('mock.insurance-claims')!.$1), findsOneWidget);
    expect(find.byIcon(Icons.health_and_safety_outlined), findsOneWidget);
  });

  test("launchable, unavailableReason and availableFrom parse and survive the cache", () {
    final blocked = MiniAppSummary.tryParse({
      "appId": "nfc_pay",
      "name": "NFC Pay",
      "launchable": false,
      "unavailableReason": "Unavailable until Super App v1.4.0",
      "availableFrom": "1.4.0",
    })!;
    expect(blocked.launchable, isFalse);
    expect(blocked.isUnavailable, isTrue);
    expect(blocked.unavailableReason, "Unavailable until Super App v1.4.0");
    expect(blocked.availableFrom, "1.4.0");
    final cached = MiniAppSummary.tryParse(blocked.toJson())!;
    expect(cached.launchable, isFalse);
    expect(cached.availableFrom, "1.4.0");

    // Older backends send no flag: the app stays launchable.
    final old = MiniAppSummary.tryParse({"appId": "a", "name": "A"})!;
    expect(old.launchable, isTrue);
    expect(old.availableFrom, isNull);
  });

  test("the unavailable message is localised and tolerates a v prefix", () {
    expect(miniAppUnavailableMessage(l10nEn, "1.4.0"), "Unavailable until Super App v1.4.0");
    expect(miniAppUnavailableMessage(l10nEn, "v1.4.0"), "Unavailable until Super App v1.4.0");
    expect(miniAppUnavailableMessage(l10nEn, null), "Unavailable until a future Super App release");
    expect(miniAppUnavailableMessage(l10nKm, "1.4.0"), l10nKm.miniAppUnavailableUntil("1.4.0"));
    expect(miniAppUnavailableMessage(l10nKm, "1.4.0"), isNot(contains("Unavailable")));
  });
}
