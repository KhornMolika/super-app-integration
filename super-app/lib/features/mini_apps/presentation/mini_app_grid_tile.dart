import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart' show CustomSemanticsAction;
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/catalog/presentation/mini_app_availability.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_icon.dart';

/// White rounded grid tile: the app's icon above its name in the app
/// language. Used by Home, the Mini apps tab and App layout settings.
class MiniAppGridTile extends StatelessWidget {
  const MiniAppGridTile({
    super.key,
    required this.app,
    required this.onTap,
    this.iconSize = 40,
    this.semanticLabel,
    this.semanticActions,
  });

  final MiniAppSummary app;
  final VoidCallback onTap;
  final double iconSize;

  /// Replaces the spoken label (e.g. "Hide Licence Application").
  final String? semanticLabel;

  /// Extra screen-reader actions on the tile (e.g. Home's "Move earlier").
  final Map<CustomSemanticsAction, VoidCallback>? semanticActions;

  @override
  Widget build(BuildContext context) {
    final name = app.displayName(Localizations.localeOf(context));
    final unavailable = app.isUnavailable;
    // An unavailable app still names its reason to screen readers.
    final reason = unavailable
        ? miniAppUnavailableMessage(context.l10n, app.availableFrom)
        : null;
    final label = semanticLabel ?? (reason != null ? '$name, $reason' : null);
    Widget icon = MiniAppIcon(app: app, size: iconSize);
    if (unavailable) {
      // Dimmed with a clock-lock badge: listed, but not openable yet. The tap
      // still goes through, so the dispatcher can say until when.
      icon = Stack(
        clipBehavior: Clip.none,
        children: [
          Opacity(opacity: 0.4, child: icon),
          Positioned(
            right: -4,
            bottom: -4,
            child: Container(
              key: const Key('mini-app-unavailable-badge'),
              padding: const EdgeInsets.all(2),
              decoration: const BoxDecoration(
                color: Colors.white,
                shape: BoxShape.circle,
              ),
              child: Icon(
                Icons.lock_clock,
                size: iconSize * 0.4,
                color: Colors.grey.shade700,
              ),
            ),
          ),
        ],
      );
    }
    return Semantics(
      button: true,
      label: label,
      // excludeSemantics drops the InkWell's own tap action, so supply it here.
      onTap: label != null ? onTap : null,
      excludeSemantics: label != null,
      customSemanticsActions: semanticActions,
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              icon,
              const SizedBox(height: 8),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Text(
                  name,
                  style: TextStyle(
                    fontSize: 11,
                    color: unavailable ? Colors.grey.shade500 : null,
                  ),
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
