import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart' show CustomSemanticsAction;
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_tile.dart';

/// The Widget Slot above Home's grid. Filled, it shows [card], which can be
/// long-pressed and dragged back onto the grid. Empty, it is hidden until
/// [revealed] (an app that can go in is being dragged), then a dropzone
/// asking the user to drop the app in. It turns green while an app hovers
/// over it.
class WidgetSlot extends StatelessWidget {
  const WidgetSlot({
    super.key,
    required this.widgetAppId,
    required this.card,
    required this.editable,
    required this.onAccept,
    required this.onRemove,
    this.canAccept,
    this.revealed = true,
  });

  /// The app in the slot, or null when empty (then [card] is null too).
  final String? widgetAppId;
  final Widget? card;

  /// False: nothing can be dropped here and the card cannot be dragged.
  final bool editable;

  /// Called with the id of the app dropped here.
  final ValueChanged<String> onAccept;

  /// Screen readers' "Remove widget" (there is no visible control).
  final VoidCallback onRemove;

  /// Whether the app with this id may be dropped here (apps without a Home
  /// widget are turned away, without a highlight). Null: any app.
  final bool Function(String appId)? canAccept;

  /// Whether the slot shows while empty.
  final bool revealed;

  static const _duration = Duration(milliseconds: 250);

  @override
  Widget build(BuildContext context) {
    // Grows from and shrinks to nothing, spacing included, so a hidden slot
    // leaves no gap under the banner.
    return AnimatedSize(
      duration: _duration,
      curve: Curves.easeInOut,
      alignment: Alignment.topCenter,
      child: card == null && !revealed ? const SizedBox(width: double.infinity) : _slot(context),
    );
  }

  Widget _slot(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
      child: DragTarget<String>(
        onWillAcceptWithDetails: (details) =>
            editable && details.data != widgetAppId && (canAccept?.call(details.data) ?? true),
        onAcceptWithDetails: (details) => onAccept(details.data),
        builder: (context, candidates, _) {
          final hovering = candidates.isNotEmpty;
          final idle = card == null ? Colors.grey.shade400 : Colors.transparent;
          return AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            decoration: BoxDecoration(
              color: hovering ? HomeScreen.primaryGreen.withValues(alpha: 0.08) : Colors.transparent,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(
                color: hovering ? HomeScreen.primaryGreen : idle,
                width: hovering ? 2 : 1.5,
              ),
            ),
            child: AnimatedSize(
              duration: _duration,
              curve: Curves.easeInOut,
              child: AnimatedSwitcher(
                duration: _duration,
                child: card == null
                    ? _EmptyDropzone(key: const ValueKey('empty'), hovering: hovering)
                    : KeyedSubtree(key: ValueKey(widgetAppId), child: _filled(context, card!)),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _filled(BuildContext context, Widget card) {
    if (!editable) return card;
    return Semantics(
      container: true,
      customSemanticsActions: {
        CustomSemanticsAction(label: context.l10n.homeWorkspaceRemoveWidget): onRemove,
      },
      child: LayoutBuilder(
        builder: (context, box) => LongPressDraggable<String>(
          data: widgetAppId,
          feedback: WorkspaceDragFeedback(width: box.maxWidth, radius: 16, child: card),
          childWhenDragging: Opacity(opacity: 0.3, child: card),
          child: card,
        ),
      ),
    );
  }
}

class _EmptyDropzone extends StatelessWidget {
  const _EmptyDropzone({super.key, required this.hovering});

  final bool hovering;

  @override
  Widget build(BuildContext context) {
    final color = hovering ? HomeScreen.primaryGreen : Colors.grey.shade600;
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 72),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        child: Row(
          children: [
            Icon(Icons.widgets_outlined, color: color),
            const SizedBox(width: 12),
            Expanded(
              child: Text(context.l10n.homeWidgetSlotHint, style: TextStyle(color: color)),
            ),
          ],
        ),
      ),
    );
  }
}
