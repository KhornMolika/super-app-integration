import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/network/api_client.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/auth_repository.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'support/fake_adapter.dart';

/// Store whose write/clear can be held open and that logs the order in which
/// operations START and FINISH.
class ControlledStore implements TokenStore {
  StoredSession? value;
  final log = <String>[];
  final writeGates = <Completer<void>>[];
  bool failWrites = false;

  @override
  Future<StoredSession?> read() async => value;

  @override
  Future<void> write(StoredSession s) async {
    log.add('write:${s.accessToken}:start');
    if (failWrites) {
      log.add('write:${s.accessToken}:fail');
      throw StateError('disk full');
    }
    if (writeGates.isNotEmpty) await writeGates.removeAt(0).future;
    value = s;
    log.add('write:${s.accessToken}:done');
  }

  @override
  Future<void> clear() async {
    log.add('clear:start');
    await Future<void>.delayed(const Duration(milliseconds: 5));
    value = null;
    log.add('clear:done');
  }
}

class _Remote implements SessionRemote {
  _Remote(this.onRefresh);
  Future<AuthSession> Function(String) onRefresh;
  @override
  Future<AuthSession> refresh(String t) => onRefresh(t);
  @override
  Future<void> logout(String t) async {}
}

AuthSession _s(String access, [String refresh = 'r']) =>
    AuthSession.fromJson(sessionJson(access: access, refresh: refresh));

Future<void> _pumpMicro() => Future<void>.delayed(const Duration(milliseconds: 20));

void main() {
  test('sign-out during in-flight write sequences clear after the write; no resurrection',
      () async {
    final gate = Completer<void>();
    final store = _GatedStore(gate);
    final m = SessionManager(store: store, remote: _Remote((_) async => _s('x')));
    final signIn = m.signIn(_s('A'));
    await _pumpMicro();
    final signOut = m.signOut();
    await _pumpMicro();
    expect(store.log, ['write:A:start']);
    expect(m.status, SessionStatus.signedOut); // UI already reacted
    gate.complete();
    await signIn;
    await signOut;
    expect(store.log, ['write:A:start', 'write:A:done', 'clear:start', 'clear:done']);
    expect(store.value, isNull);
  });

  test('a write queued behind another op is dropped once a clear supersedes it',
      () async {
    final gate = Completer<void>();
    final store = _GatedStore(gate);
    final m = SessionManager(store: store, remote: _Remote((_) async => _s('x')));
    final first = m.signIn(_s('A')); // in flight, gated
    await _pumpMicro();
    final second = m.signIn(_s('B')); // queued behind A
    final out = m.signOut(); // supersedes B
    await _pumpMicro();
    gate.complete();
    await Future.wait([first, second, out]);
    expect(store.log.where((l) => l.startsWith('write:B')), isEmpty);
    expect(store.value, isNull);
    expect(m.status, SessionStatus.signedOut);
  });

  test('refresh completing after sign-out neither persists nor resurrects', () async {
    final store = ControlledStore();
    final release = Completer<AuthSession>();
    final m = SessionManager(store: store, remote: _Remote((_) => release.future));
    await m.signIn(_s('old', 'r-old'));
    final refresh = m.refresh();
    await _pumpMicro();
    await m.signOut();
    release.complete(_s('new', 'r-new'));
    expect(await refresh, isFalse);
    await _pumpMicro();
    expect(store.value, isNull);
    expect(m.status, SessionStatus.signedOut);
    expect(m.accessToken, isNull);
    expect(store.log.any((l) => l.startsWith('write:new')), isFalse);
  });

  test('persist failure keeps the session in memory and clears the store entry',
      () async {
    final store = ControlledStore();
    final m = SessionManager(store: store, remote: _Remote((_) async => _s('x')));
    await m.signIn(_s('A', 'r1'));
    expect(store.value, isNotNull);
    store.failWrites = true;
    final refreshRemote = _Remote((_) async => _s('B', 'r2'));
    final m2 = SessionManager(store: store, remote: refreshRemote);
    await m2.restore();
    expect(await m2.refresh(), isTrue); // rotation succeeded, persist failed
    expect(m2.persistFailed, isTrue);
    expect(m2.accessToken, 'B'); // still usable in memory
    expect(store.value, isNull); // stale (rotated) r1 must not survive a restart
    final m3 = SessionManager(store: store, remote: refreshRemote);
    await m3.restore();
    expect(m3.status, SessionStatus.signedOut);
  });

  group('ApiClient', () {
    test('a 302 is not followed and never forwarded with Authorization', () async {
      final requests = <RequestOptions>[];
      final a = _OptionsAdapter(requests, (o) => FakeReply(302, null, {'location': 'https://evil.test/x'}));
      final store = InMemoryTokenStore();
      late final ApiClient client;
      final repo = AuthRepository(
          publicDio: createDio(baseUrl: 'https://api.test', allowCleartext: false, adapter: a),
          authedDio: () => client.dio);
      final m = SessionManager(store: store, remote: repo);
      client = ApiClient(session: m, baseUrl: 'https://api.test', adapter: a);
      await m.signIn(_s('tok'));
      await expectLater(client.dio.get<dynamic>('/mobile/me'), throwsA(isA<DioException>()));
      await expectLater(
          repo.login(email: 'a@b.co', password: 'p'), throwsA(isA<ApiException>()));
      expect(requests.every((o) => o.followRedirects == false), isTrue);
      expect(requests.map((o) => o.uri.host).toSet(), {'api.test'});
      expect(client.dio.options.followRedirects, isFalse);
    });

    test('signed out between recovery and retry: retry aborted, no stale header sent',
        () async {
      final a = FakeAdapter((r) => FakeReply(401, {}));
      final store = InMemoryTokenStore();
      late final _SignOutOnRecover m;
      final repo = AuthRepository(
          publicDio: createDio(baseUrl: 'https://api.test', allowCleartext: false, adapter: a),
          authedDio: () => throw UnimplementedError());
      m = _SignOutOnRecover(store, repo);
      final client = ApiClient(session: m, baseUrl: 'https://api.test', adapter: a);
      await m.signIn(_s('tok'));
      await expectLater(
        client.dio.get<dynamic>('/mobile/me').catchError((Object e) =>
            throw ApiException.fromDio(e as DioException)),
        throwsA(isA<ApiException>()
            .having((e) => e.kind, 'kind', ApiErrorKind.unauthorized)),
      );
      expect(a.count('/mobile/me'), 1); // only the original; no retry
    });
  });
}

class _GatedStore extends ControlledStore {
  _GatedStore(this.gate);
  final Completer<void> gate;
  bool first = true;

  @override
  Future<void> write(StoredSession s) async {
    log.add('write:${s.accessToken}:start');
    if (first) {
      first = false;
      await gate.future;
    }
    value = s;
    log.add('write:${s.accessToken}:done');
  }
}

class _SignOutOnRecover extends SessionManager {
  _SignOutOnRecover(TokenStore store, AuthRepository repo)
      : super(store: store, remote: repo);

  @override
  Future<bool> recoverFromUnauthorized(String? stale) async {
    await signOut();
    return true; // pretend a newer token existed at decision time
  }
}

class _OptionsAdapter implements HttpClientAdapter {
  _OptionsAdapter(this.seen, this.reply);
  final List<RequestOptions> seen;
  final FakeReply Function(RequestOptions) reply;

  @override
  Future<ResponseBody> fetch(RequestOptions o, Stream<List<int>>? s, Future<void>? c) async {
    seen.add(o);
    final r = reply(o);
    return ResponseBody.fromString('', r.status, headers: {
      for (final e in r.headers.entries) e.key: [e.value],
    });
  }

  @override
  void close({bool force = false}) {}
}
