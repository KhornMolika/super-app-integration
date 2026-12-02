import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/network/api_client.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/account/data/account_repository.dart';
import 'package:mobile_super_app/features/auth/data/auth_repository.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/catalog/data/catalog_repository.dart';

import 'support/fake_adapter.dart';
import 'support/l10n.dart';

const _base = 'https://api.test';

class Harness {
  Harness(FakeAdapter adapter, {DateTime Function()? clock})
      : adapter = adapter,
        store = InMemoryTokenStore() {
    final publicDio =
        createDio(baseUrl: _base, allowCleartext: false, adapter: adapter);
    late final ApiClient client;
    repo = AuthRepository(publicDio: publicDio, authedDio: () => client.dio);
    session = SessionManager(store: store, remote: repo, clock: clock);
    client = ApiClient(session: session, baseUrl: _base, adapter: adapter);
    catalog = CatalogRepository(client.dio);
    account = AccountRepository(client.dio);
  }
  final FakeAdapter adapter;
  final InMemoryTokenStore store;
  late final AuthRepository repo;
  late final SessionManager session;
  late final CatalogRepository catalog;
  late final AccountRepository account;

  Future<void> signInWith(String access, String refresh, {int expiresIn = 900}) =>
      session.signIn(AuthSession.fromJson(
          sessionJson(access: access, refresh: refresh, expiresIn: expiresIn)));
}

const _emptyPage = {'items': [], 'total': 0, 'limit': 20, 'offset': 0};

/// A refresh that fails with something other than an [ApiException] (a bug).
class _ExplodingRemote implements SessionRemote {
  @override
  Future<AuthSession> refresh(String refreshToken) async => throw StateError('unexpected');

  @override
  Future<void> logout(String refreshToken) async {}
}

void main() {
  group('AuthRepository', () {
    test('login parses the session and sends trimmed email', () async {
      final a = FakeAdapter((r) => FakeReply(200, sessionJson()));
      final h = Harness(a);
      final result = await h.repo.login(email: ' a@b.co ', password: 'pw');
      final s = result.session;
      expect(s.accessToken, 'access-1');
      expect(s.user.id, 'user-1');
      expect(s.accessExpiresAt.isAfter(DateTime.now()), isTrue);
      expect((a.requests.single.body as Map)['email'], 'a@b.co');
      expect(a.requests.single.path, '/mobile/auth/login');
      expect(result.accountRestored, isFalse);
    });

    test('login: the restored-account flag is parsed', () async {
      final h = Harness(FakeAdapter((r) => FakeReply(200, {...sessionJson(), 'account_restored': true})));
      final result = await h.repo.login(email: 'a@b.co', password: 'pw');
      expect(result.accountRestored, isTrue);
      expect(result.session.user.id, 'user-1');
    });

    test('login 401 maps to unauthorized (generic)', () async {
      final h = Harness(FakeAdapter((r) =>
          FakeReply(401, {'statusCode': 401, 'message': 'Invalid credentials'})));
      expect(
        h.repo.login(email: 'a@b.co', password: 'x'),
        throwsA(isA<ApiException>()
            .having((e) => e.kind, 'kind', ApiErrorKind.unauthorized)),
      );
    });

    test('429 carries Retry-After', () async {
      final h = Harness(FakeAdapter(
          (r) => FakeReply(429, {'message': 'x'}, {'retry-after': '120'})));
      try {
        await h.repo.login(email: 'a@b.co', password: 'x');
        fail('should throw');
      } on ApiException catch (e) {
        expect(e.kind, ApiErrorKind.rateLimited);
        expect(e.retryAfter, const Duration(seconds: 120));
        expect(e.describe(l10nEn), contains('2 minutes'));
      }
    });

    test('400 exposes a short server message; list messages are joined', () async {
      final h = Harness(FakeAdapter((r) => FakeReply(400, {
            'message': ['password is too short', 'name must not be empty']
          })));
      try {
        await h.repo.register(email: 'a@b.co', password: 'x', name: 'n');
        fail('should throw');
      } on ApiException catch (e) {
        expect(e.kind, ApiErrorKind.badRequest);
        expect(e.describe(l10nEn), contains('password is too short'));
      }
    });

    test('malformed login body is a malformed error, not a crash', () async {
      final h = Harness(FakeAdapter((r) => FakeReply(200, {'foo': 1})));
      expect(
        h.repo.login(email: 'a@b.co', password: 'x'),
        throwsA(isA<ApiException>()
            .having((e) => e.kind, 'kind', ApiErrorKind.malformed)),
      );
    });

    test('unknown fields are ignored and missing optional fields default', () {
      final s = AuthSession.fromJson({
        'access_token': 'a',
        'refresh_token': 'r',
        'user': {'id': 'u', 'extra': true},
        'surprise': [1, 2],
      });
      expect(s.user.email, '');
      expect(s.accessExpiresAt.isAfter(DateTime.now()), isTrue);
    });

    test('verifyEmail posts token and password', () async {
      final a = FakeAdapter((r) => FakeReply(200, {'message': 'Email verified'}));
      final h = Harness(a);
      await h.repo.verifyEmail(token: ' tok ', password: 'pw');
      expect(a.requests.single.body, {'token': 'tok', 'password': 'pw'});
    });

    test('network failure maps to network kind', () async {
      final adapter = FakeAdapter((r) => throw DioException.connectionError(
          requestOptions: r.toOptions(), reason: 'down'));
      final h = Harness(adapter);
      expect(
        h.repo.login(email: 'a@b.co', password: 'x'),
        throwsA(isA<ApiException>()
            .having((e) => e.kind, 'kind', ApiErrorKind.network)),
      );
    });

    test('cleartext is refused when not allowed', () async {
      final a = FakeAdapter((r) => FakeReply(200, sessionJson()));
      final dio = createDio(
          baseUrl: 'http://insecure.test', allowCleartext: false, adapter: a);
      final repo = AuthRepository(publicDio: dio, authedDio: () => dio);
      expect(
        repo.login(email: 'a@b.co', password: 'x'),
        throwsA(isA<ApiException>()
            .having((e) => e.kind, 'kind', ApiErrorKind.insecure)),
      );
      expect(a.requests, isEmpty);
    });
  });

  group('ApiClient refresh', () {
    test('concurrent 401s trigger exactly ONE refresh and all succeed', () async {
      var refreshCalls = 0;
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          refreshCalls++;
          expect((r.body as Map)['refresh_token'], 'refresh-old');
          return FakeReply(
              200,
              sessionJson(access: 'access-new', refresh: 'refresh-new'),
              const {},
              const Duration(milliseconds: 50));
        }
        if (r.authorization == 'Bearer access-new') {
          return FakeReply(200, _emptyPage);
        }
        return FakeReply(401, {'message': 'Unauthorized'});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old');

      final results = await Future.wait([
        h.catalog.list(),
        h.catalog.list(query: 'x'),
        h.catalog.list(offset: 20),
        h.catalog.list(limit: 5),
      ]);
      expect(results, hasLength(4));
      expect(refreshCalls, 1);
      expect(h.store.value!.refreshToken, 'refresh-new');
      expect(h.store.value!.accessToken, 'access-new');
      expect(h.session.status, SessionStatus.signedIn);
    });

    test('a late 401 (after another request already refreshed) reuses the new token',
        () async {
      var refreshCalls = 0;
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          refreshCalls++;
          return FakeReply(
              200, sessionJson(access: 'access-new', refresh: 'refresh-new'));
        }
        // The slow request carries the old token but is rejected late.
        if (r.authorization == 'Bearer access-old') {
          if (r.query['limit'] == 7) {
            await Future<void>.delayed(const Duration(milliseconds: 80));
          }
          return FakeReply(401, {});
        }
        return FakeReply(200, _emptyPage);
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old');
      await Future.wait([h.catalog.list(limit: 7), h.catalog.list()]);
      expect(refreshCalls, 1);
    });

    test('refresh rejected: session cleared, signed-out emitted, request fails',
        () async {
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          return FakeReply(401, {'message': 'Invalid refresh token'});
        }
        return FakeReply(401, {});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old');
      final events = <SessionStatus>[];
      h.session.changes.listen(events.add);

      await expectLater(
        h.catalog.list(),
        throwsA(isA<ApiException>()
            .having((e) => e.kind, 'kind', ApiErrorKind.unauthorized)),
      );
      await Future<void>.delayed(Duration.zero);
      expect(h.session.status, SessionStatus.signedOut);
      expect(events, [SessionStatus.signedOut]);
      expect(h.store.value, isNull);
      expect(a.count('/mobile/auth/refresh'), 1);
    });

    test('a multipart upload that gets a 401 is retried with a fresh FormData after the refresh',
        () async {
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          return FakeReply(
              200, sessionJson(access: 'access-new', refresh: 'refresh-new'));
        }
        if (r.authorization == 'Bearer access-new') {
          return FakeReply(200, {
            'id': 'user-1',
            'email': 'a@b.co',
            'name': 'Ann',
            'avatarVersion': 'v1',
          });
        }
        return FakeReply(401, {});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old');

      // A FormData can only be sent once: the retry must not reuse the
      // already-finalized instance.
      final updated = await h.account
          .uploadAvatar(Uint8List.fromList([1, 2, 3]), filename: 'me.png');

      expect(updated.avatarVersion, 'v1');
      final uploads =
          a.requests.where((r) => r.path == '/mobile/me/avatar').toList();
      expect(uploads, hasLength(2)); // original + exactly one retry
      expect(uploads.last.authorization, 'Bearer access-new');
      final first = uploads.first.body as FormData;
      final retry = uploads.last.body as FormData;
      expect(retry, isNot(same(first)));
      expect(retry.files.single.value.filename, 'me.png');
      expect(retry.files.single.value.length, 3);
      expect(a.count('/mobile/auth/refresh'), 1);
    });

    test('no loop: still 401 after a successful refresh -> one retry only',
        () async {
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          return FakeReply(
              200, sessionJson(access: 'access-new', refresh: 'refresh-new'));
        }
        return FakeReply(401, {});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old');
      await expectLater(h.catalog.list(), throwsA(isA<ApiException>()));
      expect(a.count('/mobile/auth/refresh'), 1);
      expect(a.count('/mobile/mini-apps'), 2); // original + exactly one retry
    });

    test('transient refresh failure keeps the session', () async {
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') return FakeReply(503, {});
        return FakeReply(401, {});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old');
      await expectLater(
        h.catalog.list(),
        throwsA(isA<ApiException>()
            .having((e) => e.kind, 'kind', ApiErrorKind.server)),
      );
      expect(h.session.status, SessionStatus.signedIn);
      expect(h.store.value, isNotNull);
    });

    test('no session: 401 is returned without any refresh call', () async {
      final a = FakeAdapter((r) => FakeReply(401, {}));
      final h = Harness(a);
      await expectLater(h.catalog.list(), throwsA(isA<ApiException>()));
      expect(a.count('/mobile/auth/refresh'), 0);
      expect(a.requests.single.authorization, isNull);
    });

    test('bearer header is sent', () async {
      final a = FakeAdapter((r) => FakeReply(200, _emptyPage));
      final h = Harness(a);
      await h.signInWith('tok', 'r');
      await h.catalog.list();
      expect(a.requests.single.authorization, 'Bearer tok');
    });

    test('freshAccessToken refreshes when expiring within 60 s', () async {
      final a = FakeAdapter((r) async => FakeReply(
          200, sessionJson(access: 'access-new', refresh: 'refresh-new')));
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old', expiresIn: 30);
      expect(await h.session.freshAccessToken(), 'access-new');
      expect(await h.session.freshAccessToken(), 'access-new');
      expect(a.count('/mobile/auth/refresh'), 1); // second call: still fresh
    });

    test('an expiring token is refreshed BEFORE the request (no 401 round-trip)', () async {
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          return FakeReply(200, sessionJson(access: 'access-new', refresh: 'refresh-new'));
        }
        return r.authorization == 'Bearer access-new' ? FakeReply(200, _emptyPage) : FakeReply(401, {});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old', expiresIn: 30);
      await h.catalog.list();
      expect(a.requests.map((r) => r.path).toList(), ['/mobile/auth/refresh', '/mobile/mini-apps']);
    });

    test('refresh fails offline: the request still goes out with the current token', () async {
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          throw DioException.connectionError(requestOptions: RequestOptions(path: r.path), reason: 'down');
        }
        return FakeReply(200, _emptyPage);
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old', expiresIn: 30);
      await h.catalog.list();
      expect(a.requests.last.authorization, 'Bearer access-old');
      expect(h.session.status, SessionStatus.signedIn);
    });

    test('a refresh discarded by replaceTokens still sends the NEW bearer, not none', () async {
      final releaseRefresh = Completer<void>();
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          await releaseRefresh.future;
          return FakeReply(200, sessionJson(access: 'access-stale', refresh: 'refresh-stale'));
        }
        return r.authorization == 'Bearer access-new' ? FakeReply(200, _emptyPage) : FakeReply(401, {});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old', expiresIn: 30);

      final listing = h.catalog.list(); // blocks in the interceptor, mid-refresh
      while (a.count('/mobile/auth/refresh') == 0) {
        await Future<void>.delayed(Duration.zero);
      }
      await h.session.replaceTokens(
          AuthSession.fromJson(sessionJson(access: 'access-new', refresh: 'refresh-new')));
      releaseRefresh.complete();

      await listing; // must not fail with a spurious "unauthorized"
      expect(a.requests.last.path, '/mobile/mini-apps');
      expect(a.requests.last.authorization, 'Bearer access-new');
      expect(h.session.status, SessionStatus.signedIn);
      expect(h.store.value!.refreshToken, 'refresh-new');
    });

    test('a 401 whose refresh is discarded by replaceTokens is retried with the NEW bearer', () async {
      final releaseRefresh = Completer<void>();
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          await releaseRefresh.future;
          return FakeReply(200, sessionJson(access: 'access-stale', refresh: 'refresh-stale'));
        }
        return r.authorization == 'Bearer access-new' ? FakeReply(200, _emptyPage) : FakeReply(401, {});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old'); // comfortably valid: no proactive refresh

      final listing = h.catalog.list(); // 401 -> reactive refresh, held mid-flight
      while (a.count('/mobile/auth/refresh') == 0) {
        await Future<void>.delayed(Duration.zero);
      }
      await h.session.replaceTokens(
          AuthSession.fromJson(sessionJson(access: 'access-new', refresh: 'refresh-new')));
      releaseRefresh.complete();

      await listing; // must not fail with a spurious "unauthorized"
      expect(
        a.requests.where((r) => r.path == '/mobile/mini-apps').map((r) => r.authorization),
        ['Bearer access-old', 'Bearer access-new'],
      );
      expect(h.session.status, SessionStatus.signedIn);
      expect(h.store.value!.refreshToken, 'refresh-new');
    });

    test("a 401 whose refresh is discarded because another user signed in is not retried with their token",
        () async {
      final releaseRefresh = Completer<void>();
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/auth/refresh') {
          await releaseRefresh.future;
          return FakeReply(200, sessionJson(access: 'access-stale', refresh: 'refresh-stale'));
        }
        return r.authorization == 'Bearer access-b' ? FakeReply(200, _emptyPage) : FakeReply(401, {});
      });
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old');

      final listing = h.catalog.list();
      while (a.count('/mobile/auth/refresh') == 0) {
        await Future<void>.delayed(Duration.zero);
      }
      await h.session.signOut();
      await h.session.signIn(AuthSession.fromJson(sessionJson(access: 'access-b', refresh: 'refresh-b', id: 'user-2')));
      releaseRefresh.complete();

      await expectLater(
        listing,
        throwsA(isA<ApiException>().having((e) => e.kind, 'kind', ApiErrorKind.unauthorized)),
      );
      expect(a.requests.where((r) => r.path == '/mobile/mini-apps'), hasLength(1));
      expect(h.session.userId, 'user-2');
    });

    group('an unexpected (non-API) error while refreshing', () {
      Future<Dio> dioFor(FakeAdapter a, {required int expiresIn}) async {
        final session = SessionManager(store: InMemoryTokenStore(), remote: _ExplodingRemote());
        await session.signIn(AuthSession.fromJson(sessionJson(expiresIn: expiresIn)));
        return ApiClient(session: session, baseUrl: _base, adapter: a).dio;
      }

      // The request completes (no hang), with the error mapped to an ApiException.
      final failsAsUnknown = throwsA(isA<DioException>().having(
        (e) => e.error,
        'error',
        isA<ApiException>().having((e) => e.kind, 'kind', ApiErrorKind.unknown),
      ));

      test('before the request: it fails as unknown instead of hanging', () async {
        final a = FakeAdapter((r) => FakeReply(200, _emptyPage));
        final dio = await dioFor(a, expiresIn: 30); // expiring: refreshed first
        await expectLater(dio.get<dynamic>('/mobile/mini-apps').timeout(const Duration(seconds: 5)), failsAsUnknown);
        expect(a.requests, isEmpty);
      });

      test('after a 401: it fails as unknown instead of hanging', () async {
        final a = FakeAdapter((r) => FakeReply(401, {}));
        final dio = await dioFor(a, expiresIn: 900);
        await expectLater(dio.get<dynamic>('/mobile/mini-apps').timeout(const Duration(seconds: 5)), failsAsUnknown);
        expect(a.requests, hasLength(1));
      });
    });

    test('freshAccessToken does not refresh a comfortably valid token', () async {
      final a = FakeAdapter((r) => FakeReply(500, {}));
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old', expiresIn: 600);
      expect(await h.session.freshAccessToken(), 'access-old');
      expect(a.requests, isEmpty);
    });

    test('signOut clears local state and revokes the refresh token', () async {
      final a = FakeAdapter((r) => FakeReply(204));
      final h = Harness(a);
      await h.signInWith('access-old', 'refresh-old');
      await h.session.signOut();
      expect(h.session.status, SessionStatus.signedOut);
      expect(h.store.value, isNull);
      expect(a.requests.single.path, '/mobile/auth/logout');
      expect((a.requests.single.body as Map)['refresh_token'], 'refresh-old');
    });

    test('restore loads a persisted session', () async {
      final h = Harness(FakeAdapter((r) => FakeReply(200, {})));
      await h.signInWith('a', 'r');
      final h2 = Harness(FakeAdapter((r) => FakeReply(200, {})));
      h2.store.value = h.store.value;
      await h2.session.restore();
      expect(h2.session.status, SessionStatus.signedIn);
      expect(h2.session.userId, 'user-1');
    });

    test("a 401 for user A's request is never refreshed or retried as user B", () async {
      final releaseA = Completer<void>();
      final a = FakeAdapter((r) async {
        if (r.path == '/mobile/mini-apps' && r.authorization == 'Bearer access-a') {
          await releaseA.future; // A's request is still in flight across the user switch
          return FakeReply(401, {});
        }
        if (r.path == '/mobile/auth/refresh') {
          return FakeReply(200, sessionJson(access: 'access-b2', refresh: 'refresh-b2', id: 'user-b'));
        }
        return FakeReply(200, _emptyPage);
      });
      final h = Harness(a);
      await h.session.signIn(AuthSession.fromJson(sessionJson(access: 'access-a', refresh: 'refresh-a', id: 'user-a')));
      final pending = h.catalog.list();
      await pumpEventQueue();

      await h.session.signOut();
      await h.session.signIn(AuthSession.fromJson(sessionJson(access: 'access-b', refresh: 'refresh-b', id: 'user-b')));
      releaseA.complete();

      await expectLater(pending, throwsA(isA<ApiException>()));
      final miniApps = a.requests.where((r) => r.path == '/mobile/mini-apps').toList();
      expect(miniApps.map((r) => r.authorization), ['Bearer access-a']); // no retry as B
      expect(a.count('/mobile/auth/refresh'), 0); // B's refresh token untouched
      expect(h.session.userId, 'user-b');
      expect(h.session.accessToken, 'access-b');
    });
  });

  group('CatalogRepository', () {
    test('parses items defensively and sends paging/search params', () async {
      final a = FakeAdapter((r) => FakeReply(200, {
            'items': [
              {
                'id': '1',
                'appId': 'spa.booking',
                'name': 'Spa',
                'description': null,
                'logo': null,
                'category': 'Wellness',
                'integrationMethod': 'NATIVE_SDK',
                'nativeSdk': {'available': true},
                'unknownField': 1,
              },
              {'appId': 'web-app', 'integrationMethod': 'WEBVIEW'}, // no name/id
              {'name': 'no id at all'}, // skipped
              'garbage', // skipped
            ],
            'total': 3,
            'limit': 20,
            'offset': 0,
          }));
      final h = Harness(a);
      await h.signInWith('t', 'r');
      final page = await h.catalog.list(query: ' spa ', limit: 20, offset: 0);
      expect(page.items, hasLength(2));
      expect(page.items.first.isNativeSdk, isTrue);
      expect(page.items.first.nativeSdkAvailable, isTrue);
      expect(page.items.first.description, isNull);
      expect(page.items.last.name, 'web-app');
      expect(page.items.last.isNativeSdk, isFalse);
      expect(page.total, 3);
      expect(page.hasMore, isTrue);
      expect(a.requests.single.query, {'q': 'spa', 'limit': 20, 'offset': 0});
    });

    test('non-object body yields an empty page instead of crashing', () async {
      final h = Harness(FakeAdapter((r) => FakeReply(200, [1, 2])));
      await h.signInWith('t', 'r');
      final page = await h.catalog.list();
      expect(page.items, isEmpty);
    });
  });
}

extension on RecordedRequest {
  RequestOptions toOptions() => RequestOptions(path: path);
}
