import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/update/remote_config_controller.dart';
import 'package:mobile_super_app/core/update/update_policy.dart';

import 'support/fake_adapter.dart';

const _json = {
  'ios': {'minVersion': '1.0.0', 'latestVersion': '1.0.0', 'storeUrl': null},
  'android': {'minVersion': '2.0.0', 'latestVersion': '2.1.0', 'storeUrl': 'https://play.google.com/x'},
  'updateMessage': {'en': null, 'km': null},
  'legal': {'privacyPolicyUrl': {'en': 'https://p'}, 'termsUrl': {}},
};

void main() {
  late bool offline;
  late InMemoryKeyValueStore kv;
  late FakeAdapter adapter;

  ProviderContainer build() {
    adapter = FakeAdapter((r) {
      if (offline) {
        throw DioException.connectionError(requestOptions: RequestOptions(path: r.path), reason: 'x');
      }
      expect(r.path, '/mobile/app-config');
      expect(r.authorization, isNull); // public endpoint, no token
      return FakeReply(200, _json);
    });
    final c = ProviderContainer(overrides: [
      keyValueStoreProvider.overrideWithValue(kv),
      httpAdapterProvider.overrideWithValue(adapter),
      appVersionProvider.overrideWith((ref) async => const AppVersion('1.5.0', '7')),
    ]);
    addTearDown(c.dispose);
    return c;
  }

  setUp(() {
    offline = false;
    kv = InMemoryKeyValueStore();
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
  });
  tearDown(() => debugDefaultTargetPlatformOverride = null);

  test('refresh fetches, exposes and caches the config', () async {
    final c = build();
    expect(c.read(remoteConfigProvider), isNull);
    await c.read(remoteConfigProvider.notifier).refresh();
    expect(c.read(remoteConfigProvider)!.android.minVersion, '2.0.0');
    expect(jsonDecode(kv.getString(AppPreferences.remoteConfigKey)!)['android']['latestVersion'], '2.1.0');
  });

  test('the cached config is used offline, so the update gate still applies', () async {
    await build().read(remoteConfigProvider.notifier).refresh();
    offline = true;
    final c2 = build();
    await c2.read(remoteConfigProvider.notifier).refresh(); // fails silently
    expect(c2.read(remoteConfigProvider)!.android.minVersion, '2.0.0');
    await c2.read(appVersionProvider.future);
    expect(c2.read(updateRequirementProvider), UpdateRequirement.required);
  });

  test('no config / unknown version -> none', () async {
    offline = true;
    final c = build();
    await c.read(remoteConfigProvider.notifier).refresh();
    expect(c.read(updateRequirementProvider), UpdateRequirement.none);
  });

  test('refreshIfStale skips a recent fetch but fetches when never fetched', () async {
    final c = build();
    await c.read(remoteConfigProvider.notifier).refreshIfStale(); // never fetched -> fetches
    expect(adapter.count('/mobile/app-config'), 1);
    await c.read(remoteConfigProvider.notifier).refreshIfStale(); // fresh -> skipped
    expect(adapter.count('/mobile/app-config'), 1);
  });
}
