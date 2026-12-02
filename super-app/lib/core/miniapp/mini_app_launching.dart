import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_dispatcher.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';

/// Opening a catalog app from a screen (Home, the Mini apps tab, an
/// organization's apps): one launch at a time, through the dispatcher.
mixin MiniAppLaunching<T extends ConsumerStatefulWidget> on ConsumerState<T> {
  bool _launching = false;

  /// Launches [app]; offline, says so instead. A blocked tap would never test
  /// the network again, so the catalog for [query] is refetched as the probe
  /// (a success clears offline).
  Future<void> launchMiniApp(MiniAppSummary app, {String query = ''}) async {
    if (_launching) return;
    if (ref.read(networkStatusProvider) == NetworkState.offline) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(context.l10n.offlineOpenMiniApp)));
      ref.invalidate(miniAppsProvider(query));
      return;
    }
    _launching = true;
    try {
      await ref.read(miniAppDispatcherProvider).open(context, app);
    } finally {
      _launching = false;
    }
  }
}
