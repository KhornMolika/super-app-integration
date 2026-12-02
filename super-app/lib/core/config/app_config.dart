import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Build-time configuration. Values come from `--dart-define`, never from
/// runtime user input.
///
///   flutter run                                                     (debug: works against a backend on localhost:3000)
///   flutter run --dart-define=API_BASE_URL=http://192.168.18.91:3000 (physical device: your machine's LAN IP)
///   flutter build apk --release --dart-define=API_BASE_URL=https://api.example.com
class AppConfig {
  const AppConfig._();

  static const String _defined = String.fromEnvironment('API_BASE_URL');

  static const String _buildDefined = String.fromEnvironment('SUPERAPP_BUILD');

  static const bool _allowCleartextDefined = bool.fromEnvironment(
    'ALLOW_CLEARTEXT',
    defaultValue: true,
  );

  static const _storageKey = 'superapp_server_override';
  static const _storage = FlutterSecureStorage();

  /// Debug-only fallback when no `API_BASE_URL` is given: the host machine's
  /// backend on port 3000, as seen from the running target. The Android
  /// emulator reaches the host through `10.0.2.2`; the iOS simulator and
  /// desktop targets share the host's network so `localhost` works.
  static String debugDefaultFor(TargetPlatform platform) =>
      platform == TargetPlatform.android
      ? 'http://10.0.2.2:3000'
      : 'http://localhost:3000';

  /// Pure resolver (testable): an explicit define always wins; otherwise the
  /// platform default in non-release builds; release builds get default backend
  /// url or platform default.
  static String resolveApiBaseUrl({
    required String defined,
    required TargetPlatform platform,
    required bool isRelease,
  }) {
    if (defined.trim().isNotEmpty) return defined.trim();
    if (kIsWeb) {
      final host = Uri.base.host;
      if (host.isNotEmpty && host != 'app.fintechcenterfsa.com') {
        return 'http://$host:3000';
      }
      return 'https://app.fintechcenterfsa.com/api';
    }
    return isRelease
        ? 'https://app.fintechcenterfsa.com/api'
        : debugDefaultFor(platform);
  }

  static String? _runtimeOverride;

  /// Whether the user may switch the backend (login screen "Server"
  /// button). Test builds and local runs may; the official build always
  /// talks to its deployed backend (API_BASE_URL, else production).
  static bool serverSwitchAllowedFor(String buildChannel) =>
      buildChannel != 'release';

  static bool get serverSwitchAllowed => serverSwitchAllowedFor(buildChannel);

  /// Loads saved server URL from secure storage at app startup. The official
  /// build drops a URL saved by an earlier test install.
  static Future<void> initPersistedUrl() async {
    try {
      if (!serverSwitchAllowed) {
        await _storage.delete(key: _storageKey);
        return;
      }
      final saved = await _storage.read(key: _storageKey);
      if (saved != null && saved.trim().isNotEmpty) {
        setRuntimeOverride(saved.trim());
      }
    } catch (_) {}
  }

  /// Saves or clears the runtime URL override in secure storage.
  static Future<void> saveRuntimeOverride(String? url) async {
    setRuntimeOverride(url);
    try {
      if (url == null || url.trim().isEmpty) {
        await _storage.delete(key: _storageKey);
      } else {
        await _storage.write(key: _storageKey, value: url.trim());
      }
    } catch (_) {}
  }

  /// Allows changing the backend URL dynamically at runtime (e.g. for testing between Local LAN and Production).
  static void setRuntimeOverride(String? url) {
    if (!serverSwitchAllowed || url == null || url.trim().isEmpty) {
      _runtimeOverride = null;
    } else {
      _runtimeOverride = url.trim().replaceAll(RegExp(r'/+$'), '');
    }
  }

  /// Which Super App build this is, sent as `X-Super-App-Build`: `debug` (a
  /// test build: the phone also lists mini apps in testing) or `release`
  /// (the official build: live mini apps only). Jenkins passes
  /// `--dart-define=SUPERAPP_BUILD` from its MINIAPP_SET (test APKs may be
  /// compiled in release mode); without it the Flutter build mode decides.
  static String resolveBuildChannel({
    required String defined,
    required bool isRelease,
  }) {
    final v = defined.trim().toLowerCase();
    if (v == 'debug' || v == 'release') return v;
    return isRelease ? 'release' : 'debug';
  }

  static String get buildChannel =>
      resolveBuildChannel(defined: _buildDefined, isRelease: kReleaseMode);

  /// Base URL of the backend (no trailing slash needed).
  static String get apiBaseUrl {
    if (_runtimeOverride != null && _runtimeOverride!.isNotEmpty) {
      return _runtimeOverride!;
    }
    return resolveApiBaseUrl(
      defined: _defined,
      platform: defaultTargetPlatform,
      isRelease: kReleaseMode,
    );
  }

  /// Cleartext (http) is allowed in non-release builds, web sandboxes, when ALLOW_CLEARTEXT is set, or when an http:// URL is explicitly defined/overridden.
  static bool get allowCleartext =>
      !kReleaseMode ||
      _allowCleartextDefined ||
      kIsWeb ||
      _defined.startsWith('http://') ||
      (_runtimeOverride != null && _runtimeOverride!.startsWith('http://'));

  /// Resolves relative or localhost URLs to the active host / backend address.
  static String? resolveAssetUrl(String? rawUrl) {
    if (rawUrl == null || rawUrl.trim().isEmpty) return null;
    String url = rawUrl.trim();
    if (url.startsWith('data:')) return url;
    final backendUri = Uri.tryParse(apiBaseUrl);
    final hostIp = backendUri?.host;

    if (url.startsWith('/')) {
      final base = apiBaseUrl.replaceFirst(RegExp(r'/api/?$'), '');
      return '$base$url';
    }

    if (hostIp != null &&
        hostIp.isNotEmpty &&
        hostIp != 'localhost' &&
        hostIp != '127.0.0.1') {
      url = url.replaceAll('localhost', hostIp).replaceAll('127.0.0.1', hostIp);
    }
    return url;
  }
}
