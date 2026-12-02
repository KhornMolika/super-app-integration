import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/miniapp/home_widget_registry.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_dispatcher.dart';
import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/workspace/mini_app_widget_card.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_icon.dart';

/// The tallest a mini app's Home widget may be in the Widget Slot; anything
/// taller is clipped.
const double kHomeWidgetMaxHeight = 260;

/// Whether the user has accepted the app's terms (the widget is only shown
/// after that).
final homeWidgetConsentProvider = FutureProvider.autoDispose.family<bool, String>(
  (ref, appId) => ref.watch(tncStoreProvider).hasAccepted(appId),
);

/// Bumped by Home's pull-to-refresh: the Home widget is rebuilt from scratch,
/// so it loads its data again.
final homeWidgetGenerationProvider = NotifierProvider<HomeWidgetGeneration, int>(HomeWidgetGeneration.new);

class HomeWidgetGeneration extends Notifier<int> {
  @override
  int build() => 0;

  void bump() => state++;
}

/// The Widget Slot card for an app that supplies its own Home widget: the
/// widget itself once the user has accepted the app's terms, otherwise a
/// consent prompt. If the widget cannot be built, the generic
/// [MiniAppWidgetCard] stands in. The widget is rebuilt from scratch when the
/// mock token mode flips, so it picks up the new token, and on Home's
/// pull-to-refresh.
class MiniAppHomeWidgetCard extends ConsumerWidget {
  const MiniAppHomeWidgetCard({super.key, required this.app, required this.onOpen});

  final MiniAppSummary app;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final name = app.displayName(Localizations.localeOf(context));
    Future<void> allow() async {
      // The card may leave the tree while the consent sheet is open, and
      // `ref` must not be used after that: keep the container instead.
      final container = ProviderScope.containerOf(context, listen: false);
      if (await ref.read(miniAppDispatcherProvider).ensureConsent(context, app)) {
        container.invalidate(homeWidgetConsentProvider(app.appId));
      }
    }

    return ref.watch(homeWidgetConsentProvider(app.appId)).when(
          skipLoadingOnRefresh: false,
          loading: () => _StatusCard(
            app: app,
            body: const Padding(
              padding: EdgeInsets.symmetric(vertical: 8),
              child: Center(
                child: SizedBox.square(
                  dimension: 24,
                  child: CircularProgressIndicator(strokeWidth: 2.5, color: HomeScreen.primaryGreen),
                ),
              ),
            ),
          ),
          error: (_, _) => MiniAppWidgetCard(app: app, onOpen: onOpen),
          data: (accepted) {
            if (!accepted) {
              return _StatusCard(
                app: app,
                message: l.widgetNeedsConsent(name),
                actions: [
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: HomeScreen.primaryGreen),
                    onPressed: allow,
                    child: Text(l.widgetAllow),
                  ),
                ],
              );
            }
            Widget? widget;
            try {
              widget = ref.watch(homeWidgetRegistryProvider).build(app.appId, context, onOpen);
            } catch (e) {
              debugPrint('Home widget for ${app.appId} failed to build: $e');
              widget = null;
            }
            if (widget == null) return MiniAppWidgetCard(app: app, onOpen: onOpen);
            return ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: kHomeWidgetMaxHeight),
                child: SingleChildScrollView(
                  physics: const NeverScrollableScrollPhysics(),
                  child: KeyedSubtree(
                    key: ValueKey((ref.watch(mockTokenModeProvider), ref.watch(homeWidgetGenerationProvider))),
                    child: widget,
                  ),
                ),
              ),
            );
          },
        );
  }
}

/// The app's icon and name above a message, a body and actions.
class _StatusCard extends StatelessWidget {
  const _StatusCard({required this.app, this.message, this.body, this.actions = const []});

  final MiniAppSummary app;
  final String? message;
  final Widget? body;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                MiniAppIcon(app: app, size: 40),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    app.displayName(Localizations.localeOf(context)),
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            if (message != null) ...[
              const SizedBox(height: 12),
              Text(message!, style: TextStyle(color: Colors.grey.shade700)),
            ],
            ?body,
            if (actions.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(alignment: WrapAlignment.end, spacing: 8, runSpacing: 4, children: actions),
            ],
          ],
        ),
      ),
    );
  }
}
