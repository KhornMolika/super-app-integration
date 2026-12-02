import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart' show CustomSemanticsAction;
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_grid_tile.dart';

/// What follows the finger while dragging a tile or the widget card: the item
/// at its own size, lifted (5 % larger, with a shadow).
class WorkspaceDragFeedback extends StatelessWidget {
  const WorkspaceDragFeedback({
    super.key,
    required this.width,
    this.height,
    required this.radius,
    required this.child,
  });

  final double width;

  /// Null lets the child decide (the widget card's height depends on its text).
  final double? height;
  final double radius;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Transform.scale(
      scale: 1.05,
      child: Material(
        elevation: 8,
        color: Colors.white,
        borderRadius: BorderRadius.circular(radius),
        clipBehavior: Clip.antiAlias,
        child: SizedBox(width: width, height: height, child: child),
      ),
    );
  }
}

/// A grid tile (Home, the Mini apps tab) the user can long-press and drag
/// onto another tile (to reorder) or, on Home, onto the Widget Slot. Other tiles and the widget card can be
/// dropped onto it; the cell shows a green border while one hovers.
class WorkspaceTile extends StatelessWidget {
  const WorkspaceTile({
    super.key,
    required this.app,
    required this.onTap,
    required this.onAccept,
    this.iconSize = defaultIconSize,
    this.semanticActions,
    this.onDragStarted,
    this.onDragEnd,
  });

  /// Home's icon size.
  static const defaultIconSize = 50.0;

  final MiniAppSummary app;
  final VoidCallback onTap;

  /// Called with the id of the app (a tile or the widget) dropped here.
  final ValueChanged<String> onAccept;
  final double iconSize;
  final Map<CustomSemanticsAction, VoidCallback>? semanticActions;

  /// Called when this tile is lifted, and when it is let go (dropped
  /// anywhere or cancelled).
  final VoidCallback? onDragStarted;
  final VoidCallback? onDragEnd;

  @override
  Widget build(BuildContext context) {
    MiniAppGridTile tile({Map<CustomSemanticsAction, VoidCallback>? actions}) =>
        MiniAppGridTile(app: app, onTap: onTap, iconSize: iconSize, semanticActions: actions);
    return LayoutBuilder(
      builder: (context, cell) => DragTarget<String>(
        onWillAcceptWithDetails: (details) => details.data != app.appId,
        onAcceptWithDetails: (details) => onAccept(details.data),
        builder: (context, candidates, _) => AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          // A foreground border, so a hover never changes the tile's size.
          foregroundDecoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: candidates.isEmpty ? Colors.transparent : HomeScreen.primaryGreen,
              width: 2,
            ),
          ),
          child: LongPressDraggable<String>(
            data: app.appId,
            onDragStarted: onDragStarted,
            onDragEnd: (_) => onDragEnd?.call(),
            feedback: WorkspaceDragFeedback(
              width: cell.maxWidth,
              height: cell.maxHeight,
              radius: 12,
              child: tile(),
            ),
            childWhenDragging: Opacity(opacity: 0.3, child: tile()),
            child: tile(actions: semanticActions),
          ),
        ),
      ),
    );
  }
}
