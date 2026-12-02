import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/connectivity_monitor.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/update/remote_config_controller.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';

/// App-wide background reactions:
/// - app resumed      -> refresh the remote config (at most hourly) and an
///                       expiring session;
///                       while offline, also re-probe by refetching the catalog;
/// - network is back  -> refresh the session and refetch screens that may be
///                       showing cached data.
/// Started once from main(). Widget tests never start it, so they never touch
/// the connectivity platform channel or the lifecycle observer.
class AppCoordinator with WidgetsBindingObserver {
  AppCoordinator(this._ref);
  final Ref _ref;
  StreamSubscription<bool>? _connectivity;
  bool _started = false;

  void start() {
    if (_started) return;
    _started = true;
    WidgetsBinding.instance.addObserver(this);
    _connectivity = _ref.read(connectivitySourceProvider).onlineChanges.listen(
          (online) => _ref.read(networkStatusProvider.notifier).report(online: online),
          onError: (Object _) {},
        );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(onResumed());
  }

  @visibleForTesting
  Future<void> onResumed() async {
    // While offline nothing else probes the network again (connectivity events
    // may never fire): refetching the catalog does, and a success clears it.
    if (_ref.read(networkStatusProvider) == NetworkState.offline) {
      _ref.invalidate(miniAppsProvider);
    }
    await _ref.read(remoteConfigProvider.notifier).refreshIfStale();
    await _ref.read(sessionManagerProvider).refreshIfNeeded();
  }

  @visibleForTesting
  Future<void> onReconnected() async {
    _ref.invalidate(miniAppsProvider);
    _ref.invalidate(profileProvider);
    await _ref.read(sessionManagerProvider).refreshIfNeeded();
  }

  void dispose() {
    if (_started) WidgetsBinding.instance.removeObserver(this);
    _connectivity?.cancel();
  }
}

final appCoordinatorProvider = Provider<AppCoordinator>((ref) {
  final coordinator = AppCoordinator(ref);
  ref.listen<NetworkState>(networkStatusProvider, (prev, next) {
    if (prev == NetworkState.offline && next == NetworkState.online) {
      unawaited(coordinator.onReconnected());
    }
  });
  ref.onDispose(coordinator.dispose);
  return coordinator;
});
