import 'dart:ui' show SemanticsAction;

import 'package:flutter/cupertino.dart' show CupertinoActivityIndicator;
import 'package:flutter/foundation.dart' show defaultTargetPlatform;
import 'package:flutter/gestures.dart' show kLongPressTimeout;
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart' show CustomSemanticsAction, SemanticsNode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/widgets/filter_controls.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_tile.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_dispatcher.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/features/mini_apps/data/mock_mini_apps.dart';
import 'package:mobile_super_app/features/mini_apps/data/regulator_repository.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_layout.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_routes.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_layout_screen.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_apps_tab.dart';

import 'support/catalog_fixture.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';
import 'support/pull_to_refresh.dart';

const _apps = [
  MiniAppSummary(
      id: '1', appId: 'licence-apply', name: 'Licence application', nameKm: 'ពាក្យសុំអាជ្ញាបណ្ណ',
      description: 'Apply for a new licence', category: 'licensing', regulator: 'ftc', integrationMethod: 'WEBVIEW'),
  MiniAppSummary(
      id: '2', appId: 'licence-renew', name: 'Licence renewal', nameKm: 'បន្តអាជ្ញាបណ្ណ',
      description: 'Renew an existing licence', category: 'licensing', regulator: 'ftc', integrationMethod: 'WEBVIEW'),
  MiniAppSummary(
      id: '3', appId: 'claims', name: 'Insurance claims', nameKm: 'ទាមទារសំណង',
      description: 'Follow a claim', category: 'insurance', regulator: 'irc', integrationMethod: 'WEBVIEW'),
];

/// `GET /mobile/regulators` as the backend answers it: FTC, then by name.
const _regulatorKeys = ['ftc', 'acar', 'irc', 'rpr', 'serc', 'ssr', 'tr'];

/// The backend: [apps] as the catalog (a 500 while [catalogFails] says so)
/// and [regulators], by default [_regulatorKeys], as the regulator list.
FakeReply Function(RecordedRequest) _serve({
  List<MiniAppSummary> apps = _apps,
  FakeReply? regulators,
  bool Function()? catalogFails,
}) =>
    (r) {
      if (r.path.endsWith('/mobile/regulators')) {
        return regulators ??
            FakeReply(200, {
              'items': [
                for (final k in _regulatorKeys) {'key': k.toUpperCase(), 'name': 'Org $k'},
              ],
            });
      }
      if (r.path.endsWith('/mobile/mini-apps')) {
        return (catalogFails?.call() ?? false) ? FakeReply(500) : catalogReply(apps);
      }
      return FakeReply(204);
    };

/// Records the apps opened instead of launching them.
class _RecordingDispatcher extends MiniAppDispatcher {
  _RecordingDispatcher(super.ref, this.opened);
  final List<String> opened;

  @override
  Future<void> open(BuildContext context, dynamic appInput) async => opened.add((appInput as MiniAppSummary).appId);
}

class _Harness {
  _Harness(this.container);
  final ProviderContainer container;
  final opened = <String>[];
  int accountTaps = 0;
}

Future<_Harness> _pump(
  WidgetTester tester, {
  Set<String> hidden = const {},
  FakeReply Function(RecordedRequest)? api,
  InMemoryKeyValueStore? kv,
  Locale locale = testLocale,
  Size size = const Size(700, 900),
  double textScale = 1.0,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  late final _Harness h;
  final c = ProviderContainer(overrides: [
    miniAppDispatcherProvider.overrideWith((ref) => _RecordingDispatcher(ref, h.opened)),
    keyValueStoreProvider.overrideWithValue(kv ?? InMemoryKeyValueStore()),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter(api ?? _serve())),
  ]);
  addTearDown(c.dispose);
  h = _Harness(c);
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
          builder: (_, _) => Scaffold(body: MiniAppsTab(onOpenAccount: () => h.accountTaps++)),
        ),
        ...miniAppRoutes,
      ]),
    ),
  ));
  await tester.pumpAndSettle();
  return h;
}

Future<void> _search(WidgetTester tester, String query) async {
  await tester.enterText(find.byType(TextField), query);
  await tester.pumpAndSettle();
}

Finder _tile(String name) => find.ancestor(of: find.text(name), matching: find.byType(WorkspaceTile));

/// Grid names, top-left to bottom-right.
List<String> _gridOrder(WidgetTester tester) {
  final tiles = tester.widgetList<WorkspaceTile>(find.byType(WorkspaceTile)).toList()
    ..sort((a, b) {
      final pa = tester.getTopLeft(find.byWidget(a));
      final pb = tester.getTopLeft(find.byWidget(b));
      return pa.dy != pb.dy ? pa.dy.compareTo(pb.dy) : pa.dx.compareTo(pb.dx);
    });
  return [for (final t in tiles) t.app.name];
}

/// Long-presses [from], drags it over [to] and lets go.
Future<void> _drag(WidgetTester tester, Finder from, Finder to) async {
  final gesture = await tester.startGesture(tester.getCenter(from));
  await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
  await gesture.moveBy(const Offset(0, 8));
  await tester.pump();
  await gesture.moveTo(tester.getCenter(to));
  await tester.pump();
  await gesture.up();
  await tester.pumpAndSettle();
}

Future<void> _openFilter(WidgetTester tester, [AppLocalizations? l]) async {
  await tester.tap(find.byTooltip((l ?? l10nEn).miniAppsFilterTooltip));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('green header, Regulators row and every app in one flat grid', (tester) async {
    await _pump(tester);
    expect(find.byType(FsaSliverAppBar), findsOneWidget);
    expect(find.text(l10nEn.regulatorsHeading), findsOneWidget);
    for (final r in _regulatorKeys) {
      expect(find.byKey(ValueKey('regulator:$r')), findsOneWidget, reason: r);
    }
    for (final name in ['Licence application', 'Licence renewal', 'Insurance claims']) {
      expect(find.text(name), findsOneWidget, reason: name);
    }
    // No category sections or chips any more.
    expect(find.text(l10nEn.miniAppCategoryLicensing), findsNothing);
    expect(find.byType(ChoiceChip), findsNothing);
  });

  testWidgets('the header person button opens the Account tab', (tester) async {
    final h = await _pump(tester);
    await tester.tap(find.byTooltip(l10nEn.homeAccountTooltip));
    expect(h.accountTaps, 1);
  });

  testWidgets('search matches the name, the Khmer name or the description', (tester) async {
    await _pump(tester);
    await _search(tester, 'RENEWAL');
    expect(find.text('Licence renewal'), findsOneWidget);
    expect(find.text('Licence application'), findsNothing);
    await _search(tester, 'សំណង');
    expect(find.text('Insurance claims'), findsOneWidget);
    expect(find.text('Licence renewal'), findsNothing);
    await _search(tester, 'follow');
    expect(find.text('Insurance claims'), findsOneWidget);
    await _search(tester, 'zzz');
    expect(find.text(l10nEn.homeNoSearchResults), findsOneWidget);
  });

  testWidgets('the filter sheet lists regulators and service types; Apply filters, the button shows a dot',
      (tester) async {
    await _pump(tester);
    final dot = find.byKey(const ValueKey('miniAppsFilterDot'));
    expect(dot, findsNothing);

    await _openFilter(tester);
    expect(find.text(l10nEn.miniAppsFilterTitle), findsOneWidget);
    expect(find.text(l10nEn.miniAppsFilterRegulators), findsOneWidget);
    expect(find.text(l10nEn.miniAppsFilterServiceType), findsOneWidget);
    for (final r in _regulatorKeys) {
      expect(find.byKey(ValueKey('filterRegulator:$r')), findsOneWidget, reason: r);
    }
    // Service types come from the catalog's categories.
    expect(find.widgetWithText(FilterChip, l10nEn.miniAppCategoryLicensing), findsOneWidget);
    expect(find.widgetWithText(FilterChip, l10nEn.miniAppCategoryInsurance), findsOneWidget);

    await tester.tap(find.widgetWithText(FilterChip, l10nEn.miniAppCategoryInsurance));
    await tester.pump();
    await tester.tap(find.text(l10nEn.miniAppsFilterApply));
    await tester.pumpAndSettle();
    expect(find.text('Insurance claims'), findsOneWidget);
    expect(find.text('Licence application'), findsNothing);
    expect(dot, findsOneWidget);

    // Reopening shows the applied choice; clearing it and applying shows all.
    await _openFilter(tester);
    expect(tester.widget<FilterChip>(find.widgetWithText(FilterChip, l10nEn.miniAppCategoryInsurance)).selected,
        isTrue);
    await tester.tap(find.widgetWithText(FilterChip, l10nEn.miniAppCategoryInsurance));
    await tester.pump();
    await tester.tap(find.text(l10nEn.miniAppsFilterApply));
    await tester.pumpAndSettle();
    expect(find.text('Licence application'), findsOneWidget);
    expect(dot, findsNothing);
  });

  testWidgets('regulator checkboxes filter by any of the ticked regulators', (tester) async {
    await _pump(tester);
    await _openFilter(tester);
    await tester.tap(find.byKey(const ValueKey('filterRegulator:irc')));
    await tester.pump();
    await tester.tap(find.text(l10nEn.miniAppsFilterApply));
    await tester.pumpAndSettle();
    expect(find.text('Insurance claims'), findsOneWidget);
    expect(find.text('Licence application'), findsNothing);

    await _openFilter(tester);
    await tester.tap(find.byKey(const ValueKey('filterRegulator:ftc')));
    await tester.pump();
    await tester.tap(find.text(l10nEn.miniAppsFilterApply));
    await tester.pumpAndSettle();
    expect(find.text('Insurance claims'), findsOneWidget);
    expect(find.text('Licence application'), findsOneWidget);
  });

  testWidgets('Cancel closes the sheet without applying the changes', (tester) async {
    await _pump(tester);
    await _openFilter(tester);
    await tester.tap(find.byKey(const ValueKey('filterRegulator:irc')));
    await tester.pump();
    await tester.tap(find.text(l10nEn.commonCancel));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.miniAppsFilterTitle), findsNothing);
    expect(find.text('Licence application'), findsOneWidget);
    expect(find.byKey(const ValueKey('miniAppsFilterDot')), findsNothing);
  });

  testWidgets('the Regulators row and the sheet share one regulator filter', (tester) async {
    await _pump(tester);
    await tester.tap(find.byKey(const ValueKey('regulator:irc')));
    await tester.pump();
    await _openFilter(tester);
    expect(tester.widget<CheckboxListTile>(find.byKey(const ValueKey('filterRegulator:irc'))).value, isTrue);
    expect(tester.widget<CheckboxListTile>(find.byKey(const ValueKey('filterRegulator:ftc'))).value, isFalse);
  });

  testWidgets('in Khmer, regulators in the sheet are subtitled with their English names', (tester) async {
    await _pump(tester, locale: const Locale('km'));
    await _openFilter(tester, l10nKm);
    expect(find.text(l10nKm.miniAppsFilterTitle), findsOneWidget);
    expect(find.text(l10nKm.regulatorNameIrc), findsOneWidget);
    expect(find.text(l10nEn.regulatorNameIrc), findsOneWidget);
  });

  testWidgets('the search field, filter button, Regulators row, link and grid share their edges', (tester) async {
    await _pump(tester, size: const Size(440, 900));
    final button = tester.getRect(find.byTooltip(l10nEn.miniAppsFilterTooltip));
    final field = tester.getRect(find.byType(FilterSearchField));
    expect(button.height, field.height);
    expect(button.width, button.height);
    expect(button.top, field.top);

    final right = button.right;
    // The fourth card ends the first row.
    expect(tester.getRect(find.byKey(const ValueKey('regulator:rpr'))).right, right);
    expect(tester.getRect(find.byKey(const ValueKey('regulator:ftc'))).left, field.left);
    expect(tester.getRect(find.text(l10nEn.miniAppsLayoutSettings)).right, right);
  });

  testWidgets('regulators come from the backend, FTC first, four per row like Home', (tester) async {
    await _pump(tester, size: const Size(320, 700));
    final rects = [for (final k in _regulatorKeys) tester.getRect(find.byKey(ValueKey('regulator:$k')))];
    expect(rects.first.left, 16);
    expect(rects[3].right, 320 - 16);
    // Square cards with 12 px gaps; the fifth starts the second row.
    expect(rects.first.width, (320 - 32 - 3 * 12) / 4);
    expect(rects.first.height, rects.first.width);
    expect(rects[4].left, rects.first.left);
    expect(rects[4].top, rects.first.bottom + 12);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a regulator the app has no translation or logo for shows its backend name and an icon',
      (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester,
        api: _serve(
            regulators: FakeReply(200, {
          'items': [
            {'key': 'NEW', 'name': 'New Regulator'},
            {'name': 'No key'},
          ],
        })));
    final card = find.byKey(const ValueKey('regulator:new'));
    expect(card, findsOneWidget);
    expect(find.byKey(const ValueKey('regulator:')), findsNothing);
    expect(find.descendant(of: card, matching: find.byIcon(Icons.account_balance_outlined)), findsOneWidget);
    expect(find.bySemanticsLabel('New Regulator'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('when the regulators fail to load, the last list kept on the device shows', (tester) async {
    final kv = InMemoryKeyValueStore();
    await kv.setString(RegulatorRepository.cacheKey, '[{"key":"irc","name":"Org irc"},{"key":"tr","name":"Org tr"}]');
    await _pump(tester, kv: kv, api: _serve(regulators: FakeReply(500)));
    expect(find.text(l10nEn.regulatorsHeading), findsOneWidget);
    expect(find.byKey(const ValueKey('regulator:irc')), findsOneWidget);
    expect(find.byKey(const ValueKey('regulator:tr')), findsOneWidget);
    expect(find.byKey(const ValueKey('regulator:ftc')), findsNothing);
  });

  testWidgets('when the regulators fail to load and none were kept, the tab and the sheet go without them', (tester) async {
    await _pump(tester, api: _serve(regulators: FakeReply(500)));
    expect(find.text(l10nEn.regulatorsHeading), findsNothing);
    expect(find.text('Licence application'), findsOneWidget);
    await _openFilter(tester);
    expect(find.text(l10nEn.miniAppsFilterRegulators), findsNothing);
    expect(find.text(l10nEn.miniAppsFilterServiceType), findsOneWidget);
  });

  testWidgets('a regulator card filters to its apps; tapping it again clears', (tester) async {
    await _pump(tester);
    await tester.tap(find.byKey(const ValueKey('regulator:irc')));
    await tester.pumpAndSettle();
    expect(find.text('Insurance claims'), findsOneWidget);
    expect(find.text('Licence application'), findsNothing);
    await tester.tap(find.byKey(const ValueKey('regulator:irc')));
    await tester.pumpAndSettle();
    expect(find.text('Licence application'), findsOneWidget);
  });

  testWidgets('a regulator card is a labelled, selectable button for screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
    final label = l10nEn.regulatorNameIrc;
    expect(
      tester.getSemantics(find.bySemanticsLabel(label)),
      matchesSemantics(
        label: label,
        isButton: true,
        hasTapAction: true,
        hasSelectedState: true,
      ),
    );
    tester.semantics.tap(find.semantics.byLabel(label));
    await tester.pumpAndSettle();
    expect(find.text('Insurance claims'), findsOneWidget);
    expect(find.text('Licence application'), findsNothing);
    handle.dispose();
  });

  testWidgets('hidden apps are left out; with all hidden the tab says so', (tester) async {
    final h = await _pump(tester, hidden: {'claims'});
    expect(find.text('Insurance claims'), findsNothing);
    expect(find.text('Licence application'), findsOneWidget);
    await h.container.read(miniAppLayoutProvider.notifier).save({'licence-apply', 'licence-renew', 'claims'});
    await tester.pump();
    expect(find.text(l10nEn.miniAppsAllHidden), findsOneWidget);
  });

  testWidgets('App layout settings opens the settings screen; saving there updates the tab', (tester) async {
    await _pump(tester);
    await tester.tap(find.text(l10nEn.miniAppsLayoutSettings));
    await tester.pumpAndSettle();
    expect(find.byType(MiniAppLayoutScreen), findsOneWidget);
    await tester.tap(find.text('Insurance claims'));
    await tester.pump();
    await tester.tap(find.text(l10nEn.miniAppsLayoutSave));
    await tester.pumpAndSettle();
    expect(find.byType(MiniAppLayoutScreen), findsNothing);
    expect(find.text('Insurance claims'), findsNothing);
    expect(find.text('Licence application'), findsOneWidget);
  });

  testWidgets('dragging a tile onto another moves it there', (tester) async {
    final h = await _pump(tester);
    expect(_gridOrder(tester), ['Licence application', 'Licence renewal', 'Insurance claims']);
    await _drag(tester, _tile('Insurance claims'), _tile('Licence application'));
    expect(_gridOrder(tester), ['Insurance claims', 'Licence application', 'Licence renewal']);
    expect(h.container.read(miniAppOrderProvider), ['claims', 'licence-apply', 'licence-renew']);
    // Opening App layout settings shows the same order.
    await tester.tap(find.text(l10nEn.miniAppsLayoutSettings));
    await tester.pumpAndSettle();
    final settings = find.byKey(const ValueKey('layoutShown'));
    expect(
      tester.getTopLeft(find.descendant(of: settings, matching: find.text('Insurance claims'))).dx,
      lessThan(tester.getTopLeft(find.descendant(of: settings, matching: find.text('Licence application'))).dx),
    );
  });

  testWidgets('a move made while filtering keeps the filtered-out apps in place', (tester) async {
    final h = await _pump(tester);
    await _search(tester, 'licence');
    await _drag(tester, _tile('Licence renewal'), _tile('Licence application'));
    await _search(tester, '');
    expect(_gridOrder(tester), ['Licence renewal', 'Licence application', 'Insurance claims']);
    expect(h.container.read(miniAppOrderProvider), ['licence-renew', 'licence-apply', 'claims']);
  });

  testWidgets('screen readers can move a tile earlier or later', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
    final earlier = CustomSemanticsAction(label: l10nEn.homeWorkspaceMoveEarlier);
    final later = CustomSemanticsAction(label: l10nEn.homeWorkspaceMoveLater);
    bool has(SemanticsNode n, CustomSemanticsAction a) =>
        n.getSemanticsData().customSemanticsActionIds?.contains(CustomSemanticsAction.getIdentifier(a)) ??
        false;
    SemanticsFinder node(CustomSemanticsAction a, String name) =>
        find.semantics.byPredicate((n) => has(n, a) && n.getSemanticsData().label.contains(name));

    // The first tile cannot move earlier, the last cannot move later.
    expect(node(earlier, 'Licence application'), findsNothing);
    expect(node(later, 'Insurance claims'), findsNothing);

    tester.semantics.customAction(node(later, 'Licence application'), later);
    await tester.pumpAndSettle();
    expect(_gridOrder(tester), ['Licence renewal', 'Licence application', 'Insurance claims']);
    tester.semantics.customAction(node(earlier, 'Insurance claims'), earlier);
    await tester.pumpAndSettle();
    expect(_gridOrder(tester), ['Licence renewal', 'Insurance claims', 'Licence application']);
    handle.dispose();
  });

  testWidgets('tapping an app launches it', (tester) async {
    final h = await _pump(tester);
    await tester.tap(find.text('Insurance claims'));
    await tester.pump();
    expect(h.opened, ['claims']);
  });

  testWidgets('offline, tapping an app says so and does not launch it', (tester) async {
    final h = await _pump(tester);
    h.container.read(networkStatusProvider.notifier).report(online: false);
    await tester.tap(find.text('Insurance claims'));
    await tester.pump();
    expect(find.widgetWithText(SnackBar, l10nEn.offlineOpenMiniApp), findsOneWidget);
    expect(h.opened, isEmpty);
    // Let the snack bar time out.
    await tester.pumpAndSettle(const Duration(seconds: 5));
  });

  testWidgets('names and headings follow the app language', (tester) async {
    await _pump(tester, locale: const Locale('km'));
    expect(find.text('ទាមទារសំណង'), findsOneWidget);
    expect(find.text(l10nKm.regulatorsHeading), findsOneWidget);
    expect(find.text(l10nKm.miniAppsLayoutSettings), findsOneWidget);
  });

  testWidgets('no apps at all shows the empty message', (tester) async {
    await _pump(tester, api: _serve(apps: const []));
    expect(find.text(l10nEn.homeNoMiniApps), findsOneWidget);
  });

  testWidgets('a load failure offers Retry, which reloads', (tester) async {
    var fail = true;
    await _pump(tester, api: _serve(catalogFails: () => fail));
    expect(find.text('Insurance claims'), findsNothing);
    fail = false;
    await tester.tap(find.text(l10nEn.commonRetry));
    await tester.pumpAndSettle();
    expect(find.text('Insurance claims'), findsOneWidget);
  });

  group('pull to refresh', () {
    testWidgets('refetches the catalog and the regulators: a newly approved app appears', (tester) async {
      var apps = _apps.take(2).toList();
      final paths = <String>[];
      await _pump(tester, api: (r) {
        paths.add(r.path);
        return _serve(apps: apps)(r);
      });
      expect(find.text('Insurance claims'), findsNothing);

      paths.clear();
      apps = _apps;
      await pullDown(tester);
      await tester.pumpAndSettle();
      expect(find.text('Insurance claims'), findsOneWidget);
      expect(paths.where((p) => p.endsWith('/mobile/mini-apps')), hasLength(1));
      expect(paths.where((p) => p.endsWith('/mobile/regulators')), hasLength(1));
    }, variant: bothPlatforms);

    testWidgets('the spinner stays until the new list has arrived', (tester) async {
      var apps = _apps.take(2).toList();
      var slow = false;
      await _pump(tester, api: (r) {
        final reply = _serve(apps: apps)(r);
        return slow ? FakeReply(reply.status, reply.body, const {}, const Duration(seconds: 2)) : reply;
      });
      final spinner = find.byType(
          defaultTargetPlatform == TargetPlatform.iOS ? CupertinoActivityIndicator : RefreshProgressIndicator);

      apps = _apps;
      slow = true;
      await pullDown(tester);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(spinner, findsOneWidget);
      expect(find.text('Insurance claims'), findsNothing);
      expect(find.text('Licence renewal'), findsOneWidget);

      await tester.pump(const Duration(seconds: 2));
      expect(find.text('Insurance claims'), findsOneWidget);
      await tester.pumpAndSettle();
      expect(spinner, findsNothing);
    }, variant: bothPlatforms);

    testWidgets('a failed refresh keeps the apps and says why', (tester) async {
      var fail = false;
      await _pump(tester, api: _serve(catalogFails: () => fail));
      fail = true;
      await pullDown(tester);
      await tester.pumpAndSettle();
      expect(find.text('Insurance claims'), findsOneWidget);
      expect(find.text(l10nEn.errorServer), findsOneWidget);
      expect(find.text(l10nEn.commonRetry), findsNothing);
    });

    testWidgets('works from the error state too', (tester) async {
      var fail = true;
      await _pump(tester, api: _serve(catalogFails: () => fail));
      expect(find.text(l10nEn.commonRetry), findsOneWidget);
      fail = false;
      await pullDown(tester);
      await tester.pumpAndSettle();
      expect(find.text('Insurance claims'), findsOneWidget);
      expect(find.text(l10nEn.commonRetry), findsNothing);
    }, variant: bothPlatforms);
  });

  testWidgets('the App layout settings link is announced as a link', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
    expect(
      tester.getSemantics(find.text(l10nEn.miniAppsLayoutSettings)),
      matchesSemantics(
        isLink: true,
        isFocusable: true,
        hasTapAction: true,
        hasFocusAction: true,
        label: l10nEn.miniAppsLayoutSettings,
      ),
    );
    handle.dispose();
  });

  testWidgets('every tappable element has a label for screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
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

  for (final scale in [1.0, 2.0]) {
    testWidgets('Khmer, 360 dp, text scale $scale: the shipped apps do not overflow', (tester) async {
      await _pump(tester,
          api: _serve(apps: mockMiniApps),
          locale: const Locale('km'),
          size: const Size(360, 780),
          textScale: scale);
      expect(find.text(l10nKm.regulatorsHeading), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Khmer, 360 dp, text scale $scale: the filter sheet does not overflow', (tester) async {
      await _pump(tester,
          api: _serve(apps: mockMiniApps),
          locale: const Locale('km'),
          size: const Size(360, 780),
          textScale: scale);
      await _openFilter(tester, l10nKm);
      expect(find.text(l10nKm.miniAppsFilterApply), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
