import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart' show ProviderScope;
import 'flutter_miniapp_context.dart';
import 'mini_app_registry.generated.dart';
import 'token/mini_app_token.dart';

typedef MiniAppWidgetBuilder = Widget Function(BuildContext context, dynamic arguments);

/// Builds a mini app's Home widget; [onOpen] opens the mini app.
typedef MiniAppHomeWidgetBuilder = Widget Function(BuildContext context, VoidCallback onOpen);

/// Gives a package mini app the token the super app exchanged for it. Only
/// handed to constructors that accept a `getSuperAppToken` parameter.
typedef SuperAppTokenProvider = Future<String> Function();

/// The token provider for [appId]: exchanges through the app-wide
/// [MiniAppTokenService]. Resolved eagerly, so it still works after [context]
/// is gone.
SuperAppTokenProvider superAppTokenProvider(BuildContext context, String appId) {
  final service = ProviderScope.containerOf(context, listen: false).read(miniAppTokenServiceProvider);
  return () => service.exchange(appId);
}

/// Whether each package constructor accepts `getSuperAppToken`, learned the
/// first time it is built.
final Map<Function, bool> _acceptsToken = {};
final Map<Function, bool> _acceptsCapabilityInvoker = {};

typedef PackageCapabilityInvoker = Future<Map<String, dynamic>> Function(
  String capability, [
  Map<String, dynamic>? params,
]);

/// Builds a package mini app widget, passing [getSuperAppToken] and
/// `onInvokeCapability` only to constructors that accept them.
Widget buildPackageWidget(
  Function constructor,
  Map<Symbol, Object?> args,
  SuperAppTokenProvider getSuperAppToken,
) {
  final invoker = Zone.current[#fsaCapabilityInvoker] as PackageCapabilityInvoker?;
  final withInvoker = invoker != null && _acceptsCapabilityInvoker[constructor] != false;
  final effectiveArgs = <Symbol, Object?>{
    ...args,
    if (_acceptsToken[constructor] != false) #getSuperAppToken: getSuperAppToken,
    if (withInvoker) #onInvokeCapability: invoker,
  };
  try {
    final widget = Function.apply(constructor, [], effectiveArgs) as Widget;
    if (_acceptsToken[constructor] == null) _acceptsToken[constructor] = true;
    if (withInvoker && _acceptsCapabilityInvoker[constructor] == null) {
      _acceptsCapabilityInvoker[constructor] = true;
    }
    return widget;
  } on NoSuchMethodError {
    // Retry without optional host callbacks that this constructor does not declare.
    if (withInvoker) {
      try {
        final w = Function.apply(constructor, [], {
          ...args,
          if (_acceptsToken[constructor] != false) #getSuperAppToken: getSuperAppToken,
        }) as Widget;
        _acceptsCapabilityInvoker[constructor] = false;
        if (_acceptsToken[constructor] == null) _acceptsToken[constructor] = true;
        return w;
      } on NoSuchMethodError {
        _acceptsCapabilityInvoker[constructor] = false;
      }
    }
    final widget = Function.apply(constructor, [], args) as Widget;
    _acceptsToken[constructor] = false;
    return widget;
  }
}

/// Whether [constructor] is known to accept the token; null when not yet built.
@visibleForTesting
bool? packageWidgetAcceptsToken(Function constructor) => _acceptsToken[constructor];

@visibleForTesting
void resetPackageWidgetMemo() => _acceptsToken.clear();

/// Central dynamic registry mapping Mini App package names, identifiers, and aliases
/// to compiled Flutter widget builders.
class MiniAppRegistry {
  static final Map<String, MiniAppWidgetBuilder> _builders = {};
  static final Map<String, MiniAppHomeWidgetBuilder> _widgets = {};
  static bool _initialized = false;

  static void _ensureInitialized() {
    if (_initialized) return;
    _initialized = true;

    // 1. Register automatically generated dynamic mini-apps from PubspecInjectorService
    registerDynamicGeneratedMiniApps();
  }

  /// Normalizes keys (lowercase, replacing hyphens with underscores).
  static String normalizeKey(String key) {
    return key.trim().toLowerCase().replaceAll('-', '_');
  }

  /// Finds a registered key that matches exactly (after normalization or
  /// exact whitespace-to-underscore slug normalization). Never performs
  /// arbitrary substring or cross-app family matching.
  static String? findMatchingKey(String key) {
    if (key.trim().isEmpty) return null;
    _ensureInitialized();
    final normalized = normalizeKey(key);
    if (_builders.containsKey(normalized)) return normalized;

    final slug = normalized.replaceAll(RegExp(r'\s+'), '_');
    if (slug != normalized && _builders.containsKey(slug)) return slug;

    return null;
  }

  /// Registers a widget builder for a mini app package name or identifier.
  static void register(String key, MiniAppWidgetBuilder builder) {
    final normalized = normalizeKey(key);
    _builders[normalized] = builder;
  }

  /// Registers multiple alias keys for a single widget builder.
  static void registerAliases(List<String> keys, MiniAppWidgetBuilder builder) {
    for (final k in keys) {
      register(k, builder);
    }
  }

  /// Checks if a builder exists for the given key.
  static bool isRegistered(String key) {
    return findMatchingKey(key) != null;
  }

  /// Resolves and builds a widget instance for the given key.
  static Widget? build(String key, BuildContext context, dynamic arguments) {
    final matched = findMatchingKey(key);
    if (matched != null) {
      final builder = _builders[matched];
      if (builder == null) return null;
      final bridgeInvoker = FlutterMiniAppContextHost.invokerOf(context);
      if (bridgeInvoker == null) return builder(context, arguments);
      Future<Map<String, dynamic>> invoker(
        String cap, [
        Map<String, dynamic>? params,
      ]) async {
        final res = await bridgeInvoker(cap, params);
        if (res['ok'] == true) {
          final data = res['data'];
          if (data is Map) return Map<String, dynamic>.from(data);
          return <String, dynamic>{};
        }
        final err = res['error'];
        final message = err is Map
            ? (err['message']?.toString() ?? 'Capability failed')
            : 'Capability failed';
        throw Exception(message);
      }
      return runZoned(
        () => builder(context, arguments),
        zoneValues: {#fsaCapabilityInvoker: invoker},
      );
    }
    return null;
  }

  /// Registers the Home widget a mini app package provides under [key].
  static void registerWidget(String key, MiniAppHomeWidgetBuilder builder) {
    _widgets[normalizeKey(key)] = builder;
  }

  /// Registers one Home widget builder under several alias keys (the package
  /// name, the catalog app id, ...).
  static void registerWidgetAliases(List<String> keys, MiniAppHomeWidgetBuilder builder) {
    for (final k in keys) {
      registerWidget(k, builder);
    }
  }

  /// Whether a Home widget is registered for exactly [key] (after
  /// normalizing). Unlike [findMatchingKey] there is no substring or family
  /// matching: an app must never be shown another app's widget.
  static bool hasWidget(String key) {
    _ensureInitialized();
    return _widgets.containsKey(normalizeKey(key));
  }

  /// Builds the Home widget registered for exactly [key], or null.
  static Widget? buildWidget(String key, BuildContext context, VoidCallback onOpen) {
    _ensureInitialized();
    return _widgets[normalizeKey(key)]?.call(context, onOpen);
  }

  @visibleForTesting
  static void clearWidgetsForTest() {
    _widgets.clear();
    // So a later lazy init cannot register the generated widgets over a test's.
    _initialized = true;
  }

  @visibleForTesting
  static void clearForTest() {
    _builders.clear();
    _widgets.clear();
    _acceptsToken.clear();
    _acceptsCapabilityInvoker.clear();
    // So a later lazy init cannot register the generated apps over a test's.
    _initialized = true;
  }

  /// Returns all currently registered keys.
  static List<String> get registeredKeys {
    _ensureInitialized();
    return _builders.keys.toList();
  }
}
