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

Map<String, Object?> _flagged(bool flag, {String access = 'a1', String refresh = 'r1'}) =>
    {...sessionJson(access: access, refresh: refresh), 'must_change_password': flag};

void main() {
  test('the login response flag is read; absent means false', () {
    expect(AuthSession.fromJson(_flagged(true)).mustChangePassword, isTrue);
    expect(AuthSession.fromJson(sessionJson()).mustChangePassword, isFalse);
  });

  test('the flag survives an app restart (stored with the session)', () {
    final stored = StoredSession(
      accessToken: 'a',
      refreshToken: 'r',
      accessExpiresAt: DateTime(2026, 11, 15),
      userId: 'u1',
      email: 'x@e2e.local',
      name: 'X',
      mustChangePassword: true,
    );
    expect(StoredSession.tryParse(stored.toJson())!.mustChangePassword, isTrue);
    // Sessions saved by an older app version have no flag
    final old = Map<String, Object?>.of(stored.toJson())..remove('mustChangePassword');
    expect(StoredSession.tryParse(old)!.mustChangePassword, isFalse);
  });

  test('the session manager announces the flag, and the new session after the change clears it', () async {
    final s = _session(FakeAdapter((r) => FakeReply(204)), InMemoryTokenStore());
    final seen = <bool>[];
    final sub = s.mustChangePasswordChanges.listen(seen.add);
    await s.signIn(AuthSession.fromJson(_flagged(true)));
    expect(s.mustChangePassword, isTrue);
    await s.replaceTokens(AuthSession.fromJson(_flagged(false, access: 'a2', refresh: 'r2')));
    expect(s.mustChangePassword, isFalse);
    await s.signOut();
    await Future<void>.delayed(Duration.zero);
    expect(seen, [true, false, false]);
    await sub.cancel();
  });
}

