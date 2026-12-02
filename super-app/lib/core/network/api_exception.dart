import 'package:dio/dio.dart';
import 'package:mobile_super_app/l10n/app_localizations.dart';

enum ApiErrorKind {
  network,
  timeout,
  unauthorized,
  badRequest,
  rateLimited,
  server,
  malformed,
  insecure,
  unknown,
}

/// The only error type repositories surface to the UI. It never carries
/// request data, headers or tokens.
class ApiException implements Exception {
  const ApiException(
    this.kind, {
    this.statusCode,
    this.serverMessage,
    this.retryAfter,
  });

  final ApiErrorKind kind;
  final int? statusCode;

  /// Short message from the backend for 400s (validation / policy text).
  final String? serverMessage;
  final Duration? retryAfter;

  /// True when the server definitively rejected the credentials sent.
  bool get isAuthRejection =>
      kind == ApiErrorKind.unauthorized ||
      (kind == ApiErrorKind.badRequest && statusCode == 400);

  /// The device could not reach the server (offline / very slow network).
  bool get isConnectivityFailure =>
      kind == ApiErrorKind.network || kind == ApiErrorKind.timeout;

  factory ApiException.fromDio(DioException e) {
    final inner = e.error;
    if (inner is ApiException) return inner;
    switch (e.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return const ApiException(ApiErrorKind.timeout);
      case DioExceptionType.connectionError:
        return const ApiException(ApiErrorKind.network);
      case DioExceptionType.badResponse:
        return ApiException._fromResponse(e.response);
      case DioExceptionType.transformTimeout:
      case DioExceptionType.cancel:
      case DioExceptionType.badCertificate:
      case DioExceptionType.unknown:
        return const ApiException(ApiErrorKind.unknown);
    }
  }

  factory ApiException._fromResponse(Response<dynamic>? r) {
    final code = r?.statusCode ?? 0;
    if (code == 401) {
      return ApiException(ApiErrorKind.unauthorized, statusCode: code);
    }
    if (code == 429) {
      final header = r?.headers.value('retry-after');
      final secs = header == null ? null : int.tryParse(header.trim());
      return ApiException(
        ApiErrorKind.rateLimited,
        statusCode: code,
        retryAfter: secs == null || secs < 0 ? null : Duration(seconds: secs),
      );
    }
    if (code >= 400 && code < 500) {
      return ApiException(
        ApiErrorKind.badRequest,
        statusCode: code,
        serverMessage: _messageOf(r?.data),
      );
    }
    if (code >= 500) return ApiException(ApiErrorKind.server, statusCode: code);
    return ApiException(ApiErrorKind.unknown, statusCode: code);
  }

  static String? _messageOf(Object? data) {
    if (data is! Map) return null;
    final m = data['message'];
    String? text;
    if (m is String) {
      text = m;
    } else if (m is List) {
      text = m.whereType<String>().take(3).join('. ');
    }
    if (text == null || text.trim().isEmpty) return null;
    text = text.trim();
    return text.length > 200 ? '${text.substring(0, 200)}...' : text;
  }

  /// UI text. [unauthorized] / [badRequest] let a screen say something
  /// context-specific without ever echoing server internals.
  String describe(AppLocalizations l10n, {String? unauthorized, String? badRequest}) {
    switch (kind) {
      case ApiErrorKind.network:
        return l10n.errorNetwork;
      case ApiErrorKind.timeout:
        return l10n.errorTimeout;
      case ApiErrorKind.unauthorized:
        return unauthorized ?? l10n.errorSessionExpired;
      case ApiErrorKind.badRequest:
        return serverMessage ?? badRequest ?? l10n.errorRequestRejected;
      case ApiErrorKind.rateLimited:
        final s = retryAfter?.inSeconds;
        if (s == null || s <= 0) return l10n.errorRateLimited;
        return l10n.errorRateLimitedMinutes((s / 60).ceil());
      case ApiErrorKind.server:
        return l10n.errorServer;
      case ApiErrorKind.malformed:
        return l10n.errorMalformed;
      case ApiErrorKind.insecure:
        return l10n.errorInsecure;
      case ApiErrorKind.unknown:
        return l10n.errorUnknown;
    }
  }

  @override
  String toString() => 'ApiException($kind, $statusCode)';
}
