import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/app_coordinator.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/connectivity_monitor.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'account_repository_test.dart' show profileBody;
import 'support/fake_adapter.dart';

class FakeConnectivity implements ConnectivitySource {
  final controller = StreamController<bool>.broadcast();
  @override
  Stream<bool> get onlineChanges => controller.stream;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late FakeConnectivity connectivity;
  late FakeAdapter adapter;
  late ProviderContainer c;

  setUp(() {
    connectivity = FakeConnectivity();
    adapter = FakeAdapter((r) => switch (r.path) {
          '/mobile/auth/refresh' => FakeReply(200, sessionJson(access: 'fresh', refresh: 'r2')),
          '/mobile/me' => FakeReply(200, profileBody()),
          _ => FakeReply(200, {'items': [], 'total': 0, 'limit': 50, 'offset': 0}),
        });
    c = ProviderContainer(overrides: [
      connectivitySourceProvider.overrideWithValue(connectivity),
      tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
      httpAdapterProvider.overrideWithValue(adapter),
    ]);
    addTearDown(c.dispose);
  });

  test('platform connectivity events drive the network state', () async {
    c.read(appCoordinatorProvider).start();
    connectivity.controller.add(false);
    await Future<void>.delayed(Duration.zero);
    expect(c.read(networkStatusProvider), NetworkState.offline);
    connectivity.controller.add(true);
    await Future<void>.delayed(Duration.zero);
    expect(c.read(networkStatusProvider), NetworkState.online);
  });

  test('back online: refetches the catalog', () async {
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
    final sub = c.listen(miniAppsProvider(''), (_, _) {});
    addTearDown(sub.close);
    await c.read(miniAppsProvider('').future);
    final before = adapter.count('/mobile/mini-apps');
    c.read(appCoordinatorProvider).start();
    c.read(networkStatusProvider.notifier).report(online: false);
    c.read(networkStatusProvider.notifier).report(online: true);
    await Future<void>.delayed(const Duration(milliseconds: 20));
    await c.read(miniAppsProvider('').future);
    expect(adapter.count('/mobile/mini-apps'), greaterThan(before));
  });

  test('back online: refetches the profile', () async {
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
    final sub = c.listen(profileProvider, (_, _) {});
    addTearDown(sub.close);
    await c.read(profileProvider.future);
    final before = adapter.count('/mobile/me');
    c.read(appCoordinatorProvider).start();
    c.read(networkStatusProvider.notifier).report(online: false);
    c.read(networkStatusProvider.notifier).report(online: true);
    await Future<void>.delayed(const Duration(milliseconds: 20));
    await c.read(profileProvider.future);
    expect(adapter.count('/mobile/me'), greaterThan(before));
  });

  test('back online: refreshes an expiring session', () async {
    // Signed in with a nearly expired token and no request made yet, so only
    // the reconnect can trigger the refresh.
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson(expiresIn: 30)));
    c.read(appCoordinatorProvider).start();
    c.read(networkStatusProvider.notifier).report(online: false);
    c.read(networkStatusProvider.notifier).report(online: true);
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(adapter.count('/mobile/auth/refresh'), 1);
    expect(c.read(sessionManagerProvider).accessToken, 'fresh');
  });

  test('resume refreshes an expiring session', () async {
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson(expiresIn: 30)));
    await c.read(appCoordinatorProvider).onResumed();
    expect(c.read(sessionManagerProvider).accessToken, 'fresh');
  });

  test('resume while offline refetches the catalog as a probe', () async {
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
    final sub = c.listen(miniAppsProvider(''), (_, _) {});
    addTearDown(sub.close);
    await c.read(miniAppsProvider('').future);
    final before = adapter.count('/mobile/mini-apps');
    c.read(networkStatusProvider.notifier).report(online: false);
    await c.read(appCoordinatorProvider).onResumed();
    await c.read(miniAppsProvider('').future);
    expect(adapter.count('/mobile/mini-apps'), greaterThan(before));
    // The refetch succeeded, so the interceptor cleared the offline state.
    expect(c.read(networkStatusProvider), NetworkState.online);
  });

  test('resume while online does not refetch the catalog', () async {
    await c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
    final sub = c.listen(miniAppsProvider(''), (_, _) {});
    addTearDown(sub.close);
    await c.read(miniAppsProvider('').future);
    final before = adapter.count('/mobile/mini-apps');
    await c.read(appCoordinatorProvider).onResumed();
    await c.read(miniAppsProvider('').future);
    expect(adapter.count('/mobile/mini-apps'), before);
  });
}
