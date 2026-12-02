import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/mini_apps/data/regulator_repository.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/regulators.dart';

/// Every app shown on the Mini apps tab, in catalog order: the catalog's first
/// page, shared with Home (offline cache included). The tab searches and
/// filters it locally. Retry invalidates `miniAppsProvider('')`.
final miniAppDirectoryProvider = FutureProvider.autoDispose<List<MiniAppSummary>>(
  (ref) async => (await ref.watch(miniAppsProvider('').future)).items,
  // The UI has an explicit Retry button instead of Riverpod's automatic retry.
  retry: (_, _) => null,
);

/// Pull-to-refresh for the screens built on [miniAppDirectoryProvider]:
/// refetches the catalog, completing with the new list or the load's error.
Future<List<MiniAppSummary>> refreshMiniAppDirectory(WidgetRef ref) {
  ref.invalidate(miniAppsProvider(''));
  return ref.refresh(miniAppDirectoryProvider.future);
}

/// Pull-to-refresh for the regulators. Never fails: on a failed load the
/// screens keep the list they have.
Future<void> refreshMiniAppRegulators(WidgetRef ref) =>
    ref.refresh(miniAppRegulatorsProvider.future).then<void>((_) {}, onError: (_) {});

final regulatorRepositoryProvider =
    Provider<RegulatorRepository>(
  (ref) => RegulatorRepository(ref.watch(apiClientProvider).dio, ref.watch(keyValueStoreProvider)),
);

/// The regulators the Mini apps tab filters by, FTC first (the last list
/// kept on the device when the backend cannot be reached).
final miniAppRegulatorsProvider = FutureProvider.autoDispose<List<Regulator>>(
  (ref) {
    // Reloads when the network comes back, replacing a list served offline.
    // Only then: a request made on going offline would be a network probe of
    // its own.
    ref.listen(networkStatusProvider, (previous, next) {
      if (previous == NetworkState.offline && next == NetworkState.online) ref.invalidateSelf();
    });
    return ref.watch(regulatorRepositoryProvider).fetchAll();
  },
  retry: (_, _) => null,
);
