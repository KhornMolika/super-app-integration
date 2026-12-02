import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_launcher.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_service.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';

import 'support/l10n.dart';

class _FakeSession implements SessionProvider {
  _FakeSession({this.userId, this.token, this.throws = false});
  @override
  final String? userId;
  final String? token;
  final bool throws;
  int calls = 0;

  @override
  Future<String?> freshAccessToken() async {
    calls++;
    if (throws) throw StateError('boom');
    return token;
  }
}

class _FakeLauncher extends NativeSdkLauncher {
  _FakeLauncher(this.result);
  final NativeSdkResult result;
  Map<String, String>? seen;

  @override
  Future<NativeSdkResult> present({
    required String appId,
    required String userId,
    required String jwtToken,
    String? className,
  }) async {
    seen = {'appId': appId, 'userId': userId, 'jwt': jwtToken};
    return result;
  }
}

void main() {
  NativeSdkService svc(NativeSdkResult r, _FakeSession s, [_FakeLauncher? l]) =>
      NativeSdkService(launcher: l ?? _FakeLauncher(r), session: s);

  test('passes userId and a fresh token to the launcher; completed -> ok', () async {
    final l = _FakeLauncher(const NativeSdkResult(NativeSdkStatus.completed));
    final s = _FakeSession(userId: 'u1', token: 'fresh');
    final out = await svc(l.result, s, l).launch('spa.booking');
    expect(out.ok, isTrue);
    expect(l.seen, {'appId': 'spa.booking', 'userId': 'u1', 'jwt': 'fresh'});
    expect(s.calls, 1);
  });

  test('unavailable maps to the "not available in this version" message', () async {
    final out = await svc(const NativeSdkResult(NativeSdkStatus.unavailable),
            _FakeSession(userId: 'u', token: 't'))
        .launch('x');
    expect(out.ok, isFalse);
    expect(out.failure, NativeSdkFailure.unavailable);
    expect(out.message(l10nEn), "This service isn't available in this app version yet");
  });

  test('error maps to its message', () async {
    final out = await svc(const NativeSdkResult(NativeSdkStatus.error, 'bad init'),
            _FakeSession(userId: 'u', token: 't'))
        .launch('x');
    expect(out.ok, isFalse);
    expect(out.message(l10nEn), contains('bad init'));
  });

  test('no token (signed out / refresh rejected) never reaches the launcher', () async {
    final l = _FakeLauncher(const NativeSdkResult(NativeSdkStatus.completed));
    final out = await svc(l.result, _FakeSession(userId: null, token: null), l)
        .launch('x');
    expect(out.ok, isFalse);
    expect(out.message(l10nEn), l10nEn.nativeSdkSignedOut);
    expect(l.seen, isNull);
  });

  test('refresh throwing (transient) yields a retry message', () async {
    final l = _FakeLauncher(const NativeSdkResult(NativeSdkStatus.completed));
    final out = await svc(l.result, _FakeSession(userId: 'u', throws: true), l)
        .launch('x');
    expect(out.ok, isFalse);
    expect(out.message(l10nEn), contains('refresh'));
    expect(l.seen, isNull);
  });

  test('works end-to-end with a real launcher and a missing channel', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    final launcher = NativeSdkLauncher(
        channelFactory: (n) => MethodChannel(n)); // no handler registered
    final out = await NativeSdkService(
      launcher: launcher,
      session: _FakeSession(userId: 'u', token: 't'),
    ).launch('nothing.here');
    expect(out.message(l10nEn), l10nEn.nativeSdkUnavailable);
  });
}
