import 'package:mobile_super_app/core/update/remote_app_config.dart';

enum UpdateRequirement { none, optional, required }

class UpdatePolicy {
  const UpdatePolicy._();

  static final _version = RegExp(r'^\d+(\.\d+)*(\+.*)?$');

  /// Numeric x.y.z comparison: -1, 0 or 1. Missing parts count as 0 and
  /// `+build` metadata is ignored.
  static int compareVersions(String a, String b) {
    List<int> parts(String v) =>
        v.split('+').first.split('.').map((s) => int.tryParse(s.trim()) ?? 0).toList();
    final x = parts(a);
    final y = parts(b);
    for (var i = 0; i < 3; i++) {
      final d = (i < x.length ? x[i] : 0) - (i < y.length ? y[i] : 0);
      if (d != 0) return d.sign;
    }
    return 0;
  }

  /// Fails open: an unknown installed version or a missing config never blocks.
  static UpdateRequirement evaluate({
    required String installed,
    required PlatformUpdateConfig? config,
  }) {
    if (config == null || !_version.hasMatch(installed.trim())) return UpdateRequirement.none;
    if (compareVersions(installed, config.minVersion) < 0) return UpdateRequirement.required;
    if (compareVersions(installed, config.latestVersion) < 0) return UpdateRequirement.optional;
    return UpdateRequirement.none;
  }
}
