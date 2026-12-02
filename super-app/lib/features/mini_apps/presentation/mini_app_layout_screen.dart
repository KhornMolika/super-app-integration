import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/core/layout/responsive.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/widgets/refreshable_scroll_view.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/widgets/filter_controls.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_tile.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_layout.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/features/mini_apps/mini_apps_providers.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/animated_tile_grid.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_grid_tile.dart';

/// App layout settings (ការកំណត់ផ្ទាំងកម្មវិធី): choose which apps the Mini
/// apps tab shows, and in what order. Tap a tile to move it to the other
/// section, or long-press and drag it onto a tile (in either section) or onto
/// the other section. Changes apply on Save; going back discards them.
class MiniAppLayoutScreen extends ConsumerStatefulWidget {
  const MiniAppLayoutScreen({super.key});

  @override
  ConsumerState<MiniAppLayoutScreen> createState() => _MiniAppLayoutScreenState();
}

class _MiniAppLayoutScreenState extends ConsumerState<MiniAppLayoutScreen> {
  /// Drafts of the hidden app ids and the app order, saved only by Save.
  late final Set<String> _hidden;
  late List<String> _order;
  String _query = '';

  /// Scrolls the list while a dragged tile is near its top or bottom edge.
  EdgeDraggingAutoScroller? _autoScroller;

  @override
  void initState() {
    super.initState();
    _hidden = {...ref.read(miniAppLayoutProvider)};
    _order = ref.read(miniAppOrderProvider);
  }

  @override
  void dispose() {
    _autoScroller?.stopAutoScroll();
    super.dispose();
  }

  void _toggle(String appId) => setState(() {
        if (!_hidden.remove(appId)) _hidden.add(appId);
      });

  void _setHidden(String appId, bool hidden) => hidden ? _hidden.add(appId) : _hidden.remove(appId);

  /// [id] dropped on the tile of [onto]: it joins that tile's section at
  /// that place. [all] is every app id in catalog order.
  void _dropOnTile(String id, {required String onto, required bool hidden, required List<String> all}) =>
      setState(() {
        _setHidden(id, hidden);
        _order = WorkspaceLayout(order: _order).moveApp(id, onto: onto, available: all).order;
      });

  /// [id] dropped on a section's free space: it joins that section, at the
  /// end when that is the tab's.
  void _dropOnSection(String id, {required bool hidden, required List<String> all}) => setState(() {
        _setHidden(id, hidden);
        if (!hidden) {
          _order = WorkspaceLayout(order: _order).resolve(all).grid
            ..remove(id)
            ..add(id);
        }
      });

  void _autoScroll(BuildContext tileContext, Offset pointer, Size tile) {
    _autoScroller ??= EdgeDraggingAutoScroller(Scrollable.of(tileContext), velocityScalar: 50);
    _autoScroller!.startAutoScrollIfNecessary(Rect.fromCenter(center: pointer, width: tile.width, height: tile.height));
  }

  Future<void> _save() async {
    final saved = context.l10n.miniAppsLayoutSaved;
    final messenger = ScaffoldMessenger.of(context);
    await ref.read(miniAppLayoutProvider.notifier).save({..._hidden});
    await ref.read(miniAppOrderProvider.notifier).save(_order);
    if (!mounted) return;
    context.pop();
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(saved)));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      backgroundColor: HomeScreen.backgroundColor,
      appBar: AppBar(
        backgroundColor: HomeScreen.primaryGreen,
        foregroundColor: Colors.white,
        centerTitle: true,
        flexibleSpace: const FsaHeaderBackground(),
        title: Text(l.miniAppsLayoutSettings, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
        actions: [
          FsaHeaderButton(icon: Icons.notifications_outlined, tooltip: l.homeNotificationsTooltip, onPressed: () {}),
          const SizedBox(width: 16),
        ],
      ),
      body: SafeArea(
        top: false,
        child: RefreshIndicator.adaptive(
          onRefresh: _refresh,
          color: HomeScreen.primaryGreen,
          child: ref.watch(miniAppDirectoryProvider).when(
                // A failed refresh keeps the apps already shown.
                skipError: true,
                loading: () => const Center(child: CircularProgressIndicator(color: HomeScreen.primaryGreen)),
                // Scrollable, so it can be pulled to refresh too.
                error: (_, _) => ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: [
                    ListMessage(
                      icon: Icons.cloud_off,
                      text: l.homeCatalogLoadFailed,
                      action: TextButton(
                        style: TextButton.styleFrom(foregroundColor: HomeScreen.primaryGreen),
                        onPressed: () => ref.invalidate(miniAppsProvider('')),
                        child: Text(l.commonRetry, style: const TextStyle(fontWeight: FontWeight.bold)),
                      ),
                    ),
                  ],
                ),
                data: _body,
              ),
        ),
      ),
    );
  }

  /// Pull-to-refresh: refetches the apps (a newly approved one shows up); the
  /// unsaved changes stay. A failure keeps the apps on screen
  /// and says so; with none to keep, the error state shows.
  Future<void> _refresh() async {
    try {
      await refreshMiniAppDirectory(ref);
    } catch (_) {
      if (!mounted || !ref.read(miniAppDirectoryProvider).hasValue) return;
      showRefreshFailed(context, context.l10n.homeCatalogLoadFailed);
    }
  }

  Widget _body(List<MiniAppSummary> all) {
    final l = context.l10n;
    final ids = [for (final a in all) a.appId];
    final matching = inUserOrder(all, _order).where((a) => a.matches(_query));
    final shown = matching.where((a) => !_hidden.contains(a.appId)).toList();
    final hidden = matching.where((a) => _hidden.contains(a.appId)).toList();
    return LayoutBuilder(
      builder: (context, constraints) => ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        // Centered and at most Responsive.maxContentWidth wide on wide screens
        padding: Responsive.centeredPadding(constraints.maxWidth, const EdgeInsets.fromLTRB(16, 16, 16, 24)),
        children: [
        FilterSearchField(hint: l.miniAppsSearchHint, onChanged: (v) => setState(() => _query = v)),
        _section(const ValueKey('layoutShown'), l.homeMiniAppsSection, shown,
            hidden: false, empty: l.miniAppsNoVisibleApps, all: ids),
        _section(const ValueKey('layoutHidden'), l.miniAppsHiddenSection, hidden,
            hidden: true, empty: l.miniAppsNoHiddenApps, all: ids),
        const SizedBox(height: 24),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: HomeScreen.primaryGreen,
            minimumSize: const Size.fromHeight(52),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
          onPressed: _save,
          child: Text(l.miniAppsLayoutSave, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        ),
      ],
      ),
    );
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 8),
        // Its own node: in a section with one app the tile's label would merge into it.
        child: Semantics(
          container: true,
          header: true,
          child: Text(text, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
        ),
      );

  /// A heading and the section's apps; adding or removing one animates (see
  /// [AnimatedTileGrid]), and [empty] fades in once none are left. An app
  /// from the other section can be dropped anywhere on it; it shows a green
  /// outline while one hovers.
  Widget _section(
    Key key,
    String title,
    List<MiniAppSummary> apps, {
    required bool hidden,
    required String empty,
    required List<String> all,
  }) {
    final byId = {for (final app in apps) app.appId: app};
    return DragTarget<String>(
      onWillAcceptWithDetails: (details) => _hidden.contains(details.data) != hidden,
      onAcceptWithDetails: (details) => _dropOnSection(details.data, hidden: hidden, all: all),
      builder: (context, candidates, _) => AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        decoration: BoxDecoration(
          color: candidates.isEmpty ? Colors.transparent : HomeScreen.primaryGreen.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(12),
        ),
        // A foreground border, so a hover never changes the layout.
        foregroundDecoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: candidates.isEmpty ? Colors.transparent : HomeScreen.primaryGreen,
            width: 2,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _heading(title),
            AnimatedTileGrid(
              key: key,
              ids: byId.keys.toList(),
              columnsForWidth: Responsive.tileColumns,
              spacing: 4,
              childAspectRatio: 0.8,
              itemBuilder: (context, id) => _editTile(byId[id]!, hidden: hidden, all: all),
            ),
            AnimatedSize(
              duration: const Duration(milliseconds: 280),
              curve: AnimatedTileGrid.curve,
              alignment: Alignment.topLeft,
              child: AnimatedSwitcher(
                duration: const Duration(milliseconds: 200),
                layoutBuilder: (current, previous) =>
                    Stack(alignment: Alignment.topLeft, children: [...previous, ?current]),
                child: apps.isEmpty
                    ? Padding(
                        key: const ValueKey('empty'),
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Text(empty, style: TextStyle(color: Colors.grey.shade600, fontSize: 13)),
                      )
                    : const SizedBox(width: double.infinity),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// An app's tile with its hide/show badge. Long-press to drag it onto
  /// another tile (it takes that place, in that tile's section) or onto the
  /// other section.
  Widget _editTile(MiniAppSummary app, {required bool hidden, required List<String> all}) {
    final l = context.l10n;
    final name = app.displayName(Localizations.localeOf(context));
    Widget tile({bool hovered = false}) => Stack(
          fit: StackFit.expand,
          children: [
            Padding(
              padding: const EdgeInsets.all(6),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                foregroundDecoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: hovered ? HomeScreen.primaryGreen : Colors.transparent, width: 2),
                ),
                child: MiniAppGridTile(
                  app: app,
                  iconSize: 32,
                  semanticLabel: hidden ? l.miniAppsShowApp(name) : l.miniAppsHideApp(name),
                  onTap: () => _toggle(app.appId),
                ),
              ),
            ),
            Positioned(
              top: 0,
              right: 0,
              // The tile already exposes "Hide/Show {app}" with a tap action; the badge
              // is a second tap target for sighted users only.
              child: GestureDetector(
                excludeFromSemantics: true,
                onTap: () => _toggle(app.appId),
                child: _Badge(add: hidden),
              ),
            ),
          ],
        );
    return LayoutBuilder(
      builder: (context, cell) => DragTarget<String>(
        onWillAcceptWithDetails: (details) => details.data != app.appId,
        onAcceptWithDetails: (details) => _dropOnTile(details.data, onto: app.appId, hidden: hidden, all: all),
        builder: (context, candidates, _) => LongPressDraggable<String>(
          data: app.appId,
          feedback: WorkspaceDragFeedback(
            width: cell.maxWidth - 12,
            height: cell.maxHeight - 12,
            radius: 12,
            child: MiniAppGridTile(app: app, iconSize: 32, onTap: () {}),
          ),
          childWhenDragging: Opacity(opacity: 0.3, child: tile()),
          onDragUpdate: (details) => _autoScroll(context, details.globalPosition, cell.biggest),
          onDragEnd: (_) => _autoScroller?.stopAutoScroll(),
          child: Semantics(container: true, child: tile(hovered: candidates.isNotEmpty)),
        ),
      ),
    );
  }
}

/// Red minus (hide) or green plus (show) corner badge from the mockup.
class _Badge extends StatelessWidget {
  const _Badge({required this.add});

  final bool add;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 22,
      height: 22,
      decoration: BoxDecoration(
        color: add ? const Color(0xFF22C55E) : const Color(0xFFEF4444),
        shape: BoxShape.circle,
        border: Border.all(color: Colors.white, width: 2),
      ),
      child: Icon(add ? Icons.add : Icons.remove, size: 14, color: Colors.white),
    );
  }
}
