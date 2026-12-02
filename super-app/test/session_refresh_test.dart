import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/network/api_client.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/auth_repository.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'support/fake_adapter.dart';

SessionManager _session(FakeAdapter a, InMemoryTokenStore store) {
  final dio = createDio(baseUrl: 'https://api.test', allowCleartext: false, adapter: a);
  return SessionManager(store: store, remote: AuthRepository(publicDio: dio, authedDio: () => dio));
}

void main() {
  group('refreshIfNeeded', () {
    test('no-op for a comfortably valid token', () async {
      final a = FakeAdapter((r) => FakeReply(500));
      final s = _session(a, InMemoryTokenStore());
      await s.signIn(AuthSession.fromJson(sessionJson(expiresIn: 600)));
      await s.refreshIfNeeded();
      expect(a.requests, isEmpty);
    });

    test('refreshes an expiring token', () async {
      final a = FakeAdapter((r) => FakeReply(200, sessionJson(access: 'new', refresh: 'r2')));
      final s = _session(a, InMemoryTokenStore());
      await s.signIn(AuthSession.fromJson(sessionJson(expiresIn: 30)));
      await s.refreshIfNeeded();
      expect(s.accessToken, 'new');
    });

    test('offline: stays signed in and does not throw', () async {
      final a = FakeAdapter((r) => throw DioException.connectionError(
          requestOptions: RequestOptions(path: r.path), reason: 'down'));
      final s = _session(a, InMemoryTokenStore());
      await s.signIn(AuthSession.fromJson(sessionJson(expiresIn: 30)));
      await s.refreshIfNeeded();
      expect(s.status, SessionStatus.signedIn);
      expect(s.lastSignOutReason, isNull);
    });

    test('server rejection: signed out with reason expired', () async {
      final a = FakeAdapter((r) => FakeReply(401, {'message': 'Invalid refresh token'}));
      final s = _session(a, InMemoryTokenStore());
      await s.signIn(AuthSession.fromJson(sessionJson(expiresIn: 30)));
      await s.refreshIfNeeded();
      expect(s.status, SessionStatus.signedOut);
      expect(s.lastSignOutReason, SignOutReason.expired);
    });
  });

  test('signOut records the reason and purge date; clearSignOutNotice resets', () async {
    final s = _session(FakeAdapter((r) => FakeReply(204)), InMemoryTokenStore());
    await s.signIn(AuthSession.fromJson(sessionJson()));
    final when = DateTime(2026, 11, 1);
    await s.signOut(reason: SignOutReason.accountDeleted, purgeAfter: when);
    expect(s.lastSignOutReason, SignOutReason.accountDeleted);
    expect(s.deletionPurgeAfter, when);
    s.clearSignOutNotice();
    expect(s.lastSignOutReason, isNull);
    await s.signIn(AuthSession.fromJson(sessionJson()));
    await s.signOut();
    expect(s.lastSignOutReason, SignOutReason.user);
  });

  test('a pending "account restored" flag does not outlive the session it was set for', () async {
    final s = _session(FakeAdapter((r) => FakeReply(204)), InMemoryTokenStore());
    await s.signIn(AuthSession.fromJson(sessionJson()));
    s.markAccountRestored(); // set, but Home never consumed it
    await s.signOut();
    await s.signIn(AuthSession.fromJson(sessionJson(id: 'user-2')));
    expect(s.consumeAccountRestored(), isFalse);
  });

  test('the "account restored" flag is consumed exactly once, and survives the signIn it precedes', () async {
    final s = _session(FakeAdapter((r) => FakeReply(204)), InMemoryTokenStore());
    s.markAccountRestored();
    await s.signIn(AuthSession.fromJson(sessionJson()));
    expect(s.consumeAccountRestored(), isTrue);
    expect(s.consumeAccountRestored(), isFalse);
  });

  test('replaceTokens keeps the user signed in and persists the new pair', () async {
    final store = InMemoryTokenStore();
    final s = _session(FakeAdapter((r) => FakeReply(204)), store);
    await s.signIn(AuthSession.fromJson(sessionJson()));
    final events = <SessionStatus>[];
    s.changes.listen(events.add);
    await s.replaceTokens(AuthSession.fromJson(sessionJson(access: 'a2', refresh: 'r2')));
    await Future<void>.delayed(Duration.zero);
    expect(s.status, SessionStatus.signedIn);
    expect(store.value!.refreshToken, 'r2');
    expect(events, isEmpty); // no signed-out blip
  });

  group('replaceTokens only applies to the signed-in user', () {
    test('after a sign-out it does not sign the user back in, persist or restore anything', () async {
      final store = InMemoryTokenStore();
      final s = _session(FakeAdapter((r) => FakeReply(204)), store);
      await s.signIn(AuthSession.fromJson(sessionJson()));
      await s.signOut();
      final events = <SessionStatus>[];
      s.changes.listen(events.add);

      await s.replaceTokens(AuthSession.fromJson(sessionJson(access: 'a2', refresh: 'r2')));
      await Future<void>.delayed(Duration.zero);

      expect(s.status, SessionStatus.signedOut);
      expect(s.isSignedIn, isFalse);
      expect(s.accessToken, isNull);
      expect(s.lastSignOutReason, SignOutReason.user); // the notice is not cleared either
      expect(events, isEmpty);
      expect(store.value, isNull);
      final restored = _session(FakeAdapter((r) => FakeReply(204)), store);
      await restored.restore();
      expect(restored.status, SessionStatus.signedOut);
    });

    test('for a different user id it is a no-op: the current session is unchanged', () async {
      final store = InMemoryTokenStore();
      final s = _session(FakeAdapter((r) => FakeReply(204)), store);
      await s.signIn(AuthSession.fromJson(sessionJson()));
      final events = <SessionStatus>[];
      s.changes.listen(events.add);

      await s.replaceTokens(AuthSession.fromJson(sessionJson(id: 'user-2', access: 'a2', refresh: 'r2')));
      await Future<void>.delayed(Duration.zero);

      expect(s.status, SessionStatus.signedIn);
      expect(s.userId, 'user-1');
      expect(s.accessToken, 'access-1');
      expect(store.value!.refreshToken, 'refresh-1');
      expect(store.value!.userId, 'user-1');
      expect(events, isEmpty);
    });
  });
}
