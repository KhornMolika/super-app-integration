import 'dart:math' as math;

import 'package:flutter/foundation.dart';

/// Home's grid ids (uncapped, in order) and the Widget Slot's id, resolved
/// against the apps available right now.
typedef ResolvedWorkspace = ({List<String> grid, String? widget});

/// How the user arranged Home: the order of the app tiles and the app shown
/// in the Widget Slot. Ids are `MiniAppSummary.appId`s.
///
/// Every operation takes `available`, the ids of the apps available right
/// now in default order, so the layout never needs the catalog itself. They
/// also take `withWidget`, the ids of the apps that have a Home widget; only
/// those can be in the Widget Slot (null: no restriction).
@immutable
class WorkspaceLayout {
  const WorkspaceLayout({this.order = const [], this.widgetAppId});

  const WorkspaceLayout.initial() : this();

  /// App ids in the user's order; empty until they first arrange Home.
  final List<String> order;

  /// The app shown in the Widget Slot.
  final String? widgetAppId;

  /// Anything malformed reads as [WorkspaceLayout.initial].
  static WorkspaceLayout fromJson(Object? json) {
    if (json is! Map) return const WorkspaceLayout.initial();
    final order = json['order'];
    final widget = json['widget'];
    return WorkspaceLayout(
      order: order is List ? List.unmodifiable(order.whereType<String>().toSet()) : const [],
      widgetAppId: widget is String ? widget : null,
    );
  }

  Map<String, Object?> toJson() => {'order': order, 'widget': widgetAppId};

  /// The user's order applied to [available]: saved ids that are no longer
  /// available are skipped, and an app the user never arranged takes its
  /// default place. The widget's app is left out of the grid; a widget that
  /// is not available, or has no Home widget ([withWidget] given and not
  /// containing it), resolves to null (its id is kept in the layout) and its
  /// app takes a grid cell like any other.
  ResolvedWorkspace resolve(List<String> available, {Set<String>? withWidget}) {
    final ids = available.toSet();
    final widget = ids.contains(widgetAppId) && (withWidget?.contains(widgetAppId) ?? true)
        ? widgetAppId
        : null;
    final placed = <String>{};
    final grid = <String>[];
    for (final id in order) {
      if (id != widget && ids.contains(id) && placed.add(id)) grid.add(id);
    }
    final defaults = [for (final id in ids) if (id != widget) id];
    for (var i = 0; i < defaults.length; i++) {
      if (placed.add(defaults[i])) grid.insert(math.min(i, grid.length), defaults[i]);
    }
    return (grid: grid, widget: widget);
  }

  /// Moves [id] to the cell of [onto]; the tiles in between shift.
  WorkspaceLayout moveApp(
    String id, {
    required String onto,
    required List<String> available,
    Set<String>? withWidget,
  }) {
    final (:grid, widget: _) = resolve(available, withWidget: withWidget);
    final from = grid.indexOf(id);
    final to = grid.indexOf(onto);
    if (from < 0 || to < 0 || from == to) return this;
    grid
      ..removeAt(from)
      ..insert(to, id);
    return WorkspaceLayout(order: List.unmodifiable(grid), widgetAppId: widgetAppId);
  }

  /// Makes [id] the widget. It leaves the grid; a previous widget's app
  /// takes its cell (a swap). An app without a Home widget cannot be placed.
  WorkspaceLayout placeInWidgetSlot(String id, {required List<String> available, Set<String>? withWidget}) {
    if (withWidget != null && !withWidget.contains(id)) return this;
    final (:grid, :widget) = resolve(available, withWidget: withWidget);
    final at = grid.indexOf(id);
    if (at < 0) return this;
    if (widget != null) {
      grid[at] = widget;
    } else {
      grid.removeAt(at);
    }
    return WorkspaceLayout(order: List.unmodifiable(grid), widgetAppId: id);
  }

  /// Puts the widget's app back in the grid at the cell of [onto] (or at the
  /// end without one) and empties the slot.
  WorkspaceLayout returnWidgetToGrid({String? onto, required List<String> available, Set<String>? withWidget}) {
    final (:grid, :widget) = resolve(available, withWidget: withWidget);
    if (widget == null) return this;
    final at = onto == null ? -1 : grid.indexOf(onto);
    if (at < 0) {
      grid.add(widget);
    } else {
      grid.insert(at, widget);
    }
    return WorkspaceLayout(order: List.unmodifiable(grid));
  }

  @override
  bool operator ==(Object other) =>
      other is WorkspaceLayout && other.widgetAppId == widgetAppId && listEquals(other.order, order);

  @override
  int get hashCode => Object.hash(widgetAppId, Object.hashAll(order));

  @override
  String toString() => 'WorkspaceLayout(order: $order, widgetAppId: $widgetAppId)';
}
