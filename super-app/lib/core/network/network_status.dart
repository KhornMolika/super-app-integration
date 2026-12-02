import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

enum NetworkState { online, offline }

/// Whether the backend is reachable right now, from real request outcomes and
/// platform connectivity events (see AppCoordinator).
class NetworkStatusNotifier extends Notifier<NetworkState> {
  @override
  NetworkState build() => NetworkState.online;

  void report({required bool online}) {
    final next = online ? NetworkState.online : NetworkState.offline;
    if (state != next) state = next;
  }
}

final networkStatusProvider =
    NotifierProvider<NetworkStatusNotifier, NetworkState>(NetworkStatusNotifier.new);

/// Any HTTP response proves the network works; a connection failure means it
/// doesn't. ("Wi-Fi connected but no internet" is caught here, not by the
/// connectivity plugin.)
class NetworkStatusInterceptor extends Interceptor {
  NetworkStatusInterceptor(this._report);
  final void Function(bool online) _report;

  @override
  void onResponse(Response<dynamic> response, ResponseInterceptorHandler handler) {
    _report(true);
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    if (err.response != null) {
      _report(true);
    } else if (err.type == DioExceptionType.connectionError ||
        err.type == DioExceptionType.connectionTimeout) {
      _report(false);
    }
    handler.next(err);
  }
}
