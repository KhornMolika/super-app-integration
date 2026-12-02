import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/update/remote_app_config.dart';
import 'package:mobile_super_app/core/update/update_policy.dart';

PlatformUpdateConfig cfg(String min, String latest) =>
    PlatformUpdateConfig(minVersion: min, latestVersion: latest, storeUrl: 'https://store');

void main() {
  test('compareVersions: numeric, missing parts are zero, build metadata ignored', () {
    expect(UpdatePolicy.compareVersions('1.0', '1.0.0'), 0);
    expect(UpdatePolicy.compareVersions('1.10.0', '1.9.9'), 1);
    expect(UpdatePolicy.compareVersions('1.0.6', '1.0.10'), -1);
    expect(UpdatePolicy.compareVersions('2', '1.99.99'), 1);
    expect(UpdatePolicy.compareVersions('1.0.0+7', '1.0.0'), 0);
  });

  test('evaluate', () {
    expect(UpdatePolicy.evaluate(installed: '1.0.0', config: cfg('1.0.0', '1.0.0')), UpdateRequirement.none);
    expect(UpdatePolicy.evaluate(installed: '1.0.0', config: cfg('1.0.0', '1.0.6')), UpdateRequirement.optional);
    expect(UpdatePolicy.evaluate(installed: '1.0.5', config: cfg('1.0.6', '1.0.6')), UpdateRequirement.required);
    expect(UpdatePolicy.evaluate(installed: '1.0.0', config: null), UpdateRequirement.none);
    expect(UpdatePolicy.evaluate(installed: '', config: cfg('9.0.0', '9.0.0')), UpdateRequirement.none);
    expect(UpdatePolicy.evaluate(installed: 'dev', config: cfg('9.0.0', '9.0.0')), UpdateRequirement.none);
  });

  test('RemoteAppConfig parses defensively and resolves per platform/locale', () {
    final c = RemoteAppConfig.fromJson({
      'ios': {'minVersion': '1.0.0', 'latestVersion': '1.0.6', 'storeUrl': 'https://apps.apple.com/x'},
      'android': {'minVersion': 3},
      'updateMessage': {'en': 'Update please', 'km': null},
      'legal': {
        'privacyPolicyUrl': {'en': 'https://p/en', 'km': 'https://p/km'},
        'termsUrl': {'en': 'https://t/en'},
      },
    });
    expect(c.forPlatform(TargetPlatform.iOS)!.latestVersion, '1.0.6');
    expect(c.forPlatform(TargetPlatform.android)!.minVersion, '0.0.0');
    expect(c.forPlatform(TargetPlatform.macOS), isNull);
    expect(c.updateMessage.resolve('km'), 'Update please'); // falls back to en
    expect(c.privacyPolicyUrl.resolve('km'), 'https://p/km');
    expect(c.termsUrl.resolve('km'), 'https://t/en');
    expect(RemoteAppConfig.fromJson(c.toJson()).toJson(), c.toJson());
    expect(RemoteAppConfig.fromJson('garbage').forPlatform(TargetPlatform.iOS)!.minVersion, '0.0.0');
  });
}
