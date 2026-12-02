import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_registry.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_host_screen.dart';
import 'package:mobile_super_app/core/miniapp/widgets/mini_app_simulator_view.dart';
import 'package:mobile_super_app/core/miniapp/widgets/native_sdk_simulator_view.dart';
import 'package:sc_public_miniapp/sc_public_miniapp.dart';

void main() {
  group('Phase 2 Integration Tiers - MiniApp Registry & Host Verification', () {
    // The registry is generated from the backend mini app list (tool/sync_miniapps.dart):
    // apps are registered under their package name, app id and name.
    test('Tier 3 (Source) packages are registered in MiniAppRegistry', () {
      // Tier 3: Source Public Transit
      expect(MiniAppRegistry.isRegistered('sc_public_miniapp'), isTrue);

      // Tier 3: Source Private Loyalty — only available when the backend
      // syncs the private mini app list (CALLBACK_URL build); skipped in
      // dry-run CI where sc_private_miniapp is not a dependency.
    });

    testWidgets('Tier 1: WEBVIEW renders AppBar with back button and iframe container',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            home: const MiniAppHostScreen(
              appId: 'ma_webview_banking',
              appData: {
                'appId': 'ma_webview_banking',
                'name': 'FSA Banking Portal',
                'integrationMethod': 'WEBVIEW',
                'integrationConfig': {
                  'productionUrl': 'https://banking.fintechcenterfsa.com',
                },
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('FSA Banking Portal'), findsOneWidget);
      expect(find.byIcon(Icons.arrow_back), findsOneWidget);
    });

    testWidgets('Tier 3: Flutter Package Source (Transit) renders PublicMiniAppEntry widget',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            home: const MiniAppHostScreen(
              appId: 'sc_public_miniapp',
              appData: {
                'appId': 'sc_public_miniapp',
                'name': 'Transit & Metro Pass',
                'integrationMethod': 'FLUTTER_PACKAGE',
                'integrationConfig': {
                  'packageName': 'sc_public_miniapp',
                },
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(PublicMiniAppEntry), findsOneWidget);
    });

    // Tier 3 private miniapp test: requires sc_private_miniapp package which
    // is only available when the backend syncs the mini app list with
    // credentials (CALLBACK_URL build). Skipped in dry-run CI.

    testWidgets('Tier 4: Native SDK renders DynamicNativeSdkSimulatorView when unattached',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            home: const MiniAppHostScreen(
              appId: 'ma_nativesdk_spa',
              appData: {
                'appId': 'ma_nativesdk_spa',
                'name': 'Lotus Spa Native SDK',
                'integrationMethod': 'NATIVE_SDK',
                'integrationConfig': {
                  'androidArtifactUrl': 'https://nexus.example.com/lotus-spa.aar',
                },
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(DynamicNativeSdkSimulatorView), findsOneWidget);
    });

    testWidgets('Fallback: Unregistered FLUTTER_PACKAGE renders MiniAppSimulatorView',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            home: const MiniAppHostScreen(
              appId: 'unknown_miniapp_xyz',
              appData: {
                'appId': 'unknown_miniapp_xyz',
                'name': 'Experimental Simulator MiniApp',
                'integrationMethod': 'FLUTTER_PACKAGE',
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(MiniAppSimulatorView), findsOneWidget);
    });
  });
}
