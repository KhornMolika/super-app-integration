import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/api_client.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/mini_apps/mini_apps_providers.dart';
import 'package:mobile_super_app/features/mini_apps/data/regulator_repository.dart';

import 'support/fake_adapter.dart';

void main() {
  late String mode; // 'ok', 'offline' or 'error'
  late List<Map<String, String>> items;
  late InMemoryKeyValueStore kv;

  RegulatorRepository build() => RegulatorRepository(
    createDio(
      baseUrl: 'https://api.test',
      allowCleartext: false,
      adapter: FakeAdapter(
        (r) => switch (mode) {
          'offline' => throw DioException.connectionError(
            requestOptions: RequestOptions(path: r.path),
            reason: 'down',
          ),
          'error' => FakeReply(500),
          _ => FakeReply(200, {'items': items}),
        },
      ),
    ),
    kv,
  );

  List<String> keys(List<dynamic> regulators) => [
    for (final r in regulators) r.key as String,
  ];

  setUp(() {
    mode = 'ok';
    items = [
      {'key': 'FTC', 'name': 'FinTech Center (FTC)'},
      {'key': 'IRC', 'name': 'Insurance Regulator of Cambodia (IRC)'},
    ];
    kv = InMemoryKeyValueStore();
  });

  test(
    'a successful load is kept, then served offline and on a server error',
    () async {
      expect(keys(await build().fetchAll()), ['ftc', 'irc']);
      mode = 'offline';
      final offline = await build().fetchAll();
      expect(keys(offline), ['ftc', 'irc']);
      expect(offline.first.name, 'FinTech Center (FTC)');
      mode = 'error';
      expect(keys(await build().fetchAll()), ['ftc', 'irc']);
    },
  );

  test('each successful load replaces the kept list', () async {
    await build().fetchAll();
    items = [
      {'key': 'TR', 'name': 'Trust Regulator (TR)'},
    ];
    await build().fetchAll();
    mode = 'offline';
    expect(keys(await build().fetchAll()), ['tr']);
  });

  test(
    'with nothing kept (or a corrupt entry), a failed load throws',
    () async {
      mode = 'offline';
      await expectLater(build().fetchAll(), throwsA(isA<ApiException>()));
      await kv.setString(RegulatorRepository.cacheKey, '{not json');
      await expectLater(build().fetchAll(), throwsA(isA<ApiException>()));
    },
  );

  test(
    'the list reloads when the network comes back, not when it goes',
    () async {
      final adapter = FakeAdapter((r) => FakeReply(200, {'items': items}));
      final c = ProviderContainer(
        overrides: [
          keyValueStoreProvider.overrideWithValue(kv),
          tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
          httpAdapterProvider.overrideWithValue(adapter),
        ],
      );
      addTearDown(c.dispose);
      final sub = c.listen(miniAppRegulatorsProvider, (_, _) {});
      addTearDown(sub.close);
      await c.read(miniAppRegulatorsProvider.future);
      expect(adapter.count('/mobile/regulators'), 1);

      c.read(networkStatusProvider.notifier).report(online: false);
      await Future<void>.delayed(Duration.zero);
      expect(adapter.count('/mobile/regulators'), 1);

      c.read(networkStatusProvider.notifier).report(online: true);
      await c.read(miniAppRegulatorsProvider.future);
      expect(adapter.count('/mobile/regulators'), 2);
    },
  );
}
