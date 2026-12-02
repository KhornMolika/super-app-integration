import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart' show CustomSemanticsAction;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/core/layout/responsive.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_launching.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/widgets/refreshable_scroll_view.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/widgets/filter_controls.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_tile.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_layout.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_routes.dart';
import 'package:mobile_super_app/features/mini_apps/mini_apps_providers.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/animated_tile_grid.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_filter_sheet.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/regulators.dart';

/// The Mini apps tab, per the mockup: green header, search with a filter
/// sheet (regulators and service types), a Regulators row that toggles the
/// same regulator filter, and a flat grid of the apps not hidden in App
/// layout settings, in the user's order: long-press a tile and drop it on
/// another to move it there. The apps are the catalog's (`GET
/// /mobile/mini-apps`); tapping one launches it as on Home.
class MiniAppsTab extends ConsumerStatefulWidget {
  const MiniAppsTab({super.key, required this.onOpenAccount});

  /// The header's person button (switches to the Account tab).
  final VoidCallback onOpenAccount;

  @override
  ConsumerState<MiniAppsTab> createState() => _MiniAppsTabState();
}

class _MiniAppsTabState extends ConsumerState<MiniAppsTab> with MiniAppLaunching {
  String _query = '';
  MiniAppFilter _filter = const MiniAppFilter();


  /// Moves [id] to the place of [onto] in the full order, so a move made
  /// while filtering keeps the hidden and filtered-out apps where they are.
  void _move(String id, {required String onto, required List<MiniAppSummary> all}) =>
      ref.read(miniAppOrderProvider.notifier).move(id, onto: onto, available: [for (final a in all) a.appId]);

  Future<void> _openFilter(List<Regulator> regulators, List<String> categories) async {
    final picked =
        await showMiniAppFilterSheet(context, initial: _filter, regulators: regulators, categories: categories);
    if (!mounted) return;
    if (picked != null) setState(() => _filter = picked);
  }

  /// Pull-to-refresh: refetches the apps and the regulators. A failure keeps
  /// the apps on screen and says why; with none to keep, the error state shows.
  Future<void> _refresh() async {
    try {
      await Future.wait([refreshMiniAppDirectory(ref), refreshMiniAppRegulators(ref)]);
    } catch (e) {
      if (!mounted || !ref.read(miniAppDirectoryProvider).hasValue) return;
      final l = context.l10n;
      showRefreshFailed(context, e is ApiException ? e.describe(l) : l.homeCatalogLoadFailed);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final hidden = ref.watch(miniAppLayoutProvider);
    return Scaffold(
      backgroundColor: HomeScreen.backgroundColor,
      body: RefreshableScrollView(
        onRefresh: _refresh,
        header: [FsaSliverAppBar(onAccount: widget.onOpenAccount)],
        edgeOffset: MediaQuery.paddingOf(context).top + kToolbarHeight,
        slivers: [
          ...ref.watch(miniAppDirectoryProvider).when<List<Widget>>(
                // A failed refresh keeps the apps already shown.
                skipError: true,
                loading: () => const [
                  SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(child: CircularProgressIndicator(color: HomeScreen.primaryGreen)),
                  ),
                ],
                error: (e, _) => [
                  SliverToBoxAdapter(
                    child: ListMessage(
                      icon: Icons.cloud_off,
                      text: e is ApiException ? e.describe(l) : l.homeCatalogLoadFailed,
                      action: TextButton(
                        style: TextButton.styleFrom(foregroundColor: HomeScreen.primaryGreen),
                        onPressed: () => ref.invalidate(miniAppsProvider('')),
                        child: Text(l.commonRetry, style: const TextStyle(fontWeight: FontWeight.bold)),
                      ),
                    ),
                  ),
                ],
                data: (all) => _content(inUserOrder(all, ref.watch(miniAppOrderProvider)), hidden),
              ),
        ],
      ),
    );
  }

  List<Widget> _content(List<MiniAppSummary> all, Set<String> hidden) {
    final l = context.l10n;
    final categories = {for (final a in all) ?a.category}.toList();
    // Without the list (loading, or offline) the tab simply has no regulators.
    final regulators = ref.watch(miniAppRegulatorsProvider).value ?? const <Regulator>[];
    final onTab = all.where((a) => !hidden.contains(a.appId)).toList();
    final apps = [
      for (final a in onTab)
        if (a.matches(_query) && _filter.matches(a)) a,
    ];
    final (IconData, String)? message = all.isEmpty
        ? (Icons.apps, l.homeNoMiniApps)
        : onTab.isEmpty
            ? (Icons.visibility_off_outlined, l.miniAppsAllHidden)
            : apps.isEmpty
                ? (Icons.search_off, l.homeNoSearchResults)
                : null;
    return [
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          // The filter button is a square as tall as the search field.
          child: IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  child: FilterSearchField(hint: l.miniAppsSearchHint, onChanged: (v) => setState(() => _query = v)),
                ),
                const SizedBox(width: 12),
                AspectRatio(
                  aspectRatio: 1,
                  child: _FilterButton(
                    active: _filter.isActive,
                    tooltip: l.miniAppsFilterTooltip,
                    onPressed: () => _openFilter(regulators, categories),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      if (regulators.isNotEmpty) ...[
        SliverToBoxAdapter(child: _heading(l.regulatorsHeading)),
        SliverToBoxAdapter(
          child: _RegulatorRow(
            regulators: regulators,
            selected: _filter.regulators,
            onSelected: (key) => setState(() => _filter = _filter.toggleRegulator(key)),
          ),
        ),
      ],
      SliverToBoxAdapter(
        child: _heading(
          l.homeMiniAppsSection,
          trailing: Semantics(
            link: true,
            child: InkWell(
              onTap: () => context.push(MiniAppRoutes.layout),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Text(
                  l.miniAppsLayoutSettings,
                  textAlign: TextAlign.end,
                  style: const TextStyle(
                    color: HomeScreen.primaryGreen,
                    fontWeight: FontWeight.w600,
                    fontSize: 13,
                    decoration: TextDecoration.underline,
                    decorationColor: HomeScreen.primaryGreen,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        // Animated, so a drop, a filter or an app added or hidden in App
        // layout settings slides the tiles into place.
        sliver: SliverToBoxAdapter(
          child: AnimatedTileGrid(
            ids: [for (final a in apps) a.appId],
            columnsForWidth: Responsive.tileColumns,
            spacing: 12,
            childAspectRatio: 0.8,
            itemBuilder: (context, id) {
              final i = apps.indexWhere((a) => a.appId == id);
              final app = apps[i];
              return WorkspaceTile(
                app: app,
                iconSize: 40,
                onTap: () => launchMiniApp(app),
                onAccept: (dropped) => _move(dropped, onto: id, all: all),
                semanticActions: {
                  if (i > 0)
                    CustomSemanticsAction(label: l.homeWorkspaceMoveEarlier): () =>
                        _move(id, onto: apps[i - 1].appId, all: all),
                  if (i < apps.length - 1)
                    CustomSemanticsAction(label: l.homeWorkspaceMoveLater): () =>
                        _move(id, onto: apps[i + 1].appId, all: all),
                },
              );
            },
          ),
        ),
      ),
      if (message != null) SliverToBoxAdapter(child: ListMessage(icon: message.$1, text: message.$2)),
    ];
  }

  Widget _heading(String title, {Widget? trailing}) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 10),
        child: Row(
          children: [
            Expanded(
              child: Semantics(
                header: true,
                child: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
              ),
            ),
            if (trailing != null)
              Flexible(child: Align(alignment: AlignmentDirectional.centerEnd, child: trailing)),
          ],
        ),
      );
}

/// Green rounded-square button that opens the filter sheet; a white dot
/// marks an active filter.
class _FilterButton extends StatelessWidget {
  const _FilterButton({required this.active, required this.tooltip, required this.onPressed});

  final bool active;
  final String tooltip;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        IconButton(
          tooltip: tooltip,
          onPressed: onPressed,
          icon: const Icon(Icons.tune, color: Colors.white),
          style: IconButton.styleFrom(
            backgroundColor: HomeScreen.primaryGreen,
            fixedSize: const Size(48, 48),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
        ),
        if (active)
          Positioned(
            top: 10,
            right: 10,
            child: IgnorePointer(
              child: Container(
                key: const ValueKey('miniAppsFilterDot'),
                width: 8,
                height: 8,
                decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
              ),
            ),
          ),
      ],
    );
  }
}

/// Grid of regulator logos, four per row like Home's Regulators section, so
/// its edges line up with the search bar and the app grid; the selected ones
/// have a green border.
class _RegulatorRow extends StatelessWidget {
  const _RegulatorRow({required this.regulators, required this.selected, required this.onSelected});

  final List<Regulator> regulators;
  final Set<String> selected;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    return GridView(
      gridDelegate: const ResponsiveGridDelegate.regulators(),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      children: [
        for (final r in regulators)
          RegulatorCard(
            key: ValueKey('regulator:${r.key}'),
            regulator: r,
            selected: selected.contains(r.key),
            onTap: () => onSelected(r.key),
          ),
      ],
    );
  }
}
