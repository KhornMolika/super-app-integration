import 'package:flutter/foundation.dart';

String? _str(Object? v) => v is String && v.trim().isNotEmpty ? v.trim() : null;
Map<Object?, Object?> _map(Object? v) => v is Map ? v : const {};

class LocalizedText {
  const LocalizedText({this.en, this.km});
  final String? en;
  final String? km;

  /// The text for [languageCode], falling back to English, then Khmer.
  String? resolve(String languageCode) => (languageCode == 'km' ? km : en) ?? en ?? km;

  factory LocalizedText.fromJson(Object? json) {
    final m = _map(json);
    return LocalizedText(en: _str(m['en']), km: _str(m['km']));
  }

  Map<String, Object?> toJson() => {'en': en, 'km': km};
}

class PlatformUpdateConfig {
  const PlatformUpdateConfig({
    required this.minVersion,
    required this.latestVersion,
    this.storeUrl,
  });

  final String minVersion;
  final String latestVersion;
  final String? storeUrl;

  factory PlatformUpdateConfig.fromJson(Object? json) {
    final m = _map(json);
    return PlatformUpdateConfig(
      minVersion: _str(m['minVersion']) ?? '0.0.0',
      latestVersion: _str(m['latestVersion']) ?? '0.0.0',
      storeUrl: _str(m['storeUrl']),
    );
  }

  Map<String, Object?> toJson() =>
      {'minVersion': minVersion, 'latestVersion': latestVersion, 'storeUrl': storeUrl};
}

/// `GET /mobile/app-config`: force-update rules and legal document URLs.
class RemoteAppConfig {
  const RemoteAppConfig({
    required this.ios,
    required this.android,
    required this.updateMessage,
    required this.privacyPolicyUrl,
    required this.termsUrl,
  });

  final PlatformUpdateConfig ios;
  final PlatformUpdateConfig android;
  final LocalizedText updateMessage;
  final LocalizedText privacyPolicyUrl;
  final LocalizedText termsUrl;

  PlatformUpdateConfig? forPlatform(TargetPlatform platform) => switch (platform) {
        TargetPlatform.iOS => ios,
        TargetPlatform.android => android,
        _ => null,
      };

  factory RemoteAppConfig.fromJson(Object? json) {
    final m = _map(json);
    final legal = _map(m['legal']);
    return RemoteAppConfig(
      ios: PlatformUpdateConfig.fromJson(m['ios']),
      android: PlatformUpdateConfig.fromJson(m['android']),
      updateMessage: LocalizedText.fromJson(m['updateMessage']),
      privacyPolicyUrl: LocalizedText.fromJson(legal['privacyPolicyUrl']),
      termsUrl: LocalizedText.fromJson(legal['termsUrl']),
    );
  }

  Map<String, Object?> toJson() => {
        'ios': ios.toJson(),
        'android': android.toJson(),
        'updateMessage': updateMessage.toJson(),
        'legal': {'privacyPolicyUrl': privacyPolicyUrl.toJson(), 'termsUrl': termsUrl.toJson()},
      };
}
