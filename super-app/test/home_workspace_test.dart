import 'package:flutter/gestures.dart' show kLongPressTimeout;
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart' show CustomSemanticsAction, SemanticsNode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/miniapp/home_widget_registry.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/workspace/home_workspace.dart';
import 'package:mobile_super_app/features/home/workspace/widget_slot.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout_store.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_tile.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_grid_tile.dart';

import 'support/fake_adapter.dart';
import 'support/fake_home_widget_registry.dart';
import 'support/l10n.dart';

/// An app without a Home widget (MOCK) unless [widget] is true: then a
/// Flutter Package app whose widget class is registered in [_registry].
MiniAppSummary _app(String id, String name, String nameKm, {bool widget = true}) => MiniAppSummary(
      id: id,
      appId: id,
      name: name,
      nameKm: nameKm,
      description: 'About $name',
      category: 'licensing',
      integrationMethod: widget ? 'FLUTTER_PACKAGE' : 'MOCK',
      widget: widget ? const HomeWidgetSpec(widgetClass: 'HrHomeWidget') : null,
    );

/// Five apps that all have a Home widget.
final _apps = [
  _app('a', 'Alpha', 'អាល់ហ្វា'),
  _app('b', 'Bravo', 'ប្រាវ៉ូ'),
  _app('c', 'Charlie', 'ឆាលី'),
  _app('d', 'Delta', 'ដែលតា'),
  _app('e', 'Echo', 'អេកូ'),
];

/// One app without a Home widget and one with.
final _mixed = [
  _app('mock1', 'Mockery', 'ម៉ុក', widget: false),
  _app('hr', 'HR', 'ហ៊ីអា'),
];

final _registry = FakeHomeWidgetRegistry({
  for (final id in ['a', 'b', 'c', 'd', 'e', 'hr']) id: (c, onOpen) => const Text('HR WIDGET'),
});

/// The tests show four apps of five, so the fifth can backfill.
const _maxApps = 4;

Future<ProviderContainer> _pump(
  WidgetTester tester, {
  WorkspaceLayout? saved,
  bool editable = true,
  List<String>? opened,
  Locale locale = testLocale,
  Size size = const Size(400, 800),
  double textScale = 1.0,
  List<MiniAppSummary>? apps,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(overrides: [
    keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore()),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
    homeWidgetRegistryProvider.overrideWithValue(_registry),
  ]);
  addTearDown(c.dispose);
  await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
  if (saved != null) await c.read(workspaceLayoutStoreProvider).write('user-1', saved);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp(
      locale: locale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Scaffold(
        body: CustomScrollView(slivers: [
          HomeWorkspace(
            apps: apps ?? _apps,
            maxApps: _maxApps,
            editable: editable,
            widgetBuilder: (c, app, onOpen) => GestureDetector(
              onTap: onOpen,
              child: Padding(padding: const EdgeInsets.all(24), child: Text('WIDGET ${app.appId}')),
            ),
            onOpen: (app) => opened?.add(app.appId),
          ),
        ]),
      ),
    ),
  ));
  await tester.pumpAndSettle();
  return c;
}

/// App ids of the grid tiles, in order.
List<String> _grid(WidgetTester tester) => tester
    .widgetList<MiniAppGridTile>(
        find.descendant(of: find.byType(SliverGrid), matching: find.byType(MiniAppGridTile)))
    .map((t) => t.app.appId)
    .toList();

/// The app shown in the Widget Slot, or null.
String? _widget(WidgetTester tester) {
  final cards = tester.widgetList<Text>(find.byWidgetPredicate(
      (w) => w is Text && (w.data ?? '').startsWith('WIDGET ')));
  return cards.isEmpty ? null : cards.single.data!.substring('WIDGET '.length);
}

final _card = find.textContaining('WIDGET ');

Finder _tile(String name) =>
    find.ancestor(of: find.text(name), matching: find.byType(WorkspaceTile));

/// Long-presses [from], drags it over [to] and lets go.
Future<void> _drag(WidgetTester tester, Finder from, Finder to) async {
  final gesture = await tester.startGesture(tester.getCenter(from));
  await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
  await gesture.moveBy(const Offset(0, 8));
  // Lets an empty slot finish appearing (it moves the grid) before aiming.
  await tester.pumpAndSettle();
  await gesture.moveTo(tester.getCenter(to));
  await tester.pump();
  await gesture.up();
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('shows the first apps in default order; the empty slot is hidden', (tester) async {
    await _pump(tester);
    expect(_grid(tester), ['a', 'b', 'c', 'd']);
    expect(_widget(tester), isNull);
    expect(find.text(l10nEn.homeWidgetSlotHint), findsNothing);
  });

  testWidgets('lifting an app with a Home widget shows the empty slot; letting go hides it', (tester) async {
    await _pump(tester);
    final gesture = await tester.startGesture(tester.getCenter(_tile('Alpha')));
    await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
    await gesture.moveBy(const Offset(0, 8));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.homeWidgetSlotHint), findsOneWidget);
    await gesture.up();
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.homeWidgetSlotHint), findsNothing);
    // Hidden: no height (so offstage to finders).
    expect(tester.getSize(find.byType(WidgetSlot, skipOffstage: false)).height, 0);
  });

  testWidgets('dragging a tile onto another moves it there and saves the order', (tester) async {
    final c = await _pump(tester);
    await _drag(tester, _tile('Alpha'), _tile('Charlie'));
    expect(_grid(tester), ['b', 'c', 'a', 'd']);
    expect(c.read(workspaceLayoutStoreProvider).read('user-1')?.order, ['b', 'c', 'a', 'd', 'e']);
  });

  testWidgets('dropping a tile on the empty slot shows its card; the grid backfills', (tester) async {
    final c = await _pump(tester);
    await _drag(tester, _tile('Bravo'), find.byType(WidgetSlot));
    expect(_widget(tester), 'b');
    expect(find.text('WIDGET b'), findsOneWidget);
    expect(_grid(tester), ['a', 'c', 'd', 'e']);
    expect(find.text(l10nEn.homeWidgetSlotHint), findsNothing);
    expect(c.read(workspaceLayoutStoreProvider).read('user-1')?.widgetAppId, 'b');
  });

  testWidgets("dropping on an occupied slot swaps: the old widget takes the tile's cell", (tester) async {
    await _pump(tester, saved: const WorkspaceLayout(order: ['a', 'c', 'd', 'e'], widgetAppId: 'b'));
    await _drag(tester, _tile('Delta'), find.byType(WidgetSlot));
    expect(_widget(tester), 'd');
    expect(_grid(tester), ['a', 'c', 'b', 'e']);
  });

  testWidgets('dragging the card onto a tile puts the app there; the last tile drops off', (tester) async {
    await _pump(tester, saved: const WorkspaceLayout(order: ['a', 'c', 'd', 'e'], widgetAppId: 'b'));
    await _drag(tester, _card, _tile('Charlie'));
    expect(_widget(tester), isNull);
    expect(find.text(l10nEn.homeWidgetSlotHint), findsNothing);
    expect(_grid(tester), ['a', 'b', 'c', 'd']);
  });

  testWidgets('dropping a tile on itself or outside any target changes nothing', (tester) async {
    await _pump(tester);
    await _drag(tester, _tile('Alpha'), _tile('Alpha'));
    await _drag(tester, _tile('Bravo'), find.byType(Scaffold));
    expect(_grid(tester), ['a', 'b', 'c', 'd']);
    expect(_widget(tester), isNull);
  });

  testWidgets('taps open apps: a tile and the card', (tester) async {
    final opened = <String>[];
    await _pump(tester, opened: opened, saved: const WorkspaceLayout(widgetAppId: 'e'));
    await tester.tap(find.text('Alpha'));
    await tester.tap(_card);
    expect(opened, ['a', 'e']);
  });

  testWidgets('while dragging: a lifted copy follows, a ghost stays and the slot lights up', (tester) async {
    await _pump(tester);
    final gesture = await tester.startGesture(tester.getCenter(_tile('Alpha')));
    await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
    await gesture.moveBy(const Offset(0, 8));
    await tester.pumpAndSettle();
    await gesture.moveTo(tester.getCenter(find.byType(WidgetSlot)));
    await tester.pumpAndSettle();

    expect(find.byType(WorkspaceDragFeedback), findsOneWidget);
    final ghost = find.ancestor(of: find.text('Alpha').first, matching: find.byType(Opacity));
    expect(tester.widget<Opacity>(ghost.first).opacity, 0.3);
    final slotBox = tester.widget<AnimatedContainer>(
        find.descendant(of: find.byType(WidgetSlot), matching: find.byType(AnimatedContainer)));
    final border = (slotBox.decoration! as BoxDecoration).border! as Border;
    expect(border.top.color, HomeScreen.primaryGreen);

    await gesture.up();
    await tester.pumpAndSettle();
  });

  testWidgets('an app without a Home widget cannot enter the slot, which stays hidden while it is dragged',
      (tester) async {
    await _pump(tester, apps: _mixed);
    final gesture = await tester.startGesture(tester.getCenter(_tile('Mockery')));
    await tester.pump(kLongPressTimeout + const Duration(milliseconds: 50));
    await gesture.moveBy(const Offset(0, 8));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.homeWidgetSlotHint), findsNothing);
    // Where the slot would be: above the grid, clear of any tile.
    await gesture.moveTo(const Offset(4, 4));
    await tester.pumpAndSettle();
    await gesture.up();
    await tester.pumpAndSettle();

    expect(_widget(tester), isNull);
    expect(find.text(l10nEn.homeWidgetSlotHint), findsNothing);
    expect(_grid(tester), ['mock1', 'hr']);
  });

  testWidgets('an app with a Home widget can enter the slot', (tester) async {
    await _pump(tester, apps: _mixed);
    await _drag(tester, _tile('HR'), find.byType(WidgetSlot));
    expect(find.text('WIDGET hr'), findsOneWidget);
    expect(_grid(tester), ['mock1']);
  });

  testWidgets('a layout saved with an app that has no Home widget in the slot shows it in the grid', (tester) async {
    await _pump(tester, apps: _mixed, saved: const WorkspaceLayout(widgetAppId: 'mock1'));
    expect(_grid(tester), ['mock1', 'hr']);
    expect(_widget(tester), isNull);
    expect(find.text(l10nEn.homeWidgetSlotHint), findsNothing);
  });

  testWidgets('only apps with a Home widget offer "Add as widget" to screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, apps: _mixed);
    final add = CustomSemanticsAction(label: l10nEn.homeWorkspaceAddWidget);
    bool hasAdd(String name) => find.semantics
        .byPredicate((n) =>
            (n.getSemanticsData().customSemanticsActionIds?.contains(CustomSemanticsAction.getIdentifier(add)) ??
                false) &&
            n.getSemanticsData().label.contains(name))
        .evaluate()
        .isNotEmpty;
    final mockOffers = hasAdd('Mockery');
    final hrOffers = hasAdd('HR');
    handle.dispose();
    expect(mockOffers, isFalse);
    expect(hrOffers, isTrue);
  });

  testWidgets('not editable: nothing can be dragged; taps still open apps', (tester) async {
    final opened = <String>[];
    await _pump(tester, editable: false, opened: opened);
    expect(find.byType(LongPressDraggable<String>), findsNothing);
    await _drag(tester, find.text('Bravo'), find.byType(WidgetSlot, skipOffstage: false));
    expect(_widget(tester), isNull);
    expect(_grid(tester), ['a', 'b', 'c', 'd']);
    await tester.tap(find.text('Alpha'));
    expect(opened, ['a']);
  });

  testWidgets('screen readers can add, move and remove without dragging', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
    final add = CustomSemanticsAction(label: l10nEn.homeWorkspaceAddWidget);
    final earlier = CustomSemanticsAction(label: l10nEn.homeWorkspaceMoveEarlier);
    final later = CustomSemanticsAction(label: l10nEn.homeWorkspaceMoveLater);
    final remove = CustomSemanticsAction(label: l10nEn.homeWorkspaceRemoveWidget);
    bool has(SemanticsNode n, CustomSemanticsAction a) =>
        n.getSemanticsData().customSemanticsActionIds?.contains(CustomSemanticsAction.getIdentifier(a)) ??
        false;
    SemanticsFinder node(CustomSemanticsAction a, [String? name]) => find.semantics.byPredicate(
        (n) => has(n, a) && (name == null || n.getSemanticsData().label.contains(name)));

    // The first tile cannot move earlier, the last cannot move later.
    expect(node(earlier, 'Alpha'), findsNothing);
    expect(node(later, 'Delta'), findsNothing);

    tester.semantics.customAction(node(add, 'Bravo'), add);
    await tester.pumpAndSettle();
    expect(_widget(tester), 'b');
    expect(_grid(tester), ['a', 'c', 'd', 'e']);

    tester.semantics.customAction(node(later, 'Alpha'), later);
    await tester.pumpAndSettle();
    expect(_grid(tester), ['c', 'a', 'd', 'e']);

    tester.semantics.customAction(node(earlier, 'Alpha'), earlier);
    await tester.pumpAndSettle();
    expect(_grid(tester), ['a', 'c', 'd', 'e']);

    // Back into the last visible cell, pushing that app off.
    tester.semantics.customAction(node(remove), remove);
    await tester.pumpAndSettle();
    expect(_widget(tester), isNull);
    expect(_grid(tester), ['a', 'c', 'd', 'b']);
    handle.dispose();
  });

  testWidgets('a tile keeps its semantics node when it moves, so screen-reader focus stays', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester);
    final later = CustomSemanticsAction(label: l10nEn.homeWorkspaceMoveLater);
    final idBefore = tester.getSemantics(find.text('Alpha')).id;

    tester.semantics.customAction(
      find.semantics.byPredicate((n) =>
          (n.getSemanticsData().customSemanticsActionIds?.contains(CustomSemanticsAction.getIdentifier(later)) ??
              false) &&
          n.getSemanticsData().label.contains('Alpha')),
      later,
    );
    await tester.pumpAndSettle();

    final idAfter = tester.getSemantics(find.text('Alpha')).id;
    // Disposed before the expects: the framework checks for leaked handles
    // before addTearDown callbacks run.
    handle.dispose();
    expect(_grid(tester), ['b', 'a', 'c', 'd']);
    expect(idAfter, idBefore);
  });

  for (final scale in [1.0, 2.0]) {
    testWidgets('Khmer at 360 dp, text scale $scale: slot, card and grid do not overflow', (tester) async {
      await _pump(tester, locale: const Locale('km'), size: const Size(360, 780), textScale: scale);
      expect(tester.takeException(), isNull);
      await _drag(tester, _tile('អាល់ហ្វា'), find.byType(WidgetSlot));
      expect(_widget(tester), 'a');
      expect(tester.takeException(), isNull);
    });
  }
}
