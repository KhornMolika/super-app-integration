import 'package:mobile_super_app/core/native_sdk/native_sdk_launcher.dart';
import 'package:flutter/foundation.dart' show defaultTargetPlatform, kIsWeb, TargetPlatform;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/app/router.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/catalog/presentation/mini_app_availability.dart';
import 'widgets/miniapp_consent_sheet.dart';

final miniAppDispatcherProvider = Provider<MiniAppDispatcher>((ref) {
  return MiniAppDispatcher(ref);
});

class MiniAppDispatcher {
  final Ref _ref;

  MiniAppDispatcher(this._ref);

  /// The app as the launch flow reads it: a catalog [MiniAppSummary]
  /// (including its `integrationConfig`, e.g. a DEEP_LINK app's `urlScheme`)
  /// or an already-built map.
  static Map<String, dynamic> appMap(dynamic appInput) =>
      appInput is MiniAppSummary
      ? {
          'appId': appInput.appId,
          'name': appInput.name,
          'shortDescription': appInput.description,
          'fullDescription': appInput.fullDescription,
          'logo': appInput.logo,
          'category': appInput.category,
          'integrationMethod': appInput.integrationMethod,
          'integrationConfig': appInput.integrationConfig,
          'permissions': appInput.permissions,
          'termsAndConditions': appInput.termsAndConditions,
          'privacyPolicy': appInput.privacyPolicy,
          'status': appInput.status,
          'isNativeSdk': appInput.isNativeSdk,
          'launchable': appInput.launchable,
          'availableFrom': appInput.availableFrom,
        }
      : (appInput is Map<String, dynamic>
            ? appInput
            : (appInput is Map ? Map<String, dynamic>.from(appInput) : {}));

  /// True once the user has accepted [app]'s terms: asks with the consent
  /// sheet when they have not yet (and remembers a yes).
  Future<bool> ensureConsent(BuildContext context, MiniAppSummary app) =>
      _ensureConsent(context, appMap(app), app.appId);

  Future<bool> _ensureConsent(
    BuildContext context,
    Map<String, dynamic> app,
    String appId,
  ) async {
    final tncStore = _ref.read(tncStoreProvider);
    if (await tncStore.hasAccepted(appId)) return true;
    if (!context.mounted) return false;
    final consentGranted = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) => MiniAppConsentSheet(
        app: app,
        onAccept: () => Navigator.of(sheetContext).pop(true),
        onDecline: () => Navigator.of(sheetContext).pop(false),
      ),
    );
    if (consentGranted != true) return false;
    await tncStore.setAccepted(appId);
    return true;
  }

  Future<void> open(BuildContext context, dynamic appInput) async {
    final Map<String, dynamic> app = appMap(appInput);

    final String appId = (app['appId'] ?? app['id'] ?? '').toString();
    final String method =
        (app['integrationMethod'] ??
                (app['isNativeSdk'] == true ? 'NATIVE_SDK' : 'FLUTTER_PACKAGE'))
            .toString()
            .toUpperCase();

    if (appId.isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(context.l10n.miniAppInvalidId)));
      return;
    }

    // Listed, but it needs a capability this Super App does not provide yet
    // (ADR-004 Section 5): say until when, before asking for consent.
    if (app['launchable'] == false) {
      final from = app['availableFrom'];
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              miniAppUnavailableMessage(
                context.l10n,
                from is String ? from : null,
              ),
            ),
          ),
        );
      return;
    }

    // Check user consent & terms acceptance
    final tncStore = _ref.read(tncStoreProvider);
    final hasAccepted = await tncStore.hasAccepted(appId);

    if (!hasAccepted && context.mounted) {
      final consentGranted = await showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        backgroundColor: Colors.transparent,
        builder: (sheetContext) => MiniAppConsentSheet(
          app: app,
          onAccept: () => Navigator.of(sheetContext).pop(true),
          onDecline: () => Navigator.of(sheetContext).pop(false),
        ),
      );

      if (consentGranted != true) return;
      try {
        await tncStore.setAccepted(appId);
        final rawId = (app['id'] ?? '').toString();
        if (rawId.isNotEmpty && rawId != appId) {
          await tncStore.setAccepted(rawId);
        }
      } catch (_) {}
    }

    final router = _ref.read(routerProvider);
    if (!await _ensureConsent(context, app, appId)) return;
    if (!context.mounted) return;

    // Dispatch based on Integration Method
    switch (method) {
      case 'NATIVE_SDK':
        if (kIsWeb) {
          router.push('/miniapp/$appId', extra: app);
          break;
        }
        final outcome = await _ref.read(nativeSdkServiceProvider).launch(
              appId,
              className: NativeSdkLauncher.entryClassOf(app['integrationConfig']),
            );
        if (!outcome.ok) {
          router.push('/miniapp/$appId', extra: app);
        }
        break;

      case 'DEEP_LINK':
        final config = app['integrationConfig'];
        final webFallback = config is Map
            ? (config['webFallbackUrl'] ?? config['fallbackUrl'])
            : null;
        if (kIsWeb) {
          if (webFallback is String && webFallback.isNotEmpty) {
            final webUri = Uri.tryParse(webFallback);
            if (webUri != null) {
              await _ref.read(externalLauncherProvider).open(webUri);
              break;
            }
          }
          router.push('/miniapp/$appId', extra: app);
          break;
        }
        final urlScheme =
            (config is Map
                    ? (config['urlScheme'] ?? config['deepLink'] ?? '')
                    : '')
                .toString();
        // Launch without `canLaunchUrl`: it says no to any scheme the app
        // did not declare up front, and admins register schemes at runtime.
        final uri = urlScheme.isEmpty ? null : Uri.tryParse(urlScheme);
        bool opened =
            uri != null && await _ref.read(externalLauncherProvider).open(uri);

        // Fall back to platform store URL or web fallback if app is not installed
        if (!opened && config is Map) {
          final storeFallback = (!kIsWeb && defaultTargetPlatform == TargetPlatform.android)
              ? (config['playStoreUrl'] ?? config['appStoreUrl'] ?? webFallback)
              : (config['appStoreUrl'] ?? config['playStoreUrl'] ?? webFallback);
          if (storeFallback is String && storeFallback.isNotEmpty) {
            final storeUri = Uri.tryParse(storeFallback);
            if (storeUri != null) {
              opened = await _ref.read(externalLauncherProvider).open(storeUri);
            }
          }
        }

        if (!opened && context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                context.l10n.miniAppExternalOpenFailed(
                  urlScheme.isEmpty ? appId : urlScheme,
                ),
              ),
            ),
          );
        }
        break;

      case 'FLUTTER_PACKAGE':
      case 'WEB_SANDBOX':
      case 'HTML5':
      case 'WEBVIEW':
      default:
        router.push('/miniapp/$appId', extra: app);
        break;
    }
  }
}
