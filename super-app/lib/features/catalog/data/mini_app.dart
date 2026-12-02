import 'package:mobile_super_app/core/native_sdk/native_sdk_launcher.dart';
import 'dart:ui' show Locale;

/// The Home widget an app provides, as the catalog describes it. Which field
/// is set depends on the integration method: `widgetClass` (FLUTTER_PACKAGE),
/// `viewId` (NATIVE_SDK) or `url` (WEBVIEW, DEEP_LINK).
class HomeWidgetSpec {
  const HomeWidgetSpec({this.widgetClass, this.viewId, this.url});

  final String? widgetClass;
  final String? viewId;
  final String? url;

  /// Null for anything that is not a map, or when no field has a value.
  static HomeWidgetSpec? fromJson(Object? json) {
    if (json is! Map) return null;
    String? s(Object? v) => v is String && v.trim().isNotEmpty ? v.trim() : null;
    final widgetClass = s(json['widgetClass']);
    final viewId = s(json['viewId']);
    final url = s(json['url']);
    if (widgetClass == null && viewId == null && url == null) return null;
    return HomeWidgetSpec(widgetClass: widgetClass, viewId: viewId, url: url);
  }

  Map<String, Object?> toJson() => {
    if (widgetClass != null) 'widgetClass': widgetClass,
    if (viewId != null) 'viewId': viewId,
    if (url != null) 'url': url,
  };
}

/// One catalog entry as returned by `GET /mobile/mini-apps`.
class MiniAppSummary {
  const MiniAppSummary({
    required this.id,
    required this.appId,
    required this.name,
    required this.integrationMethod,
    this.nameKm,
    this.description,
    this.fullDescription,
    this.logo,
    this.category,
    this.regulator,
    this.termsAndConditions,
    this.privacyPolicy,
    this.integrationConfig,
    this.permissions = const [],
    this.status = 'ACTIVE',
    this.nativeSdkAvailable = false,
    this.widget,
    this.launchable = true,
    this.unavailableReason,
    this.availableFrom,
  });

  final String id;
  final String appId;
  final String name;

  /// Khmer name, when the catalog has one.
  final String? nameKm;
  final String? description;
  final String? fullDescription;
  final String? logo;
  final String? category;

  /// Supervising body: `fsa`, `acar`, `irc`, `ssr` or `tr`.
  final String? regulator;
  final String? termsAndConditions;
  final String? privacyPolicy;
  // final dynamic integrationConfig;
  final List<dynamic> permissions;
  final String status;
  final String integrationMethod;
  final bool nativeSdkAvailable;

  /// The Home widget the app provides, set by an admin; null when none.
  final HomeWidgetSpec? widget;

  /// False when the app needs a capability this Super App does not provide yet
  /// (ADR-004 Section 5): it is listed, but cannot be opened.
  final bool launchable;

  /// The backend's English reason, e.g. "Unavailable until Super App v1.4.0".
  /// Shown only as a fallback: the app builds a localised message instead.
  final String? unavailableReason;

  /// Super App version (e.g. "1.4.0") from which the app can be opened; null
  /// when launchable or when no release is known yet.
  final String? availableFrom;

  bool get isUnavailable => !launchable;

  // /// How to reach the app (e.g. a DEEP_LINK app's `urlScheme`): only the
  // /// [integrationConfigKeys] the catalog sent, as non-empty strings.
  final Map<String, Object?>? integrationConfig;

  /// The only `integrationConfig` keys this app reads. The backend forwards
  /// the config verbatim, and it can carry secrets (tokens, deploy keys), so
  /// anything else is dropped at parse time: never cache or forward secrets.
  static const integrationConfigKeys = {
    'urlScheme',
    'deepLink',
    'packageName',
    'webUrl',
    'productionUrl',
    'testingUrl',
    'url',
    'bundleUrl',
    'playStoreUrl',
    'appStoreUrl',
    // NATIVE_SDK: the vendor's entry class the native launcher opens
    'androidPackageName',
    'androidObjectName',
    'iosModuleName',
    'iosTypeName',
  };

  /// The NATIVE_SDK entry class on this platform, or null.
  String? get nativeEntryClass => NativeSdkLauncher.entryClassOf(integrationConfig);

  bool get isNativeSdk => integrationMethod == 'NATIVE_SDK';

  /// The name in the app language: the Khmer name in Khmer when there is one.
  String displayName(Locale locale) =>
      locale.languageCode == 'km' && nameKm != null ? nameKm! : name;

  /// Case-insensitive match on the name, Khmer name or description ('' matches all).
  bool matches(String query) {
    final q = query.trim().toLowerCase();
    return q.isEmpty ||
        name.toLowerCase().contains(q) ||
        (nameKm?.toLowerCase().contains(q) ?? false) ||
        (description?.toLowerCase().contains(q) ?? false);
  }

  /// Returns null when the entry has no usable identifier (it is skipped
  /// rather than crashing the list).
  static MiniAppSummary? tryParse(Object? json) {
    if (json is! Map) return null;
    String? s(Object? v) => v is String && v.trim().isNotEmpty ? v : null;
    final appId = s(json['appId']);
    if (appId == null) return null;
    final sdk = json['nativeSdk'];
    final perms = json['permissions'];
    final config = json['integrationConfig'];
    final kept = <String, Object?>{
      if (config is Map)
        for (final key in integrationConfigKeys) key: ?s(config[key]),
    };
    return MiniAppSummary(
      id: s(json['id']) ?? appId,
      appId: appId,
      name: s(json['name']) ?? appId,
      description: s(json['description']) ?? s(json['shortDescription']),
      fullDescription: s(json['fullDescription']),
      logo: s(json['logo']),
      category: s(json['category']),
      termsAndConditions:
          s(json['termsAndConditions']) ?? s(json['termsDescription']),
      privacyPolicy:
          s(json['privacyPolicy']) ?? s(json['privacyPolicyDescription']),
      // integrationConfig: json['integrationConfig'],
      permissions: perms is List ? perms : const [],
      status: s(json['status']) ?? 'ACTIVE',
      nameKm: s(json['nameKm']),
      regulator: s(json['regulator']),
      integrationMethod: s(json['integrationMethod']) ?? 'UNKNOWN',
      nativeSdkAvailable: sdk is Map && sdk['available'] == true,
      widget: HomeWidgetSpec.fromJson(json['widget']),
      // Missing (older backends) means launchable.
      launchable: json['launchable'] != false,
      unavailableReason: s(json['unavailableReason']),
      availableFrom: s(json['availableFrom']),
      integrationConfig: kept.isEmpty
          ? null
          : Map<String, Object?>.unmodifiable(kept),
    );
  }

  Map<String, Object?> toJson() => {
    'id': id,
    'appId': appId,
    'name': name,
    'nameKm': nameKm,
    'description': description,
    'logo': logo,
    'category': category,
    'regulator': regulator,
    'termsAndConditions': termsAndConditions,
    'integrationMethod': integrationMethod,
    'nativeSdk': {'available': nativeSdkAvailable},
    'widget': widget?.toJson(),
    'launchable': launchable,
    'unavailableReason': unavailableReason,
    'availableFrom': availableFrom,
    'integrationConfig': integrationConfig,
  };
}

class CatalogPage {
  const CatalogPage({
    required this.items,
    required this.total,
    required this.limit,
    required this.offset,
    this.fromCache = false,
    this.savedAt,
  });

  final List<MiniAppSummary> items;
  final int total;
  final int limit;
  final int offset;

  /// True when served from the offline cache; [savedAt] says how old it is.
  final bool fromCache;
  final DateTime? savedAt;

  bool get hasMore => offset + items.length < total;

  factory CatalogPage.fromJson(Object? json) {
    final map = json is Map ? json : const <Object?, Object?>{};
    final raw = map['items'];
    final items = raw is List
        ? raw.map(MiniAppSummary.tryParse).whereType<MiniAppSummary>().toList()
        : <MiniAppSummary>[];
    int n(Object? v, int d) => v is num ? v.toInt() : d;
    return CatalogPage(
      items: items,
      total: n(map['total'], items.length),
      limit: n(map['limit'], items.length),
      offset: n(map['offset'], 0),
    );
  }

  Map<String, Object?> toJson() => {
    'items': [for (final a in items) a.toJson()],
    'total': total,
    'limit': limit,
    'offset': offset,
  };

  CatalogPage copyWith({
    List<MiniAppSummary>? items,
    bool? fromCache,
    DateTime? savedAt,
  }) => CatalogPage(
    items: items ?? this.items,
    total: items?.length ?? total,
    limit: limit,
    offset: offset,
    fromCache: fromCache ?? this.fromCache,
    savedAt: savedAt ?? this.savedAt,
  );

  /// Case-insensitive name filter, used for search while offline.
  CatalogPage filtered(String query) {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return this;
    return copyWith(
      items: items.where((a) => a.name.toLowerCase().contains(q)).toList(),
    );
  }
}
