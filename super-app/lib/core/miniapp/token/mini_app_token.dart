import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/providers.dart' show apiClientProvider, sessionManagerProvider;
import '../../network/api_exception.dart';

/// Which token the super app hands a mini app. [real] (the default) exchanges
/// the user's session for a token only that mini app accepts; the mock modes
/// are for trying a mini app's accepted and rejected paths from debug tools.
enum MockTokenMode { real, valid, invalid }

/// A mock exchanged token the HR mini app's mock verifier accepts.
const String kMockValidMiniAppToken =
    'eyJhbGciOiJSUzI1NiIsImtpZCI6Im1vY2sifQ.eyJzdWIiOiJGU0EtVVBSLTAwMDAxMjM0NSIsIm5hbWUiOiJEZW1vIFN0YWZmIChQcmV2aWV3KSIsImVtYWlsIjoicHJldmlldy5zdGFmZkBmc2EuZ292LmtoIiwic3RhZmZJZCI6IkZTQS1ERU1PLTAwMSIsInBvc2l0aW9uIjoiVGVjaG5pY2FsIFNwZWNpYWxpc3QiLCJvcmdhbml6YXRpb25OYW1lIjoiRmluVGVjaCBDZW50ZXIgKEZTQSkiLCJhdWQiOlsiZnNhX2hyX21pbmlhcHAiLCJhIiwiYiJdLCJ0eXAiOiJtaW5pYXBwX3Rva2VuIiwic2NvcGUiOiJvcGVuaWQgcHJvZmlsZSBtaW5pYXBwOnByZXZpZXciLCJleHAiOjIwMDAwMDAwMDB9.mock-valid-signature';

/// A token every mini app must reject (bad signature).
const String kMockInvalidMiniAppToken =
    'eyJhbGciOiJSUzI1NiIsImtpZCI6Im1vY2sifQ.eyJzdWIiOiJGU0EtVVBSLTAwMDA5OTk5OSIsImF1ZCI6ImZzYV9ocl9taW5pYXBwIiwidHlwIjoibWluaV9hcHAifQ.mock-invalid-signature';

class MockTokenModeController extends Notifier<MockTokenMode> {
  @override
  MockTokenMode build() => MockTokenMode.real;

  void set(MockTokenMode mode) => state = mode;
}

final mockTokenModeProvider =
    NotifierProvider<MockTokenModeController, MockTokenMode>(MockTokenModeController.new);

/// Exchanges the super app session for a token scoped to one mini app.
abstract interface class MiniAppTokenService {
  Future<String> exchange(String appId);
  void setPreviewToken(String appId, String token);
}

/// Why a mini app token could not be obtained.
class MiniAppTokenException implements Exception {
  const MiniAppTokenException(this.message, {this.statusCode});
  final String message;
  final int? statusCode;

  /// The user is not allowed to open this mini app (audience rules).
  bool get isForbidden => statusCode == 403;

  @override
  String toString() => message;
}

/// The readable claims of a mini app token (sub, name, email, ...). The
/// signature is not checked here: the mini app's server must do that.
Map<String, Object?> miniAppTokenClaims(String token) {
  final parts = token.split('.');
  if (parts.length != 3) return const {};
  try {
    final json = utf8.decode(base64Url.decode(base64Url.normalize(parts[1])));
    final decoded = jsonDecode(json);
    return decoded is Map ? decoded.cast<String, Object?>() : const {};
  } catch (_) {
    return const {};
  }
}

class _Cached {
  const _Cached(this.token, this.expiresAt);
  final String token;
  final DateTime expiresAt;
}

/// The super app's token service: the real exchange by default
/// (`POST /mobile/auth/token-exchange`, a 10 minute token whose audience is the
/// mini app), or a mock token when [MockTokenMode] says so.
class SuperAppMiniAppTokenService implements MiniAppTokenService {
  SuperAppMiniAppTokenService(
    this._ref, {
    required this.dio,
    String? Function()? currentUserId,
    bool Function()? isSignedIn,
    DateTime Function()? clock,
    this.isWeb = kIsWeb,
  })  : _currentUserId = currentUserId ?? (() => null),
        _isSignedIn = isSignedIn ?? (() => currentUserId?.call() != null),
        _clock = clock ?? DateTime.now;

  final Ref _ref;
  final Dio Function() dio;
  final String? Function() _currentUserId;
  final bool Function() _isSignedIn;
  final DateTime Function() _clock;
  final bool isWeb;

  final Map<String, String> _previewTokens = {};

  @override
  void setPreviewToken(String appId, String token) {
    if (token.isNotEmpty) {
      _previewTokens[appId] = token;
    }
  }

  /// Per user and mini app; a token is reused until a minute before it expires.
  final Map<String, Future<_Cached>> _cache = {};
  static const _renewBefore = Duration(seconds: 60);

  @override
  Future<String> exchange(String appId) async {
    switch (_ref.read(mockTokenModeProvider)) {
      case MockTokenMode.valid:
        return kMockValidMiniAppToken;
      case MockTokenMode.invalid:
        return kMockInvalidMiniAppToken;
      case MockTokenMode.real:
        break;
    }
    if (_previewTokens.containsKey(appId)) {
      return _previewTokens[appId]!;
    }
    if (_previewTokens.containsKey('*')) {
      return _previewTokens['*']!;
    }
    final key = '${_currentUserId() ?? '-'}|$appId';
    final pending = _cache[key];
    if (pending != null) {
      try {
        final cached = await pending;
        if (cached.expiresAt.isAfter(_clock().add(_renewBefore))) return cached.token;
      } catch (_) {
        // A failed attempt is not reused; fall through and try again.
      }
    }
    final fresh = _fetch(appId);
    _cache[key] = fresh;
    try {
      return (await fresh).token;
    } catch (_) {
      if (identical(_cache[key], fresh)) _cache.remove(key);
      rethrow;
    }
  }

  Future<_Cached> _fetch(String appId) async {
    if (isWeb && !_isSignedIn()) {
      try {
        final r = await dio().post<dynamic>('/api/mini-apps/$appId/preview-token');
        final raw = r.data;
        final body = raw is Map && raw['data'] is Map ? raw['data'] as Map : raw;
        final token = body is Map ? body['token'] : null;
        if (token is String && token.isNotEmpty) {
          final seconds = body['expires_in'] is num ? (body['expires_in'] as num).toInt() : 3600;
          return _Cached(token, _clock().add(Duration(seconds: seconds)));
        }
      } catch (_) {
        // Fall through to regular exchange
      }
    }
    try {
      final r = await dio().post<dynamic>('/mobile/auth/token-exchange', data: {'miniAppId': appId});
      final raw = r.data;
      final body = raw is Map && raw['data'] is Map ? raw['data'] as Map : raw;
      final token = body is Map ? body['access_token'] : null;
      if (token is! String || token.isEmpty) {
        throw const MiniAppTokenException('The Super App did not return a token for this mini app.');
      }
      final seconds = body['expires_in'] is num ? (body['expires_in'] as num).toInt() : 600;
      return _Cached(token, _clock().add(Duration(seconds: seconds)));
    } on DioException catch (e) {
      final api = ApiException.fromDio(e);
      final reason = api.serverMessage ??
          (api.isConnectivityFailure ? 'The Super App server could not be reached.' : 'The Super App refused a token for this mini app.');
      throw MiniAppTokenException(reason, statusCode: api.statusCode ?? e.response?.statusCode);
    }
  }
}

/// Stands in for the real token exchange in tests and offline tools: answers
/// with a fixed mock token for the current [MockTokenMode] ([MockTokenMode.real]
/// counts as valid). The first exchange per (app, mode) takes [latency]; later
/// ones answer from a cache.
class MockMiniAppTokenService implements MiniAppTokenService {
  MockMiniAppTokenService(this._ref, {this.latency = const Duration(milliseconds: 300)});

  final Ref _ref;
  final Duration latency;
  final Map<String, Future<String>> _cache = {};

  @override
  void setPreviewToken(String appId, String token) {}

  @override
  Future<String> exchange(String appId) {
    final mode = _ref.read(mockTokenModeProvider);
    return _cache.putIfAbsent('$appId|${mode.name}', () async {
      await Future<void>.delayed(latency);
      return switch (mode) {
        MockTokenMode.real || MockTokenMode.valid => kMockValidMiniAppToken,
        MockTokenMode.invalid => kMockInvalidMiniAppToken,
      };
    });
  }
}

final miniAppTokenServiceProvider = Provider<MiniAppTokenService>(
  (ref) => SuperAppMiniAppTokenService(
    ref,
    dio: () => ref.read(apiClientProvider).dio,
    currentUserId: () => ref.read(sessionManagerProvider).userId,
    isSignedIn: () => ref.read(sessionManagerProvider).isSignedIn,
  ),
);
