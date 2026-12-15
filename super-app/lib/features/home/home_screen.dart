import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:carousel_slider/carousel_slider.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:mobile_super_app/features/home/data/banner_item.dart';
import 'package:mobile_super_app/features/home/data/banners_provider.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_launching.dart';
import 'package:mobile_super_app/core/config/app_config.dart';
import 'package:mobile_super_app/core/config/show_mocks.dart';
import 'package:mobile_super_app/core/layout/responsive.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/widgets/refreshable_scroll_view.dart';
import 'package:mobile_super_app/features/account/presentation/account_screen.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/cards/presentation/cards_tab.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';
import 'package:mobile_super_app/features/home/workspace/home_workspace.dart';
import 'package:mobile_super_app/features/home/workspace/live/mini_app_home_widget_card.dart';
import 'package:mobile_super_app/features/mini_apps/data/mock_mini_apps.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_routes.dart';
import 'package:mobile_super_app/features/mini_apps/mini_apps_providers.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/regulators.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_grid_tile.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_apps_tab.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  static const primaryGreen = Color(0xFF1B6329);
  static const backgroundColor = Color(0xFFF5F6F8);

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> with MiniAppLaunching {
  static const primaryGreen = HomeScreen.primaryGreen;
  static const backgroundColor = HomeScreen.backgroundColor;

  /// Most apps Home shows, real ones first (the Mini apps tab lists them all).
  static const _homeAppCount = 8;

  String _query = '';

  /// Bottom-nav index: 0 = Home, 1 = Mini apps, 2 = Cards, 3 = Account.
  int _tab = 0;

  /// Tabs other than Home are built on their first visit, then kept.
  final _visited = <int>{0};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (ref.read(sessionManagerProvider).consumeAccountRestored()) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(content: Text(context.l10n.accountRestoredNotice)),
          );
      }
    });
  }

  void _selectTab(int index) {
    setState(() {
      _tab = index;
      _visited.add(index);
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    // System back on any other tab returns to Home instead of leaving the app.
    return PopScope(
      canPop: _tab == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _selectTab(0);
      },
      child: LayoutBuilder(
        builder: (context, constraints) {
          final rail = Responsive.useRail(constraints.maxWidth);
          final tabs = IndexedStack(
            index: _tab,
            children: [
              _buildHomeTab(),
              _visited.contains(1)
                  ? MiniAppsTab(onOpenAccount: () => _selectTab(3))
                  : const SizedBox.shrink(),
              _visited.contains(2)
                  ? CardsTab(onOpenAccount: () => _selectTab(3))
                  : const SizedBox.shrink(),
              // No profile request until the Account tab is first opened.
              _visited.contains(3)
                  ? const AccountScreen()
                  : const SizedBox.shrink(),
            ],
          );
          return Scaffold(
            backgroundColor: backgroundColor,
            // Wide windows (tablet landscape, desktop browser) get a side rail
            bottomNavigationBar: rail ? null : _buildBottomBar(l),
            body: rail
                ? Row(
                    children: [
                      _buildRail(l),
                      Expanded(child: tabs),
                    ],
                  )
                : tabs,
          );
        },
      ),
    );
  }

  Widget _buildBottomBar(AppLocalizations l) {
    return ClipRRect(
      borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
      child: BottomNavigationBar(
        type: BottomNavigationBarType.fixed,
        backgroundColor: primaryGreen,
        elevation: 0,
        currentIndex: _tab,
        selectedItemColor: Colors.white,
        unselectedItemColor: Colors.white.withValues(alpha: 0.7),
        selectedLabelStyle: const TextStyle(fontWeight: FontWeight.bold),
        onTap: _selectTab,
        items: [
          for (final d in _destinations(l))
            BottomNavigationBarItem(
              icon: Icon(d.icon),
              activeIcon: Icon(d.activeIcon),
              label: d.label,
            ),
        ],
      ),
    );
  }

  Widget _buildRail(AppLocalizations l) {
    final unselected = Colors.white.withValues(alpha: 0.7);
    return ColoredBox(
      color: primaryGreen,
      child: SafeArea(
        right: false,
        child: NavigationRail(
          backgroundColor: primaryGreen,
          selectedIndex: _tab,
          onDestinationSelected: _selectTab,
          labelType: NavigationRailLabelType.all,
          groupAlignment: -0.9,
          indicatorColor: Colors.white.withValues(alpha: 0.18),
          selectedIconTheme: const IconThemeData(color: Colors.white),
          unselectedIconTheme: IconThemeData(color: unselected),
          selectedLabelTextStyle: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
          unselectedLabelTextStyle: TextStyle(color: unselected),
          destinations: [
            for (final d in _destinations(l))
              NavigationRailDestination(
                icon: Icon(d.icon),
                selectedIcon: Icon(d.activeIcon),
                label: Text(d.label),
              ),
          ],
        ),
      ),
    );
  }

  /// The four tabs, in [_tab] order, for the bottom bar and the side rail.
  List<({IconData icon, IconData activeIcon, String label})> _destinations(
    AppLocalizations l,
  ) => [
    (icon: Icons.home_outlined, activeIcon: Icons.home, label: l.navHome),
    (
      icon: Icons.grid_view_outlined,
      activeIcon: Icons.grid_view,
      label: l.navMiniApps,
    ),
    (icon: Icons.badge_outlined, activeIcon: Icons.badge, label: l.navCards),
    (
      icon: Icons.person_outline,
      activeIcon: Icons.person,
      label: l.navAccount,
    ),
  ];

  Widget _buildHomeTab() {
    final l = context.l10n;
    final signedIn = ref.watch(sessionStatusProvider) == SessionStatus.signedIn;
    final miniAppsHeader = _buildSectionHeader(
      l.homeMiniAppsSection,
      l.homeSeeMore,
      onAction: () => _selectTab(1),
    );
    return RefreshableScrollView(
      onRefresh: _refresh,
      header: [FsaSliverAppBar(onAccount: () => _selectTab(3))],
      edgeOffset: MediaQuery.paddingOf(context).top + kToolbarHeight,
      slivers: [
        SliverToBoxAdapter(child: _buildSearchBar()),
        SliverToBoxAdapter(
          child: HeroBannerSlider(
            onOpenMiniAppId: (appId) {
              final catalogPage =
                  ref.read(miniAppsProvider(_query)).asData?.value;
              final apps = catalogPage?.items ?? [];
              final app = apps.where((a) => a.appId == appId).firstOrNull;
              if (app != null) {
                _openMiniApp(app);
              } else {
                _openMiniApp(MiniAppSummary(
                  id: appId,
                  appId: appId,
                  name: appId,
                  integrationMethod: 'WEBVIEW',
                  status: 'ACTIVE',
                ));
              }
            },
          ),
        ),
        // Arranging: the Widget Slot sits above the "Mini apps" header.
        if (_query.isEmpty)
          _buildWorkspace(miniAppsHeader)
        else ...[
          SliverToBoxAdapter(child: miniAppsHeader),
          _buildMiniAppsGrid(),
        ],
        // CamDigiKey is a way to sign in, so it is only offered while signed out.
        if (!signedIn) SliverToBoxAdapter(child: _buildCamDigiKeyCard()),
        ..._buildRegulators(),
        const SliverToBoxAdapter(child: SizedBox(height: 24)),
      ],
    );
  }

  /// Pull-to-refresh: refetches the apps shown (the search results while
  /// searching) and the regulators, and rebuilds the Widget Slot's widget so
  /// it reloads its own data. A failure keeps what Home shows and says why.
  Future<void> _refresh() async {
    ref.read(homeWidgetGenerationProvider.notifier).bump();
    try {
      await Future.wait([
        ref.refresh(miniAppsProvider(_query).future),
        refreshMiniAppRegulators(ref),
        ref.refresh(bannersProvider.future),
      ]);
    } catch (e) {
      if (!mounted) return;
      final l = context.l10n;
      showRefreshFailed(context, e is ApiException ? e.describe(l) : l.homeCatalogLoadFailed);
    }
  }

  Widget _buildSearchBar() {
    return Padding(
      padding: const EdgeInsets.all(16.0),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
        ),
        child: TextField(
          textInputAction: TextInputAction.search,
          onSubmitted: (v) => setState(() => _query = v.trim()),
          onChanged: (v) {
            if (v.isEmpty && _query.isNotEmpty) setState(() => _query = '');
          },
          decoration: InputDecoration(
            hintText: context.l10n.homeSearchHint,
            prefixIcon: const Icon(Icons.search, color: Colors.grey),
            border: InputBorder.none,
            contentPadding: const EdgeInsets.symmetric(vertical: 14),
          ),
        ),
      ),
    );
  }

  Widget _buildSectionHeader(
    String title,
    String? actionText, {
    VoidCallback? onAction,
  }) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 24, 16, 12),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(
            child: Text(
              title,
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
          ),
          if (actionText != null)
            InkWell(
              onTap: onAction,
              borderRadius: BorderRadius.circular(8),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                child: Text(
                  actionText,
                  style: const TextStyle(
                    color: primaryGreen,
                    fontWeight: FontWeight.bold,
                    fontSize: 14,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  /// Search results: up to eight apps, the real catalog (launchable) first;
  /// mock apps fill the rest only when SHOW_MOCKS is explicitly enabled.
  Widget _buildMiniAppsGrid() {
    final l = context.l10n;
    final catalog = ref.watch(miniAppsProvider(_query));
    final showMocks = ref.watch(showMocksProvider);
    final mocks = [
      if (showMocks)
        for (final app
            in mockMiniApps.where((a) => a.matches(_query)).take(_homeAppCount))
          (app, _comingSoon),
    ];
    Widget aboveMocks(Widget status) => SliverMainAxisGroup(
      slivers: [
        SliverToBoxAdapter(child: status),
        if (mocks.isNotEmpty) _miniAppsGrid(mocks),
      ],
    );
    return catalog.when(
      // A failed refresh keeps the apps already shown.
      skipError: true,
      loading: () => aboveMocks(
        const Padding(
          padding: EdgeInsets.symmetric(vertical: 32),
          child: Center(child: CircularProgressIndicator(color: primaryGreen)),
        ),
      ),
      error: (e, _) => showMocks && mocks.isNotEmpty
          ? _miniAppsGrid(mocks)
          : SliverToBoxAdapter(
              child: _catalogMessage(
                Icons.cloud_off,
                e is ApiException ? e.describe(l) : l.homeCatalogLoadFailed,
                action: TextButton(
                  style: TextButton.styleFrom(foregroundColor: primaryGreen),
                  onPressed: () => ref.invalidate(miniAppsProvider(_query)),
                  child: Text(
                    l.commonRetry,
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
              ),
            ),
      data: (page) {
        final tiles = [
          for (final app in page.items) (app, () => _openMiniApp(app)),
          ...mocks,
        ].take(_homeAppCount).toList();
        if (tiles.isEmpty) {
          return SliverToBoxAdapter(
            child: _catalogMessage(
              Icons.apps,
              _query.isEmpty ? l.homeNoMiniApps : l.homeNoSearchResults,
            ),
          );
        }
        final grid = _miniAppsGrid(tiles);
        if (!page.fromCache || page.savedAt == null) return grid;
        return SliverMainAxisGroup(
          slivers: [
            SliverToBoxAdapter(child: _cachedHint(page.savedAt!)),
            grid,
          ],
        );
      },
    );
  }

  /// Home's arranged apps (no search): the Widget Slot, [header], the
  /// catalog's spinner or "Last updated" hint (under the header: above it, the
  /// hint would read as the widget's data age), then up to eight apps in the
  /// user's order. Mock apps appear only when SHOW_MOCKS is explicitly enabled.
  Widget _buildWorkspace(Widget header) {
    final l = context.l10n;
    final showMocks = ref.watch(showMocksProvider);
    final mockApps = showMocks ? mockMiniApps : const <MiniAppSummary>[];
    HomeWorkspace workspace(
      List<MiniAppSummary> apps, {
      required bool editable,
      Widget? status,
    }) => HomeWorkspace(
      apps: apps,
      editable: editable,
      maxApps: _homeAppCount,
      onOpen: _openApp,
      gridHeader: status == null
          ? header
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [header, status],
            ),
    );
    return ref
        .watch(miniAppsProvider(''))
        .when(
          // A failed refresh keeps the apps already shown.
          skipError: true,
          loading: () => workspace(
            mockApps,
            editable: false,
            status: const Padding(
              padding: EdgeInsets.symmetric(vertical: 32),
              child: Center(
                child: CircularProgressIndicator(color: primaryGreen),
              ),
            ),
          ),
          error: (e, _) => showMocks && mockApps.isNotEmpty
              ? workspace(mockApps, editable: false)
              : workspace(
                  const [],
                  editable: false,
                  status: _catalogMessage(
                    Icons.cloud_off,
                    e is ApiException ? e.describe(l) : l.homeCatalogLoadFailed,
                    action: TextButton(
                      style: TextButton.styleFrom(foregroundColor: primaryGreen),
                      onPressed: () => ref.invalidate(miniAppsProvider('')),
                      child: Text(
                        l.commonRetry,
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
                ),
          data: (page) => workspace(
            [...page.items, ...mockApps],
            editable: true,
            status: page.items.isEmpty && !showMocks
                ? _catalogMessage(Icons.apps, l.homeNoMiniApps)
                : page.fromCache && page.savedAt != null
                    ? _cachedHint(page.savedAt!)
                    : null,
          ),
        );
  }

  void _openApp(MiniAppSummary app) {
    if (app.integrationMethod == 'MOCK') {
      _comingSoon();
    } else {
      _openMiniApp(app);
    }
  }

  void _comingSoon() {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(context.l10n.comingSoon)));
  }

  Widget _cachedHint(DateTime savedAt) {
    final locale = Localizations.localeOf(context).toLanguageTag();
    final local = savedAt.toLocal();
    final now = DateTime.now();
    final sameDay =
        local.year == now.year &&
        local.month == now.month &&
        local.day == now.day;
    final time =
        (sameDay ? DateFormat.Hm(locale) : DateFormat.MMMd(locale).add_Hm())
            .format(local);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      child: Row(
        children: [
          const Icon(Icons.history, size: 16, color: Colors.grey),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              context.l10n.lastUpdatedAt(time),
              style: const TextStyle(color: Colors.grey, fontSize: 12),
            ),
          ),
        ],
      ),
    );
  }

  Widget _catalogMessage(IconData icon, String text, {Widget? action}) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: Semantics(
        liveRegion: true,
        child: Column(
          children: [
            Icon(icon, color: Colors.grey, size: 32),
            const SizedBox(height: 8),
            Text(text, textAlign: TextAlign.center),
            ?action,
          ],
        ),
      ),
    );
  }

  Widget _miniAppsGrid(List<(MiniAppSummary, VoidCallback)> tiles) {
    return SliverPadding(
      padding: const EdgeInsets.symmetric(horizontal: 16.0),
      sliver: SliverGrid(
        // 4 columns on phones, more on tablets and wide screens
        gridDelegate: const ResponsiveGridDelegate.tiles(),
        delegate: SliverChildBuilderDelegate((context, index) {
          final (app, onTap) = tiles[index];
          return MiniAppGridTile(app: app, onTap: onTap, iconSize: 50);
        }, childCount: tiles.length),
      ),
    );
  }

  // ignore: unused_element
  Widget _miniAppIcon(MiniAppSummary app) {
    final String? logoUrl = AppConfig.resolveAssetUrl(app.logo);

    final String initial = app.name.isNotEmpty
        ? app.name.substring(0, 1).toUpperCase()
        : 'M';
    final fallback = Container(
      width: 48,
      height: 48,
      decoration: BoxDecoration(
        color: primaryGreen.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: primaryGreen.withValues(alpha: 0.25),
          width: 1.2,
        ),
      ),
      child: Center(
        child: Text(
          initial,
          style: const TextStyle(
            color: primaryGreen,
            fontSize: 20,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
    );

    if (logoUrl == null || logoUrl.isEmpty) return fallback;

    if (logoUrl.startsWith('data:image/')) {
      try {
        final comma = logoUrl.indexOf(',');
        if (comma != -1) {
          final bytes = base64Decode(logoUrl.substring(comma + 1));
          return ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: Image.memory(
              bytes,
              width: 48,
              height: 48,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => fallback,
            ),
          );
        }
      } catch (_) {}
    }

    final uri = Uri.tryParse(logoUrl);
    final loadable =
        uri != null && (uri.scheme == 'https' || uri.scheme == 'http');
    if (!loadable) return fallback;

    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      child: Image.network(
        logoUrl,
        width: 48,
        height: 48,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => fallback,
      ),
    );
  }

  Future<void> _openMiniApp(MiniAppSummary app) => launchMiniApp(app, query: _query);

  Widget _buildCamDigiKeyCard() {
    final l = context.l10n;
    return Padding(
      padding: const EdgeInsets.all(16.0),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: const Color(0xFF134D20), // Darker green
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Row(
              children: [
                const Icon(Icons.security, color: Colors.greenAccent, size: 40),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        l.homeServicesTitle,
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 16,
                        ),
                      ),
                      Text(
                        l.homeServicesSubtitle,
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.8),
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFC8E6C9), // Light green
                  foregroundColor: primaryGreen,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                  padding: const EdgeInsets.symmetric(vertical: 12),
                ),
                onPressed: () {
                  // TODO: Wire up to url_launcher or native SDK bridge
                  debugPrint('Simulating CamDigiKey SDK launch...');
                },
                child: Text(
                  l.homeCamDigiKeyButton,
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The backend's regulators (the list kept on the device when it cannot
  /// be reached), four per row; tapping one opens its mini apps. Nothing
  /// shows, header included, until there is a list.
  List<Widget> _buildRegulators() {
    final regulators = ref.watch(miniAppRegulatorsProvider).value ?? const <Regulator>[];
    if (regulators.isEmpty) return const [];
    return [
      SliverToBoxAdapter(child: _buildSectionHeader(context.l10n.homeRegulatorsSection, null)),
      SliverPadding(
        padding: const EdgeInsets.symmetric(horizontal: 16.0),
        sliver: SliverGrid(
          gridDelegate: const ResponsiveGridDelegate.regulators(),
          delegate: SliverChildListDelegate([
            for (final r in regulators)
              RegulatorCard(
                key: ValueKey('homeRegulator:${r.key}'),
                regulator: r,
                onTap: () => context.push(MiniAppRoutes.regulator(r.key)),
              ),
          ]),
        ),
      ),
    ];
  }
}

class HeroBannerSlider extends ConsumerStatefulWidget {
  const HeroBannerSlider({super.key, this.onOpenMiniAppId});

  final void Function(String appId)? onOpenMiniAppId;

  @override
  ConsumerState<HeroBannerSlider> createState() => _HeroBannerSliderState();
}

class _HeroBannerSliderState extends ConsumerState<HeroBannerSlider> {
  int _currentIndex = 0;

  static const double _bannerAspect = 388 / 151;
  static const double _phoneHeight = 140;
  static const double _maxBannerWidth = 440;
  static const double _gap = 12;

  String _resolveUrl(String raw) {
    if (raw.isEmpty) return '';
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
    final base = AppConfig.apiBaseUrl.replaceAll(RegExp(r'/+$'), '');
    final path = raw.startsWith('/') ? raw : '/$raw';
    return '$base$path';
  }

  Future<void> _handleBannerTap(BannerItem banner) async {
    switch (banner.actionType) {
      case 'MINI_APP':
        if (banner.actionValue != null && banner.actionValue!.trim().isNotEmpty) {
          widget.onOpenMiniAppId?.call(banner.actionValue!.trim());
        }
        break;
      case 'EXTERNAL_URL':
        if (banner.actionValue != null && banner.actionValue!.trim().isNotEmpty) {
          final uri = Uri.tryParse(banner.actionValue!.trim());
          if (uri != null && (uri.scheme == 'http' || uri.scheme == 'https')) {
            try {
              await launchUrl(uri, mode: LaunchMode.externalApplication);
            } catch (_) {}
          }
        }
        break;
      case 'IN_APP_ROUTE':
        if (banner.actionValue != null && banner.actionValue!.trim().isNotEmpty) {
          context.push(banner.actionValue!.trim());
        }
        break;
      case 'NONE':
      default:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final bannersAsync = ref.watch(bannersProvider);
    final banners = bannersAsync.asData?.value ?? const [];

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16.0),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth;
          final count = banners.isNotEmpty ? banners.length : 1;
          final perView = (width / _maxBannerWidth).ceil().clamp(1, count);
          final height = perView == 1
              ? _phoneHeight
              : (width / perView - _gap) / _bannerAspect;

          if (banners.isNotEmpty) {
            return _buildLiveBannerSlider(banners, perView, height);
          }
          return _buildDefaultBannerSlider(perView, height);
        },
      ),
    );
  }

  Widget _buildLiveBannerSlider(
      List<BannerItem> banners, int perView, double height) {
    final wide = perView > 1;
    final safeIndex = _currentIndex.clamp(0, banners.length - 1);

    return Column(
      children: [
        CarouselSlider(
          options: CarouselOptions(
            height: height,
            viewportFraction: 1.0 / perView,
            padEnds: !wide,
            autoPlay: banners.length > 1,
            autoPlayInterval: const Duration(seconds: 4),
            onPageChanged: (index, reason) {
              setState(() {
                _currentIndex = index;
              });
            },
          ),
          items: banners.map((banner) {
            final resolvedUrl = _resolveUrl(banner.imageUrl);
            return GestureDetector(
              onTap: () => _handleBannerTap(banner),
              child: Container(
                width: double.infinity,
                margin: wide
                    ? const EdgeInsets.symmetric(horizontal: _gap / 2)
                    : EdgeInsets.zero,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  color: HomeScreen.primaryGreen,
                ),
                clipBehavior: Clip.antiAlias,
                child: resolvedUrl.isNotEmpty
                    ? Image.network(
                        resolvedUrl,
                        fit: BoxFit.cover,
                        errorBuilder: (context, error, stackTrace) =>
                            _defaultBannerContent(),
                      )
                    : _defaultBannerContent(),
              ),
            );
          }).toList(),
        ),
        if (banners.length > 1) ...[
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: banners.asMap().entries.map((entry) {
              return Container(
                margin: const EdgeInsets.symmetric(horizontal: 4),
                width: safeIndex == entry.key ? 16 : 8,
                height: 8,
                decoration: BoxDecoration(
                  color: safeIndex == entry.key
                      ? HomeScreen.primaryGreen
                      : Colors.grey.shade400,
                  borderRadius: BorderRadius.circular(4),
                ),
              );
            }).toList(),
          ),
        ],
      ],
    );
  }

  Widget _buildDefaultBannerSlider(int perView, double height) {
    final wide = perView > 1;
    final defaultList = const ['assets/images/banner1.png'];
    return Column(
      children: [
        CarouselSlider(
          options: CarouselOptions(
            height: height,
            viewportFraction: 1.0 / perView,
            padEnds: !wide,
            autoPlay: false,
            onPageChanged: (index, reason) {
              setState(() {
                _currentIndex = index;
              });
            },
          ),
          items: defaultList.map((item) {
            return Container(
              width: double.infinity,
              margin: wide
                  ? const EdgeInsets.symmetric(horizontal: _gap / 2)
                  : EdgeInsets.zero,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                color: HomeScreen.primaryGreen,
              ),
              clipBehavior: Clip.antiAlias,
              child: Image.asset(
                item,
                fit: BoxFit.cover,
                errorBuilder: (context, error, stackTrace) =>
                    _defaultBannerContent(),
              ),
            );
          }).toList(),
        ),
      ],
    );
  }

  Widget _defaultBannerContent() {
    return Stack(
      children: [
        Positioned(
          left: 16,
          top: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'FSA SUPERAPP,',
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                  fontSize: 18,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                context.l10n.homeBannerTagline,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 14,
                ),
              ),
            ],
          ),
        ),
        Positioned(
          right: -10,
          bottom: -10,
          child: Icon(
            Icons.phone_android,
            size: 100,
            color: Colors.white.withValues(alpha: 0.5),
          ),
        ),
      ],
    );
  }
}
