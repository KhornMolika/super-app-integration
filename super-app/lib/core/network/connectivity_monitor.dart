import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Platform connectivity as a stream of "has some network". Listened to only
/// by AppCoordinator.start() (never in widget tests: it is a platform channel).
abstract class ConnectivitySource {
  Stream<bool> get onlineChanges;
}

class PlatformConnectivitySource implements ConnectivitySource {
  PlatformConnectivitySource([Connectivity? connectivity])
      : _connectivity = connectivity ?? Connectivity();
  final Connectivity _connectivity;

  @override
  Stream<bool> get onlineChanges => _connectivity.onConnectivityChanged
      .map((results) => results.any((r) => r != ConnectivityResult.none));
}

final connectivitySourceProvider =
    Provider<ConnectivitySource>((ref) => PlatformConnectivitySource());
