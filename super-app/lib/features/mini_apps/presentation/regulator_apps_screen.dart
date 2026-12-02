import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_launching.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/widgets/refreshable_scroll_view.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/widgets/filter_controls.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';
import 'package:mobile_super_app/features/mini_apps/mini_apps_providers.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_icon.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/regulators.dart';

/// One organization's mini apps (opened from Home's Regulators section): its
/// logo and name, then a list of the catalog apps it publishes, one per row.
/// Tapping an app launches it.
class RegulatorAppsScreen extends ConsumerStatefulWidget {
  const RegulatorAppsScreen({super.key, required this.regulatorKey});

  /// Lowercased organization code, as [MiniAppSummary.regulator].
  final String regulatorKey;

  @override
  ConsumerState<RegulatorAppsScreen> createState() => _RegulatorAppsScreenState();
}

class _RegulatorAppsScreenState extends ConsumerState<RegulatorAppsScreen> with MiniAppLaunching {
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
    final key = widget.regulatorKey;
    // The kept list names it; a key the list lacks still shows a name.
    final regulator = ref.watch(miniAppRegulatorsProvider).value?.where((r) => r.key == key).firstOrNull ??
        Regulator(key: key, name: key.toUpperCase());
    final name = regulatorName(l, regulator);
    return Scaffold(
      backgroundColor: HomeScreen.backgroundColor,
      appBar: AppBar(
        backgroundColor: HomeScreen.primaryGreen,
        foregroundColor: Colors.white,
        centerTitle: true,
        flexibleSpace: const FsaHeaderBackground(),
        title: Text(name, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
      ),
      body: SafeArea(
        top: false,
        child: RefreshableScrollView(
          onRefresh: _refresh,
          slivers: [
            SliverToBoxAdapter(child: _header(regulator, name)),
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
                  data: (all) => [_list(all.where((a) => a.regulator == key).toList())],
                ),
          ],
        ),
      ),
    );
  }

  /// White card: the logo beside the full name (the app bar may cut it).
  Widget _header(Regulator regulator, String name) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
          child: Row(
            children: [
              ExcludeSemantics(child: SizedBox.square(dimension: 56, child: RegulatorLogo(regulator))),
              const SizedBox(width: 12),
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(name, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ),
        ),
      );

  /// One app per row: icon, name and description; tapping launches it.
  Widget _list(List<MiniAppSummary> apps) {
    if (apps.isEmpty) {
      return SliverToBoxAdapter(child: ListMessage(icon: Icons.apps, text: context.l10n.regulatorAppsEmpty));
    }
    final locale = Localizations.localeOf(context);
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      sliver: SliverList.separated(
        itemCount: apps.length,
        separatorBuilder: (_, _) => const SizedBox(height: 8),
        itemBuilder: (context, i) {
          final app = apps[i];
          final description = app.description?.trim() ?? '';
          return Material(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            clipBehavior: Clip.antiAlias,
            child: ListTile(
              key: ValueKey('regulatorApp:${app.appId}'),
              contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              leading: MiniAppIcon(app: app, size: 40),
              title: Text(
                app.displayName(locale),
                style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
              ),
              subtitle: description.isEmpty
                  ? null
                  : Text(
                      description,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
                    ),
              trailing: Icon(Icons.chevron_right, color: Colors.grey.shade500),
              onTap: () => launchMiniApp(app),
            ),
          );
        },
      ),
    );
  }
}
