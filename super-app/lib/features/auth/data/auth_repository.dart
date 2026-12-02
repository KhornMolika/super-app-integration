import 'package:dio/dio.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

/// Talks to `/mobile/auth/*` and `/mobile/me`.
///
/// [publicDio] has no auth interceptor (register/verify/login/refresh/logout
/// are unauthenticated); [authedDio] is only used lazily for `me()`, which
/// breaks the ApiClient -> SessionManager -> AuthRepository construction cycle.
class AuthRepository implements SessionRemote {
  AuthRepository({required Dio publicDio, required Dio Function() authedDio})
    : _public = publicDio,
      _authed = authedDio;

  final Dio _public;
  final Dio Function() _authed;

  Future<T> _guard<T>(Future<T> Function() body) async {
    try {
      return await body();
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  /// When email verification is disabled (dev/sandbox), 201 is returned with an AuthSession.
  /// When email verification is enabled, 202 is returned with a pending message.
  /// With email verification on, the backend answers 202 identically for new /
  /// existing addresses, so success only means "if this can be registered, a mail
  /// is on its way" and this returns null. With verification off it answers 201
  /// with a ready session (or 409 if the address is taken) and this returns it.
  Future<AuthSession?> register({
    required String email,
    required String password,
    required String name,
  }) => _guard(() async {
    final r = await _public.post<dynamic>(
      '/mobile/auth/register',
      data: {'email': email.trim(), 'password': password, 'name': name.trim()},
    );
    if (r.data is Map && (r.data as Map).containsKey('access_token')) {
      return AuthSession.fromJson(Map<String, dynamic>.from(r.data as Map));
    }
    return null;
  });

  /// The backend requires the registration password again with the emailed
  /// token; a wrong password and a bad token are indistinguishable (400).
  Future<void> verifyEmail({required String token, required String password}) =>
      _guard(() async {
        await _public.post<dynamic>(
          '/mobile/auth/verify-email',
          data: {'token': token.trim(), 'password': password},
        );
      });

  Future<LoginSuccess> login({
    required String email,
    required String password,
  }) => _guard(() async {
    final r = await _public.post<dynamic>(
      '/mobile/auth/login',
      data: {'email': email.trim(), 'password': password},
    );
    return LoginSuccess.fromJson(r.data);
  });

  Future<LoginSuccess> exchangePreviewCode(String code) => _guard(() async {
    final r = await _public.post<dynamic>(
      '/mobile/auth/preview-exchange',
      data: {'code': code.trim()},
    );
    return LoginSuccess.fromJson(r.data);
  });

  @override
  Future<AuthSession> refresh(String refreshToken) => _guard(() async {
    final r = await _public.post<dynamic>(
      '/mobile/auth/refresh',
      data: {'refresh_token': refreshToken},
    );
    return AuthSession.fromJson(r.data);
  });

  @override
  Future<void> logout(String refreshToken) => _guard(() async {
    await _public.post<dynamic>(
      '/mobile/auth/logout',
      data: {'refresh_token': refreshToken},
    );
  });

  Future<UserProfile> me() => _guard(() async {
    final r = await _authed().get<dynamic>('/mobile/me');
    return UserProfile.fromJson(r.data);
  });
}
