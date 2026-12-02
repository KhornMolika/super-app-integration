import 'dart:ui' show SemanticsAction;

import 'package:flutter/gestures.dart' show kLongPressTimeout;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/mini_apps/data/mock_mini_apps.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_layout.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_routes.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_grid_tile.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_layout_screen.dart';

import 'support/catalog_fixture.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';
import 'support/pull_to_refresh.dart';

const _apps = [
  MiniAppSummary(
      id: '1', appId: 'licence-apply', name: 'Licence application', nameKm: 'ពាក្យសុំអាជ្ញាបណ្ណ',
      category: 'licensing', regulator: 'ftc', integrationMethod: 'WEBVIEW'),
  MiniAppSummary(
      id: '2', appId: 'licence-renew', name: 'Licence renewal', nameKm: 'បន្តអាជ្ញាបណ្ណ',
      category: 'licensing', regulator: 'ftc', integrationMethod: 'WEBVIEW'),
  MiniAppSummary(
      id: '3', appId: 'claims', name: 'Insurance claims', nameKm: 'ទាមទារសំណង',
      category: 'insurance', regulator: 'irc', integrationMethod: 'WEBVIEW'),
];

/// Signs in, saves [hidden], then opens the screen from a home route (so Back
/// and Save have somewhere to return to). The backend serves [apps], or what
/// [catalog] gives at the time.
Future<ProviderContainer> _pump(
  WidgetTester tester, {
  Set<String> hidden = const {},
  List<MiniAppSummary> apps = _apps,
  List<MiniAppSummary> Function()? catalog,
  Locale locale = testLocale,
  Size size = const Size(700, 900),
  double textScale = 1.0,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(overrides: [
    keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore()),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(
        FakeAdapter((r) => r.path.endsWith('/mobile/mini-apps') ? catalogReply(catalog?.call() ?? apps) : FakeReply(204))),
  ]);
  addTearDown(c.dispose);
  await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
  await c.read(miniAppLayoutProvider.notifier).save(hidden);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp.router(
      locale: locale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      routerConfig: GoRouter(routes: [
        GoRoute(
          path: '/',
          builder: (context, _) => Scaffold(
            body: Center(
              child: TextButton(onPressed: () => context.push(MiniAppRoutes.layout), child: const Text('open')),
            ),
          ),
        ),
        ...miniAppRoutes,
      ]),
    ),
  ));
  await tester.pumpAndSettle();
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  return c;
}

Finder _inShown(String name) =>
    find.descendant(of: find.byKey(const ValueKey('layoutShown')), matching: find.text(name));
Finder _inHidden(String name) =>
    find.descendant(of: find.byKey(const ValueKey('layoutHidden')), matching: find.text(name));

Finder _shownSection() => find.byKey(const ValueKey('layoutShown'));

/// Names in a section, top-left to bottom-right.
List<String> _namesIn(WidgetTester tester, Finder section) {
  final texts = find.descendant(of: section, matching: find.byType(Text)).evaluate().toList()
    ..sort((a, b) {
      final pa = tester.getTopLeft(find.byWidget(a.widget));
      final pb = tester.getTopLeft(find.byWidget(b.widget));
      return pa.dy != pb.dy ? pa.dy.compareTo(pb.dy) : pa.dx.compareTo(pb.dx);
    });
  return [for (final t in texts) (t.widget as Text).data!];
}

/// Long-presses [from], drags it to [to] and lets go.
Future<void> _drag(WidgetTester tester, Finder from, Offset to) async {
  final gesture = await tester.startGesture(tester.getCenter(from));
  await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
  await gesture.moveBy(const Offset(0, 8));
  await tester.pump();
  await gesture.moveTo(to);
  await tester.pump();
  await gesture.up();
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('pulling down refetches the catalog and keeps the unsaved changes', (tester) async {
    var apps = _apps.take(2).toList();
    await _pump(tester, catalog: () => apps);
    await tester.tap(_inShown('Licence renewal'));
    await tester.pumpAndSettle();
    expect(_inHidden('Licence renewal'), findsOneWidget);

    apps = _apps;
    await pullDown(tester, find.byType(ListView));
    await tester.pumpAndSettle();
    expect(_inShown('Insurance claims'), findsOneWidget);
    expect(_inHidden('Licence renewal'), findsOneWidget);
  }, variant: bothPlatforms);

  testWidgets('apps on the tab carry a minus badge, hidden ones a plus badge', (tester) async {
    await _pump(tester, hidden: {'claims'});
    expect(find.text(l10nEn.miniAppsLayoutSettings), findsOneWidget);
    expect(_inShown('Licence application'), findsOneWidget);
    expect(_inShown('Licence renewal'), findsOneWidget);
    expect(_inHidden('Insurance claims'), findsOneWidget);
    expect(find.byIcon(Icons.remove), findsNWidgets(2));
    expect(find.byIcon(Icons.add), findsOneWidget);
  });

  testWidgets('tapping a tile or its badge moves the app to the other section', (tester) async {
    await _pump(tester);
    await tester.tap(find.text('Licence application'));
    await tester.pumpAndSettle();
    expect(_inHidden('Licence application'), findsOneWidget);
    expect(_inShown('Licence application'), findsNothing);
    await tester.tap(find.byIcon(Icons.add));
    await tester.pumpAndSettle();
    expect(_inShown('Licence application'), findsOneWidget);
    expect(_inHidden('Licence application'), findsNothing);
    expect(find.text(l10nEn.miniAppsNoHiddenApps), findsOneWidget);
  });

  testWidgets('a moved app shrinks out of one section and grows into the other; the rest slide over',
      (tester) async {
    await _pump(tester);
    final renewalBefore = tester.getTopLeft(_inShown('Licence renewal'));
    final saveBefore = tester.getTopLeft(find.text(l10nEn.miniAppsLayoutSave)).dy;
    await tester.tap(find.text('Licence application'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 140));

    // Halfway: the app is in both sections, fading; its neighbour is on its way.
    double opacity(Finder f) =>
        tester.widget<FadeTransition>(find.ancestor(of: f, matching: find.byType(FadeTransition)).first).opacity.value;
    expect(opacity(_inShown('Licence application')), inExclusiveRange(0, 1));
    expect(opacity(_inHidden('Licence application')), inExclusiveRange(0, 1));
    final renewalMid = tester.getTopLeft(_inShown('Licence renewal'));
    expect(renewalMid.dx, lessThan(renewalBefore.dx));

    await tester.pumpAndSettle();
    expect(_inShown('Licence application'), findsNothing);
    expect(_inHidden('Licence application'), findsOneWidget);
    expect(tester.getTopLeft(_inShown('Licence renewal')).dx, lessThan(renewalMid.dx));
    // The hidden section grew from its empty message to a row of tiles.
    expect(tester.getTopLeft(find.text(l10nEn.miniAppsLayoutSave)).dy, greaterThan(saveBefore));
  });

  testWidgets('a leaving tile takes no taps and is hidden from screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
    await tester.tap(find.text('Licence application'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.semantics.byLabel(l10nEn.miniAppsHideApp('Licence application')), findsNothing);
    await tester.tap(_inShown('Licence application'), warnIfMissed: false);
    await tester.pumpAndSettle();
    // The tap on the leaving copy did nothing: the app is still hidden.
    expect(_inHidden('Licence application'), findsOneWidget);
    expect(_inHidden('Licence renewal'), findsNothing);
    expect(find.semantics.byLabel(l10nEn.miniAppsShowApp('Licence application')), findsOneWidget);
    handle.dispose();
  });

  testWidgets('dragging a hidden app onto a tab tile shows it in that place; Save keeps both', (tester) async {
    final c = await _pump(tester, hidden: {'claims'});
    await _drag(tester, _inHidden('Insurance claims'), tester.getCenter(_inShown('Licence renewal')));
    expect(_namesIn(tester, _shownSection()), ['Licence application', 'Insurance claims', 'Licence renewal']);
    expect(_inHidden('Insurance claims'), findsNothing);
    expect(find.text(l10nEn.miniAppsNoHiddenApps), findsOneWidget);
    // Nothing is saved before Save.
    expect(c.read(miniAppLayoutProvider), {'claims'});
    expect(c.read(miniAppOrderProvider), isEmpty);

    await tester.tap(find.text(l10nEn.miniAppsLayoutSave));
    await tester.pumpAndSettle();
    expect(c.read(miniAppLayoutProvider), isEmpty);
    expect(c.read(miniAppOrderProvider), ['licence-apply', 'claims', 'licence-renew']);
  });

  testWidgets('dragging a tab app onto a hidden tile hides it', (tester) async {
    await _pump(tester, hidden: {'claims'});
    await _drag(tester, _inShown('Licence application'), tester.getCenter(_inHidden('Insurance claims')));
    expect(_inShown('Licence application'), findsNothing);
    expect(_inHidden('Licence application'), findsOneWidget);
  });

  testWidgets('an app can be dropped on the free space of the other section', (tester) async {
    await _pump(tester);
    // Onto the Hidden apps heading.
    await _drag(tester, _inShown('Licence application'), tester.getCenter(find.text(l10nEn.miniAppsHiddenSection)));
    expect(_inHidden('Licence application'), findsOneWidget);
    // Back onto the tab's heading: it goes last.
    await _drag(tester, _inHidden('Licence application'), tester.getCenter(find.text(l10nEn.homeMiniAppsSection)));
    expect(_namesIn(tester, _shownSection()), ['Licence renewal', 'Insurance claims', 'Licence application']);
  });

  testWidgets('with every app hidden, one can be dragged onto the empty tab section', (tester) async {
    await _pump(tester, hidden: {'licence-apply', 'licence-renew', 'claims'});
    await _drag(tester, _inHidden('Insurance claims'), tester.getCenter(find.text(l10nEn.miniAppsNoVisibleApps)));
    expect(_inShown('Insurance claims'), findsOneWidget);
    expect(find.text(l10nEn.miniAppsNoVisibleApps), findsNothing);
  });

  testWidgets('dropping on the own section\'s free space changes nothing', (tester) async {
    await _pump(tester);
    await _drag(tester, _inShown('Licence application'), tester.getCenter(find.text(l10nEn.homeMiniAppsSection)));
    expect(_namesIn(tester, _shownSection()), ['Licence application', 'Licence renewal', 'Insurance claims']);
  });

  testWidgets('dragging within the tab section reorders it; Back discards the order', (tester) async {
    final c = await _pump(tester);
    await _drag(tester, _inShown('Insurance claims'), tester.getCenter(_inShown('Licence application')));
    expect(_namesIn(tester, _shownSection()), ['Insurance claims', 'Licence application', 'Licence renewal']);
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(c.read(miniAppOrderProvider), isEmpty);
  });

  testWidgets('dragging near the top edge scrolls the list up', (tester) async {
    await _pump(tester,
        apps: mockMiniApps,
        hidden: {'mock.complaints'},
        size: const Size(360, 600));
    final list = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(_inHidden('Complaints'), 200, scrollable: list);
    await tester.pumpAndSettle();
    final before = tester.state<ScrollableState>(list).position.pixels;
    expect(before, greaterThan(0));

    final gesture = await tester.startGesture(tester.getCenter(_inHidden('Complaints')));
    await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
    await gesture.moveBy(const Offset(0, 8));
    await tester.pump();
    await gesture.moveTo(const Offset(180, 100));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(tester.state<ScrollableState>(list).position.pixels, lessThan(before));
    await gesture.up();
    await tester.pumpAndSettle();
  });

  testWidgets('search filters both sections', (tester) async {
    await _pump(tester, hidden: {'claims'});
    await tester.enterText(find.byType(TextField), 'licence');
    await tester.pumpAndSettle();
    expect(_inShown('Licence application'), findsOneWidget);
    expect(find.text('Insurance claims'), findsNothing);
    expect(find.text(l10nEn.miniAppsNoHiddenApps), findsOneWidget);
  });

  testWidgets('Save keeps the layout, goes back and says so', (tester) async {
    final c = await _pump(tester);
    await tester.tap(find.text('Insurance claims'));
    await tester.pump();
    await tester.tap(find.text(l10nEn.miniAppsLayoutSave));
    await tester.pumpAndSettle();
    expect(find.byType(MiniAppLayoutScreen), findsNothing);
    expect(find.text(l10nEn.miniAppsLayoutSaved), findsOneWidget);
    expect(c.read(miniAppLayoutProvider), {'claims'});
    expect(c.read(cacheStoreProvider).read('user-1', MiniAppLayoutController.cacheKey)?.data, ['claims']);
  });

  testWidgets('Back without saving discards the changes', (tester) async {
    final c = await _pump(tester);
    await tester.tap(find.text('Insurance claims'));
    await tester.pump();
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(c.read(miniAppLayoutProvider), isEmpty);
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(_inShown('Insurance claims'), findsOneWidget);
  });

  testWidgets('with every app hidden, the tab section says so', (tester) async {
    await _pump(tester, hidden: {'licence-apply', 'licence-renew', 'claims'});
    expect(find.text(l10nEn.miniAppsNoVisibleApps), findsOneWidget);
  });

  testWidgets('names follow the app language', (tester) async {
    await _pump(tester, locale: const Locale('km'));
    expect(find.text('ទាមទារសំណង'), findsOneWidget);
    expect(find.text(l10nKm.miniAppsLayoutSettings), findsOneWidget);
  });

  for (final scale in [1.0, 2.0]) {
    testWidgets('Khmer, 360 dp, text scale $scale: no overflow with the shipped apps', (tester) async {
      await _pump(tester,
          apps: mockMiniApps,
          hidden: {'mock.complaints', 'mock.appointments'},
          locale: const Locale('km'),
          size: const Size(360, 780),
          textScale: scale);
      expect(find.byType(MiniAppLayoutScreen), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('every tappable element has a label for screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, hidden: {'claims'});
    expect(
      find.semantics.byPredicate((n) {
        final data = n.getSemanticsData();
        // A tooltip is also an accessible name (icon buttons expose theirs that way).
        return data.hasAction(SemanticsAction.tap) && data.label.isEmpty && data.tooltip.isEmpty;
      }),
      findsNothing,
    );
    handle.dispose();
  });

  testWidgets('edit tiles fill their grid cells whatever the name length', (tester) async {
    await _pump(tester, apps: const [
      MiniAppSummary(id: 's', appId: 's', name: 'S', integrationMethod: 'WEBVIEW'),
      MiniAppSummary(id: 'l', appId: 'l', name: 'A much longer app name', integrationMethod: 'WEBVIEW')
    ]);
    final shortTileWidth = tester.getSize(find.ancestor(of: find.text('S'), matching: find.byType(MiniAppGridTile))).width;
    final longTileWidth = tester.getSize(find.ancestor(of: find.text('A much longer app name'), matching: find.byType(MiniAppGridTile))).width;
    expect(shortTileWidth, longTileWidth);
  });
}
