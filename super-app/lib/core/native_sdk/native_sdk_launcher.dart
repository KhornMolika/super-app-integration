import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Outcome of asking the host platform to present a vendor's native SDK flow.
enum NativeSdkStatus {
  /// The vendor flow was shown and the user came back to the app.
  completed,

  /// The platform (or the vendor SDK) reported an error, see [NativeSdkResult.error].
  error,

  /// No handler is registered for this app id: the vendor SDK has not been
  /// generated into this build (codegen MR not merged / app not approved).
  unavailable,
}

class NativeSdkResult {
  const NativeSdkResult(this.status, [this.error]);

  final NativeSdkStatus status;
  final String? error;

  bool get isCompleted => status == NativeSdkStatus.completed;

  @override
  String toString() => 'NativeSdkResult($status${error == null ? '' : ', $error'})';
}

/// Dart side of the generated native-SDK glue.
///
/// Dart side of the universal native launcher.
///
/// `MainActivity.kt` (Android) and `AppDelegate.swift` (iOS) answer one
/// channel, [channelName], method `present` with
/// `{appId, className, userId, jwtToken}`. They load the vendor's entry class
/// by [className] (Android: a Kotlin object implementing
/// `FSAMiniAppNativeEntry`; iOS: an NSObject class conforming to the @objc
/// `FSAMiniAppNativeProtocol`), call `initialize` then `present`, and reply
/// `{status: "completed"}`, `{status: "unavailable"}` (the SDK is not in this
/// build) or `{status: "error", error: "..."}`. The build adds approved SDKs
/// from the backend's native-sdk-manifest.
class NativeSdkLauncher {
  NativeSdkLauncher({MethodChannel Function(String name)? channelFactory})
      : _channelFactory = channelFactory ?? _defaultFactory;

  static const channelPrefix = 'com.example.mobile_super_app';
  static const channelName = '$channelPrefix/native_launcher';
  static const presentMethod = 'present';

  /// The vendor's entry class on this platform, from a catalog integrationConfig:
  /// Android `androidPackageName.androidObjectName`, iOS
  /// `iosModuleName.iosTypeName` (the name Swift registers in the Objective-C
  /// runtime). Null when the app does not ship an SDK for this platform.
  static String? entryClassOf(Object? config, [TargetPlatform? platform]) {
    if (config is! Map) return null;
    String? text(String key) {
      final v = config[key];
      return v is String && v.trim().isNotEmpty ? v.trim() : null;
    }

    final (String? first, String? second) = (platform ?? defaultTargetPlatform) == TargetPlatform.iOS
        ? (text('iosModuleName'), text('iosTypeName'))
        : (text('androidPackageName'), text('androidObjectName'));
    return first == null || second == null ? null : '$first.$second';
  }

  final MethodChannel Function(String name) _channelFactory;

  static MethodChannel _defaultFactory(String name) => MethodChannel(name);

  /// Presents the vendor SDK flow for [appId]. Resolves when the vendor flow
  /// is dismissed. Never throws for platform-level failures: they are mapped
  /// to [NativeSdkResult].
  Future<NativeSdkResult> present({
    required String appId,
    required String userId,
    required String jwtToken,
    String? className,
  }) async {
    if (appId.isEmpty || userId.isEmpty || jwtToken.isEmpty) {
      return const NativeSdkResult(NativeSdkStatus.error, 'missing identity');
    }
    if (className == null || className.isEmpty) {
      // No entry class registered for this app: nothing to open natively
      return const NativeSdkResult(NativeSdkStatus.unavailable);
    }
    final channel = _channelFactory(channelName);
    try {
      final raw = await channel.invokeMethod<Object?>(presentMethod, {
        'appId': appId,
        'className': className,
        'userId': userId,
        'jwtToken': jwtToken,
      });
      return _parse(raw);
    } on MissingPluginException {
      return const NativeSdkResult(NativeSdkStatus.unavailable);
    } on PlatformException catch (e) {
      return NativeSdkResult(NativeSdkStatus.error, e.message ?? e.code);
    }
  }

  static NativeSdkResult _parse(Object? raw) {
    if (raw is Map) {
      final status = raw['status'];
      if (status == 'completed') {
        return const NativeSdkResult(NativeSdkStatus.completed);
      }
      if (status == 'unavailable') {
        return const NativeSdkResult(NativeSdkStatus.unavailable);
      }
      final error = raw['error'];
      return NativeSdkResult(
        NativeSdkStatus.error,
        error is String ? error : 'unknown error',
      );
    }
    return const NativeSdkResult(NativeSdkStatus.error, 'unexpected response');
  }
}
