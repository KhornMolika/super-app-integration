import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/config/app_config.dart';
import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_launcher.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_service.dart';
import 'package:mobile_super_app/core/network/api_client.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/core/storage/tnc_store.dart';
import 'package:mobile_super_app/core/update/remote_config_repository.dart';
import 'package:mobile_super_app/features/auth/data/auth_repository.dart';
import 'package:mobile_super_app/features/catalog/data/cached_catalog.dart';
import 'package:mobile_super_app/features/catalog/data/catalog_repository.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';

final tokenStoreProvider = Provider<TokenStore>((ref) => SecureTokenStore());
final tncStoreProvider = Provider<TncStore>((ref) => TncStore());

/// Tests override this to route both Dios through a fake adapter.
final httpAdapterProvider = Provider<HttpClientAdapter?>((ref) => null);

/// Reactive server URL provider that allows dynamic switching at runtime.
class ServerUrlNotifier extends Notifier<String> {
  @override
  String build() => AppConfig.apiBaseUrl;

  Future<void> updateUrl(String? url) async {
    await AppConfig.saveRuntimeOverride(url);
    state = AppConfig.apiBaseUrl;
  }
}

final serverUrlProvider = NotifierProvider<ServerUrlNotifier, String>(
  ServerUrlNotifier.new,
);

void Function(bool online) _networkReporter(Ref ref) =>
    (online) => ref.read(networkStatusProvider.notifier).report(online: online);

final _publicDioProvider = Provider<Dio>((ref) {
  final baseUrl = ref.watch(serverUrlProvider);
  return createDio(
    baseUrl: baseUrl,
    allowCleartext: AppConfig.allowCleartext,
    adapter: ref.watch(httpAdapterProvider),
    onNetworkResult: _networkReporter(ref),
  );
});

final remoteConfigRepositoryProvider = Provider<RemoteConfigRepository>(
  (ref) => RemoteConfigRepository(ref.watch(_publicDioProvider)),
);

final Provider<AuthRepository> authRepositoryProvider =
    Provider<AuthRepository>((ref) {
      return AuthRepository(
        publicDio: ref.watch(_publicDioProvider),
        // Lazy: ApiClient depends on SessionManager, which depends on this.
        authedDio: () => ref.read(apiClientProvider).dio,
      );
    });

final Provider<SessionManager>
sessionManagerProvider = Provider<SessionManager>((ref) {
  final m = SessionManager(
    store: ref.watch(tokenStoreProvider),
    remote: ref.watch(authRepositoryProvider),
  );
  ref.onDispose(m.dispose);
  // Cached API data belongs to one user: drop it the moment their session ends.
  final cleared = m.clearedUserIds.listen(
    (id) => ref.read(cacheStoreProvider).clearUser(id),
  );
  ref.onDispose(cleared.cancel);
  return m;
});

final Provider<ApiClient> apiClientProvider = Provider<ApiClient>((ref) {
  final baseUrl = ref.watch(serverUrlProvider);
  return ApiClient(
    session: ref.watch(sessionManagerProvider),
    baseUrl: baseUrl,
    allowCleartext: AppConfig.allowCleartext,
    adapter: ref.watch(httpAdapterProvider),
    onNetworkResult: _networkReporter(ref),
  );
});

/// Current [SessionStatus], kept in sync with [SessionManager].
class SessionStatusNotifier extends Notifier<SessionStatus> {
  @override
  SessionStatus build() {
    final m = ref.watch(sessionManagerProvider);
    final sub = m.changes.listen((s) => state = s);
    ref.onDispose(sub.cancel);
    return m.status;
  }
}

/// Whether the signed-in user must first replace a password someone else chose.
class MustChangePasswordNotifier extends Notifier<bool> {
  @override
  bool build() {
    final m = ref.watch(sessionManagerProvider);
    final sub = m.mustChangePasswordChanges.listen((v) => state = v);
    ref.onDispose(sub.cancel);
    return m.mustChangePassword;
  }
}

final mustChangePasswordProvider =
    NotifierProvider<MustChangePasswordNotifier, bool>(
      MustChangePasswordNotifier.new,
    );

final sessionStatusProvider =
    NotifierProvider<SessionStatusNotifier, SessionStatus>(
      SessionStatusNotifier.new,
    );

final catalogRepositoryProvider = Provider<CatalogRepository>(
  (ref) => CatalogRepository(ref.watch(apiClientProvider).dio),
);

/// First page (up to 50) of the catalog for a search query ('' = all).
final miniAppsProvider = FutureProvider.autoDispose.family<CatalogPage, String>(
  (ref, query) => CachedCatalog(
    repo: ref.watch(catalogRepositoryProvider),
    cache: ref.watch(cacheStoreProvider),
    userId: ref.watch(sessionManagerProvider).userId,
  ).load(query),
  // Riverpod 3 retries failed providers by default; the UI has an explicit
  // Retry button instead (and a 401-driven refresh already happens in Dio).
  retry: (_, _) => null,
);

final nativeSdkLauncherProvider = Provider<NativeSdkLauncher>(
  (ref) => NativeSdkLauncher(),
);

final nativeSdkServiceProvider = Provider<NativeSdkService>(
  (ref) => NativeSdkService(
    launcher: ref.watch(nativeSdkLauncherProvider),
    session: ref.watch(sessionManagerProvider),
    tokens: ref.watch(miniAppTokenServiceProvider),
  ),
);
