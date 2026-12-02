import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/update/remote_app_config.dart';
import 'package:mobile_super_app/core/update/update_policy.dart';

/// Last known remote config: the cached copy at start-up, replaced by each
/// successful fetch. Failures keep the cached copy (offline-safe gate).
class RemoteConfigController extends Notifier<RemoteAppConfig?> {
  static const staleAfter = Duration(hours: 1);
  static const fetchTimeout = Duration(seconds: 5);

  DateTime? _fetchedAt;

  @override
  RemoteAppConfig? build() {
    final raw = ref.watch(appPreferencesProvider).remoteConfigJson;
    if (raw == null) return null;
    try {
      return RemoteAppConfig.fromJson(jsonDecode(raw));
    } catch (_) {
      return null;
    }
  }

  Future<void> refresh() async {
    try {
      final cfg = await ref.read(remoteConfigRepositoryProvider).fetch().timeout(fetchTimeout);
      _fetchedAt = DateTime.now();
      state = cfg;
      await ref.read(appPreferencesProvider).setRemoteConfigJson(jsonEncode(cfg.toJson()));
    } catch (_) {
      // Offline / server trouble: keep what we have.
    }
  }

  /// On resume: at most one fetch per [staleAfter].
  Future<void> refreshIfStale() async {
    final last = _fetchedAt;
    if (last != null && DateTime.now().difference(last) < staleAfter) return;
    await refresh();
  }
}

final remoteConfigProvider =
    NotifierProvider<RemoteConfigController, RemoteAppConfig?>(RemoteConfigController.new);

/// What the installed build must do. Web builds and unknown versions: none.
final updateRequirementProvider = Provider<UpdateRequirement>((ref) {
  if (kIsWeb) return UpdateRequirement.none;
  final cfg = ref.watch(remoteConfigProvider);
  final version = switch (ref.watch(appVersionProvider)) {
    AsyncData(:final value) => value,
    _ => null,
  };
  if (cfg == null || version == null) return UpdateRequirement.none;
  return UpdatePolicy.evaluate(
    installed: version.version,
    config: cfg.forPlatform(defaultTargetPlatform),
  );
});
