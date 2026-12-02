import 'package:dio/dio.dart';
import 'package:mobile_super_app/core/config/app_config.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';

/// Builds a Dio with JSON defaults, timeouts and the HTTPS guard.
/// Deliberately has NO logging interceptor: request/response bodies and
/// headers carry passwords and tokens.
Dio createDio({
  required String baseUrl,
  required bool allowCleartext,
  HttpClientAdapter? adapter,
  void Function(bool online)? onNetworkResult,
}) {
  final dio = Dio(BaseOptions(
    baseUrl: baseUrl,
    connectTimeout: const Duration(seconds: 10),
    sendTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 20),
    // Never follow redirects: a 3xx must not carry credentials to another host.
    followRedirects: false,
    maxRedirects: 1,
    responseType: ResponseType.json,
    contentType: Headers.jsonContentType,
    headers: {
      Headers.acceptHeader: Headers.jsonContentType,
      // Test builds also see mini apps in testing (backend catalog rule)
      'X-Super-App-Build': AppConfig.buildChannel,
    },
  ));
  if (adapter != null) dio.httpClientAdapter = adapter;
  dio.interceptors.add(_PrefixInterceptor(baseUrl));
  dio.interceptors.add(_TransportGuard(allowCleartext));
  if (onNetworkResult != null) {
    dio.interceptors.add(NetworkStatusInterceptor(onNetworkResult));
  }
  return dio;
}

class _PrefixInterceptor extends Interceptor {
  _PrefixInterceptor(this.baseUrl);
  final String baseUrl;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (!options.path.startsWith('http://') && !options.path.startsWith('https://')) {
      final cleanBase = baseUrl.replaceAll(RegExp(r'/+$'), '');
      final cleanPath = options.path.startsWith('/') ? options.path : '/${options.path}';
      options.path = '$cleanBase$cleanPath';
      options.baseUrl = '';
    }
    handler.next(options);
  }
}

class _TransportGuard extends Interceptor {
  _TransportGuard(this.allowCleartext);
  final bool allowCleartext;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final uri = options.uri;
    final isLocalhost = uri.host == 'localhost' ||
        uri.host == '127.0.0.1' ||
        uri.host == '10.0.2.2' ||
        uri.host.startsWith('192.168.') ||
        uri.host.startsWith('10.') ||
        RegExp(r'^172\.(1[6-9]|2[0-9]|3[0-1])\.').hasMatch(uri.host) ||
        uri.host.endsWith('.local');

    if (!allowCleartext && !isLocalhost && uri.scheme != 'https') {
      handler.reject(
        DioException(
          requestOptions: options,
          type: DioExceptionType.unknown,
          error: const ApiException(ApiErrorKind.insecure),
        ),
        true,
      );
      return;
    }
    handler.next(options);
  }
}

/// Dio for authenticated endpoints: adds the bearer token and, on 401,
/// performs one single-flight refresh + one retry.
class ApiClient {
  ApiClient({
    required this._session,
    required String baseUrl,
    bool allowCleartext = false,
    HttpClientAdapter? adapter,
    void Function(bool online)? onNetworkResult,
  }) : dio = createDio(
          baseUrl: baseUrl,
          allowCleartext: allowCleartext,
          adapter: adapter,
          onNetworkResult: onNetworkResult,
        ) {
    dio.interceptors.add(_AuthInterceptor(this));
  }

  final SessionManager _session;
  final Dio dio;
}

const _retriedKey = 'auth_retried';
const _sentTokenKey = 'auth_sent_token';
const _sentUserKey = 'auth_sent_user';

class _AuthInterceptor extends Interceptor {
  _AuthInterceptor(this._client);
  final ApiClient _client;

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    String? token;
    try {
      // Refreshes first when the token expires within the leeway, so normal
      // calls don't pay for a 401 round-trip. Single-flight. A null result
      // is ambiguous: the session is gone (accessToken is null too, so no
      // stale bearer goes out) or the refresh was discarded because the
      // session was replaced mid-flight (accessToken is the new token).
      token = await _client._session.freshAccessToken() ??
          _client._session.accessToken;
    } on ApiException {
      // Offline / server trouble while refreshing: send what we have; the
      // reactive 401 path below still applies.
      token = _client._session.accessToken;
    } catch (_) {
      // Anything else is unexpected: fail this request explicitly (never
      // leave it waiting on a handler that is not called).
      return handler.reject(DioException(
        requestOptions: options,
        error: const ApiException(ApiErrorKind.unknown),
      ));
    }
    if (token != null) {
      options.headers['Authorization'] = 'Bearer $token';
      options.extra[_sentTokenKey] = token;
      options.extra[_sentUserKey] = _client._session.userId;
    } else {
      // Signed out: never (re)send a stale bearer header.
      options.headers.remove('Authorization');
      options.extra.remove(_sentTokenKey);
      options.extra.remove(_sentUserKey);
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final req = err.requestOptions;
    final is401 = err.response?.statusCode == 401;
    final sent = req.extra[_sentTokenKey] as String?;
    // Only requests that carried a token, and only once (no retry loops).
    if (!is401 || sent == null || req.extra[_retriedKey] == true) {
      return handler.next(err);
    }
    // The request belongs to whoever sent it. If someone else is signed in by
    // now, neither refresh their session nor replay the request with their token.
    final sender = req.extra[_sentUserKey] as String?;
    if (_client._session.userId != sender) {
      return handler.next(
          err.copyWith(error: const ApiException(ApiErrorKind.unauthorized)));
    }
    bool recovered;
    try {
      recovered = await _client._session.recoverFromUnauthorized(sent);
    } on ApiException catch (e) {
      // Transient refresh failure: report it, keep the session.
      return handler.next(err.copyWith(error: e));
    } catch (_) {
      // Anything else is unexpected: fail with it mapped, never hang.
      return handler.next(err.copyWith(error: const ApiException(ApiErrorKind.unknown)));
    }
    if (!recovered) return handler.next(err);
    if (_client._session.accessToken == null ||
        _client._session.userId != sender) {
      // Signed out (or another user signed in) between recovery and retry:
      // abort instead of retrying.
      return handler.next(
          err.copyWith(error: const ApiException(ApiErrorKind.unauthorized)));
    }
    req.extra[_retriedKey] = true;
    // A FormData can be sent only once (it is finalized by the first dispatch),
    // so a multipart body such as the avatar upload needs a fresh copy.
    if (req.data is FormData) req.data = (req.data as FormData).clone();
    try {
      final response = await _client.dio.fetch<dynamic>(req);
      handler.resolve(response);
    } on DioException catch (e) {
      handler.next(e);
    }
  }
}
