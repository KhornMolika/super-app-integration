import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';

class AppVersion {
  const AppVersion(this.version, this.buildNumber);
  final String version;
  final String buildNumber;

  /// e.g. `1.0.6 (12)`.
  String get display => buildNumber.isEmpty ? version : '$version ($buildNumber)';
}

/// Installed app version. No retry: in tests the plugin is absent and the
/// provider simply stays in error (treated as "unknown" = no forced update).
final appVersionProvider = FutureProvider<AppVersion>(
  (ref) async {
    final info = await PackageInfo.fromPlatform();
    return AppVersion(info.version, info.buildNumber);
  },
  retry: (_, _) => null,
);
