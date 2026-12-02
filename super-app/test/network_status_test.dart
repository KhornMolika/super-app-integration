import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/network/api_client.dart';
import 'package:mobile_super_app/core/network/network_status.dart';

import 'support/fake_adapter.dart';

void main() {
  test('notifier starts online and only changes on real transitions', () {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    final seen = <NetworkState>[];
    c.listen(networkStatusProvider, (_, next) => seen.add(next));
    final n = c.read(networkStatusProvider.notifier);
    expect(c.read(networkStatusProvider), NetworkState.online);
    n.report(online: false);
    n.report(online: false);
    n.report(online: true);
    expect(seen, [NetworkState.offline, NetworkState.online]);
  });

  test('interceptor: connection errors mean offline; any HTTP response (even 500) means online', () async {
    final reports = <bool>[];
    var down = true;
    final dio = createDio(
      baseUrl: 'https://api.test',
      allowCleartext: false,
      onNetworkResult: reports.add,
      adapter: FakeAdapter((r) {
        if (down) throw DioException.connectionError(requestOptions: RequestOptions(path: r.path), reason: 'x');
        return FakeReply(500, {});
      }),
    );
    await expectLater(dio.get<dynamic>('/a'), throwsA(isA<DioException>()));
    down = false;
    await expectLater(dio.get<dynamic>('/a'), throwsA(isA<DioException>()));
    expect(reports, [false, true]);
  });
}
