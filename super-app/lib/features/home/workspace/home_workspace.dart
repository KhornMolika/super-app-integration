import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart' show CustomSemanticsAction;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/layout/responsive.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/miniapp/home_widget_registry.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/workspace/live/mini_app_home_widget_card.dart';
import 'package:mobile_super_app/features/home/workspace/widget_slot.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_controller.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_tile.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_grid_tile.dart';

/// Builds the widget shown for [app] in the Widget Slot. The result may be
/// mounted up to three times at once (in place or as the faded ghost, as the
/// drag feedback copy, and as the outgoing child of the slot's
/// AnimatedSwitcher), so it must not use a GlobalKey. The slot's "Remove
/// widget" screen-reader action relies on the widget's text merging into the
/// slot's `Semantics(container: true)`: don't wrap all of it in your own
/// semantics boundary.
typedef MiniAppWidgetBuilder = Widget Function(BuildContext context, MiniAppSummary app, VoidCallback onOpen);

/// Home's arranged apps as slivers: the Widget Slot, then [gridHeader] (if
/// any), then a grid of up to [maxApps] tiles in the user's order (see
/// [WorkspaceController]). An empty slot shows only while an app that can go
/// in is being dragged.
class HomeWorkspace extends ConsumerStatefulWidget {
  const HomeWorkspace({
    super.key,
    required this.apps,
    required this.onOpen,
    this.editable = true,
    this.maxApps = 8,
    this.widgetBuilder,
    this.gridHeader,
  });

  /// The apps available to arrange, in default order. Ids in the saved
  /// layout are looked up here.
  final List<MiniAppSummary> apps;
  final void Function(MiniAppSummary app) onOpen;

  /// False: no dragging (taps still open apps).
  final bool editable;
  final int maxApps;

  /// Defaults to [MiniAppHomeWidgetCard]; lets a caller supply its own.
  final MiniAppWidgetBuilder? widgetBuilder;

  /// Shown between the Widget Slot and the grid (Home's "Mini apps" header).
  final Widget? gridHeader;

  @override
  ConsumerState<HomeWorkspace> createState() => _HomeWorkspaceState();
}

class _HomeWorkspaceState extends ConsumerState<HomeWorkspace> {
  /// The tile being dragged, if any.
  String? _dragging;

  void _setDragging(String? id) {
    if (mounted && _dragging != id) setState(() => _dragging = id);
  }

  @override
  Widget build(BuildContext context) {
    final HomeWorkspace(:apps, :onOpen, :editable, :maxApps, :widgetBuilder, :gridHeader) = widget;
    final l = context.l10n;
    final byId = {for (final app in apps) app.appId: app};
    final available = byId.keys.toList();
    final registry = ref.watch(homeWidgetRegistryProvider);
    // Only these apps can be in the Widget Slot.
    final withWidget = {for (final a in apps) if (appHasHomeWidget(a, registry)) a.appId};
    final (:grid, widget: widgetId) =
        ref.watch(workspaceControllerProvider).resolve(available, withWidget: withWidget);
    final controller = ref.read(workspaceControllerProvider.notifier);
    final visible = grid.take(maxApps).toList();
    final widgetApp = widgetId == null ? null : byId[widgetId]!;

    void dropOnTile(String target, String dropped) => dropped == widgetId
        ? controller.returnWidgetToGrid(onto: target, available: available, withWidget: withWidget)
        : controller.moveApp(dropped, onto: target, available: available, withWidget: withWidget);

    Map<CustomSemanticsAction, VoidCallback> tileActions(int i) => {
          if (withWidget.contains(visible[i]))
            CustomSemanticsAction(label: l.homeWorkspaceAddWidget): () =>
                controller.placeInWidgetSlot(visible[i], available: available, withWidget: withWidget),
          if (i > 0)
            CustomSemanticsAction(label: l.homeWorkspaceMoveEarlier): () => controller.moveApp(
                  visible[i],
                  onto: visible[i - 1],
                  available: available,
                  withWidget: withWidget,
                ),
          if (i < visible.length - 1)
            CustomSemanticsAction(label: l.homeWorkspaceMoveLater): () => controller.moveApp(
                  visible[i],
                  onto: visible[i + 1],
                  available: available,
                  withWidget: withWidget,
                ),
        };

    return SliverMainAxisGroup(slivers: [
      SliverToBoxAdapter(
        child: WidgetSlot(
          widgetAppId: widgetApp?.appId,
          card: widgetApp == null
              ? null
              : (widgetBuilder ?? _defaultCard)(context, widgetApp, () => onOpen(widgetApp)),
          editable: editable,
          canAccept: withWidget.contains,
          revealed: _dragging != null && withWidget.contains(_dragging),
          onAccept: (id) => controller.placeInWidgetSlot(id, available: available, withWidget: withWidget),
          // Back into the last visible cell, so it stays on Home.
          onRemove: () => controller.returnWidgetToGrid(
            onto: visible.length >= maxApps ? visible.last : null,
            available: available,
            withWidget: withWidget,
          ),
        ),
      ),
      if (gridHeader != null) SliverToBoxAdapter(child: gridHeader),
      SliverPadding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        sliver: SliverGrid(
          // 4 columns on phones, more on tablets and wide screens
          gridDelegate: const ResponsiveGridDelegate.tiles(),
          delegate: SliverChildBuilderDelegate((context, i) {
            final app = byId[visible[i]]!;
            if (!editable) {
              return MiniAppGridTile(
                key: ValueKey(app.appId),
                app: app,
                onTap: () => onOpen(app),
                iconSize: WorkspaceTile.defaultIconSize,
              );
            }
            return WorkspaceTile(
              key: ValueKey(app.appId),
              app: app,
              onTap: () => onOpen(app),
              onAccept: (dropped) => dropOnTile(app.appId, dropped),
              semanticActions: tileActions(i),
              onDragStarted: () => _setDragging(app.appId),
              onDragEnd: () => _setDragging(null),
            );
          },
              childCount: visible.length,
              // Keep each tile's element (and so its semantics node) when the
              // order changes, so a screen reader keeps its focus.
              findChildIndexCallback: (key) {
                final i = visible.indexOf((key as ValueKey<String>).value);
                return i < 0 ? null : i;
              }),
        ),
      ),
    ]);
  }

  static Widget _defaultCard(BuildContext context, MiniAppSummary app, VoidCallback onOpen) =>
      MiniAppHomeWidgetCard(app: app, onOpen: onOpen);
}
