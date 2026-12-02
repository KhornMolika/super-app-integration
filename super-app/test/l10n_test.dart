import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/l10n/locale_controller.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';

Map<String, dynamic> _arb(String name) =>
    jsonDecode(File('lib/l10n/$name').readAsStringSync()) as Map<String, dynamic>;

Set<String> _keys(Map<String, dynamic> arb) =>
    arb.keys.where((k) => !k.startsWith('@')).toSet();

Set<String> _placeholders(String message) =>
    RegExp(r'\{(\w+)[,}]').allMatches(message).map((m) => m.group(1)!).toSet();

void main() {
  test('every English key exists in Khmer and vice versa, with the same placeholders', () {
    final en = _arb('app_en.arb');
    final km = _arb('app_km.arb');
    expect(_keys(km), _keys(en));
    for (final k in _keys(en)) {
      expect(_placeholders(km[k] as String), _placeholders(en[k] as String), reason: k);
    }
  });

  test('defaults to Khmer and persists the chosen locale', () async {
    final kv = InMemoryKeyValueStore();
    final c = ProviderContainer(overrides: [keyValueStoreProvider.overrideWithValue(kv)]);
    addTearDown(c.dispose);
    expect(c.read(localeProvider), const Locale('km'));
    await c.read(localeProvider.notifier).setLocale(const Locale('en'));
    expect(c.read(localeProvider), const Locale('en'));
    expect(kv.getString('pref.locale'), 'en');

    final c2 = ProviderContainer(overrides: [keyValueStoreProvider.overrideWithValue(kv)]);
    addTearDown(c2.dispose);
    expect(c2.read(localeProvider), const Locale('en'));
  });

  testWidgets('switching locale updates visible strings', (tester) async {
    final c = ProviderContainer(
        overrides: [keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore())]);
    addTearDown(c.dispose);
    await tester.pumpWidget(UncontrolledProviderScope(
      container: c,
      child: Consumer(
        builder: (context, ref, _) => MaterialApp(
          locale: ref.watch(localeProvider),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Builder(builder: (context) => Text(context.l10n.navHome)),
        ),
      ),
    ));
    expect(find.text('ទំព័រដើម'), findsOneWidget);
    await c.read(localeProvider.notifier).setLocale(const Locale('en'));
    await tester.pumpAndSettle();
    expect(find.text('Home'), findsOneWidget);
  });
}
