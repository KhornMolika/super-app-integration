import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_icon.dart';

/// The default widget for an app in Home's Widget Slot: its icon, name and
/// description on a soft gradient of its accent color, with an Open button.
/// Tapping anywhere on the card opens the app too.
class MiniAppWidgetCard extends StatelessWidget {
  const MiniAppWidgetCard({super.key, required this.app, required this.onOpen});

  final MiniAppSummary app;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final accent = miniAppAccentColor(app);
    final description = app.description;
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      clipBehavior: Clip.antiAlias,
      child: Ink(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [accent.withValues(alpha: 0.18), accent.withValues(alpha: 0.06)],
          ),
        ),
        child: InkWell(
          onTap: onOpen,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: MiniAppIcon(app: app, size: 56),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            app.displayName(Localizations.localeOf(context)),
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          if (description != null) ...[
                            const SizedBox(height: 4),
                            Text(
                              description,
                              style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: HomeScreen.primaryGreen,
                      foregroundColor: Colors.white,
                    ),
                    onPressed: onOpen,
                    child: Text(context.l10n.homeWidgetOpen),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
