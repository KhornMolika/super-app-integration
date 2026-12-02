import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_dispatcher.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_routes.dart';

import 'support/catalog_fixture.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';
import 'support/pull_to_refresh.dart';

const _apps = [
  MiniAppSummary(
      id: '1',
      appId: 'claims',
      name: 'Insurance claims',
      description: 'Follow a claim',
      regulator: 'irc',
      integrationMethod: 'WEBVIEW'),
  MiniAppSummary(id: '2', appId: 'policies', name: 'My policies', regulator: 'irc', integrationMethod: 'WEBVIEW'),
  MiniAppSummary(id: '3', appId: 'trusts', name: 'Trust registry', regulator: 'tr', integrationMethod: 'WEBVIEW'),
];

class _RecordingDispatcher extends MiniAppDispatcher {
  _RecordingDispatcher(super.ref, this.opened);
  final List<String> opened;

  @override
  Future<void> open(BuildContext context, dynamic appInput) async => opened.add((appInput as MiniAppSummary).appId);
}

/// Opens [key]'s screen with the backend serving [_apps] (or what [apps]
/// gives at the time) and two regulators.
Future<List<String>> _pump(
  WidgetTester tester,
  String key, {
  bool catalogFails = false,
  List<MiniAppSummary> Function()? apps,
}) async {
  final opened = <String>[];
  final c = ProviderContainer(overrides: [
    keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore()),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    miniAppDispatcherProvider.overrideWith((ref) => _RecordingDispatcher(ref, opened)),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) {
      if (r.path.endsWith('/mobile/regulators')) return regulatorsReply(['ftc', 'irc', 'tr']);
      if (r.path.endsWith('/mobile/mini-apps')) return catalogFails ? FakeReply(500) : catalogReply(apps?.call() ?? _apps);
      return FakeReply(204);
    })),
  ]);
  addTearDown(c.dispose);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp.router(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      routerConfig: GoRouter(initialLocation: MiniAppRoutes.regulator(key), routes: miniAppRoutes),
    ),
  ));
  await tester.pumpAndSettle();
  return opened;
}

/// Row titles, top to bottom.
List<String> _rows(WidgetTester tester) => [
      for (final t in tester.widgetList<ListTile>(find.byType(ListTile))) (t.title! as Text).data!,
    ];

void main() {
  testWidgets("shows the organization's name and only its apps", (tester) async {
    await _pump(tester, 'irc');
    // App bar and header card.
    expect(find.text(l10nEn.regulatorNameIrc), findsNWidgets(2));
    expect(_rows(tester), ['Insurance claims', 'My policies']);
  });

  testWidgets('one app per row: the name as title, the description (if any) as subtitle', (tester) async {
    await _pump(tester, 'irc');
    final claims = tester.widget<ListTile>(find.byKey(const ValueKey('regulatorApp:claims')));
    expect((claims.subtitle! as Text).data, 'Follow a claim');
    final policies = tester.widget<ListTile>(find.byKey(const ValueKey('regulatorApp:policies')));
    expect(policies.subtitle, isNull);
    final first = tester.getRect(find.byKey(const ValueKey('regulatorApp:claims')));
    final second = tester.getRect(find.byKey(const ValueKey('regulatorApp:policies')));
    expect(second.top, greaterThan(first.bottom));
    expect(second.left, first.left);
  });

  testWidgets('tapping an app launches it', (tester) async {
    final opened = await _pump(tester, 'irc');
    await tester.tap(find.text('My policies'));
    await tester.pump();
    expect(opened, ['policies']);
  });

  testWidgets('an organization without apps says so', (tester) async {
    await _pump(tester, 'ftc');
    expect(find.byType(ListTile), findsNothing);
    expect(find.text(l10nEn.regulatorAppsEmpty), findsOneWidget);
  });

  testWidgets('an organization missing from the regulator list is named by its key', (tester) async {
    await _pump(tester, 'new');
    expect(find.text('NEW'), findsNWidgets(2));
    expect(find.text(l10nEn.regulatorAppsEmpty), findsOneWidget);
  });

  testWidgets('pulling down refetches the catalog: a newly approved app appears', (tester) async {
    var apps = _apps.take(1).toList();
    await _pump(tester, 'irc', apps: () => apps);
    expect(_rows(tester), ['Insurance claims']);
    apps = _apps;
    await pullDown(tester);
    await tester.pumpAndSettle();
    expect(_rows(tester), ['Insurance claims', 'My policies']);
  }, variant: bothPlatforms);

  testWidgets('a catalog failure offers Retry', (tester) async {
    await _pump(tester, 'irc', catalogFails: true);
    expect(find.text(l10nEn.commonRetry), findsOneWidget);
    expect(find.byType(ListTile), findsNothing);
  });
}
