import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_launcher.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_service.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';

/// A JWT-shaped string with readable claims (the signature is not checked here).
String fakeToken(Map<String, Object?> claims) {
  String part(Object o) => base64Url.encode(utf8.encode(jsonEncode(o))).replaceAll('=', '');
  return '${part({'alg': 'RS256'})}.${part(claims)}.sig';
}

/// Dio that answers the token exchange from [handler] and records requests.
Dio fakeDio(List<RequestOptions> seen, Response<dynamic> Function(RequestOptions o) handler) {
  final dio = Dio(BaseOptions(baseUrl: 'https://test'));
  dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
    seen.add(o);
    try {
      h.resolve(handler(o));
    } on DioException catch (e) {
      h.reject(e);
    }
  }));
  return dio;
}

void main() {
  late List<RequestOptions> seen;
  late DateTime now;
  String user = 'u1';

  SuperAppMiniAppTokenService service(ProviderContainer c, Dio dio) => SuperAppMiniAppTokenService(
        c.read(_refHolder),
        dio: () => dio,
        currentUserId: () => user,
        clock: () => now,
      );

  setUp(() {
    seen = [];
    now = DateTime(2026, 11, 10, 12);
    user = 'u1';
  });

  Response<dynamic> ok(RequestOptions o, String token, {int expiresIn = 600, bool wrapped = false}) {
    final body = {'access_token': token, 'expires_in': expiresIn, 'token_type': 'Bearer'};
    return Response(requestOptions: o, statusCode: 200, data: wrapped ? {'success': true, 'data': body} : body);
  }

  test('exchanges the session for a token of that mini app, and reuses it until a minute before expiry', () async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    var n = 0;
    final s = service(c, fakeDio(seen, (o) => ok(o, 'tok-${++n}')));

    expect(await s.exchange('kh.bank'), 'tok-1');
    expect(seen.single.path, '/mobile/auth/token-exchange');
    expect(seen.single.data, {'miniAppId': 'kh.bank'});

    now = now.add(const Duration(minutes: 8)); // 2 minutes left: still reused
    expect(await s.exchange('kh.bank'), 'tok-1');
    expect(seen, hasLength(1));

    now = now.add(const Duration(seconds: 61)); // under a minute left: renewed
    expect(await s.exchange('kh.bank'), 'tok-2');
    expect(seen, hasLength(2));
  });

  test('keeps tokens apart per mini app and per signed-in user; reads wrapped responses', () async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    final s = service(
      c,
      fakeDio(seen, (o) => ok(o, '$user-${(o.data as Map)['miniAppId']}', wrapped: true)),
    );
    expect(await s.exchange('a'), 'u1-a');
    expect(await s.exchange('b'), 'u1-b');
    user = 'u2';
    expect(await s.exchange('a'), 'u2-a');
    expect(seen, hasLength(3));
  });

  test('a refusal becomes MiniAppTokenException; 403 means not allowed; the failure is not cached', () async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    var refuse = true;
    final s = service(
      c,
      fakeDio(seen, (o) {
        if (refuse) {
          throw DioException(
            requestOptions: o,
            response: Response(requestOptions: o, statusCode: 403, data: {'message': 'Access restricted'}),
            type: DioExceptionType.badResponse,
          );
        }
        return ok(o, 'tok');
      }),
    );
    final err = await s.exchange('staff.only').then<Object?>((_) => null, onError: (Object e) => e);
    expect(err, isA<MiniAppTokenException>());
    expect((err as MiniAppTokenException).isForbidden, isTrue);

    refuse = false;
    expect(await s.exchange('staff.only'), 'tok');
  });

  test('mock modes answer without calling the server', () async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    final s = service(c, fakeDio(seen, (o) => ok(o, 'never')));
    c.read(mockTokenModeProvider.notifier).set(MockTokenMode.invalid);
    expect(await s.exchange('a'), kMockInvalidMiniAppToken);
    c.read(mockTokenModeProvider.notifier).set(MockTokenMode.valid);
    expect(await s.exchange('a'), kMockValidMiniAppToken);
    expect(seen, isEmpty);
  });

  test('uses dynamic preview token provided via setPreviewToken immediately', () async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    final s = SuperAppMiniAppTokenService(
      c.read(_refHolder),
      dio: () => fakeDio(seen, (o) => throw Exception('should not be called')),
      isSignedIn: () => false,
      isWeb: true,
      clock: () => now,
    );

    s.setPreviewToken('fsa_hr_miniapp', 'preview-jwt-abc-123');
    final token = await s.exchange('fsa_hr_miniapp');
    expect(token, 'preview-jwt-abc-123');
    expect(seen, isEmpty);
  });

  test('on web sandbox when signed out, fetches preview token dynamically from backend', () async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    final s = SuperAppMiniAppTokenService(
      c.read(_refHolder),
      dio: () => fakeDio(seen, (o) {
        if (o.path == '/api/mini-apps/fsa_hr_miniapp/preview-token') {
          return Response(
            requestOptions: o,
            statusCode: 200,
            data: {'token': 'dynamic-backend-preview-jwt', 'expires_in': 3600},
          );
        }
        throw DioException(requestOptions: o, response: Response(requestOptions: o, statusCode: 404));
      }),
      isSignedIn: () => false,
      isWeb: true,
      clock: () => now,
    );

    final token = await s.exchange('fsa_hr_miniapp');
    expect(token, 'dynamic-backend-preview-jwt');
    expect(seen.single.path, '/api/mini-apps/fsa_hr_miniapp/preview-token');
  });

  test('miniAppTokenClaims reads the payload and tolerates garbage', () {
    final t = fakeToken({'sub': 'u1', 'name': 'Dara', 'email': 'd@x.kh', 'aud': 'kh.bank'});
    expect(miniAppTokenClaims(t), containsPair('name', 'Dara'));
    expect(miniAppTokenClaims('nope'), isEmpty);
    expect(miniAppTokenClaims('a.!!!.c'), isEmpty);
  });

  group('NativeSdkService with the token exchange', () {
    test('the vendor SDK gets the mini app token, not the session token', () async {
      final launcher = _RecordingLauncher();
      final out = await NativeSdkService(
        launcher: launcher,
        session: _Session(),
        tokens: _Tokens((appId) async => 'scoped-for-$appId'),
      ).launch('spa');
      expect(out.ok, isTrue);
      expect(launcher.jwt, 'scoped-for-spa');
    });

    test('a refused exchange never opens the SDK and explains why', () async {
      final launcher = _RecordingLauncher();
      final out = await NativeSdkService(
        launcher: launcher,
        session: _Session(),
        tokens: _Tokens((_) async => throw const MiniAppTokenException('Staff only', statusCode: 403)),
      ).launch('spa');
      expect(out.ok, isFalse);
      expect(out.failure, NativeSdkFailure.error);
      expect(out.detail, 'Staff only');
      expect(launcher.jwt, isNull);
    });
  });
}

/// Gives the service a real Ref (it reads the mock mode through it).
final _refHolder = Provider<Ref>((ref) => ref);

class _Session implements SessionProvider {
  @override
  String? get userId => 'u1';
  @override
  Future<String?> freshAccessToken() async => 'session-token';
}

class _Tokens implements MiniAppTokenService {
  _Tokens(this._f);
  final Future<String> Function(String appId) _f;
  @override
  Future<String> exchange(String appId) => _f(appId);
  @override
  void setPreviewToken(String appId, String token) {}
}

class _RecordingLauncher extends NativeSdkLauncher {
  String? jwt;
  @override
  Future<NativeSdkResult> present({required String appId, required String userId, required String jwtToken, String? className}) async {
    jwt = jwtToken;
    return const NativeSdkResult(NativeSdkStatus.completed);
  }
}
