import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/miniapp/bridge/capability_bridge.dart';

class _FakeLocationHandler extends CapabilityHandler {
  @override
  String get key => 'get_location';

  int callCount = 0;

  @override
  Future<Object?> handle(
    Map<String, dynamic> params,
    BridgeContext context,
  ) async {
    callCount++;
    return {'latitude': 11.5564, 'longitude': 104.9282};
  }
}

void main() {
  testWidgets(
    'CapabilityBridge prompts once per session and blocks when denied',
    (tester) async {
      late BuildContext capturedContext;
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) {
              capturedContext = context;
              return const SizedBox.shrink();
            },
          ),
        ),
      );

      final handler = _FakeLocationHandler();
      var promptCount = 0;
      var nextAllow = false;

      final bridge = CapabilityBridge(
        miniAppId: 'ma_flutter_trust_regulator',
        approvedCapabilities: ['get_location'],
        handlers: [handler],
        confirmCapability: (ctx, miniAppId, key) async {
          promptCount++;
          return nextAllow;
        },
      );

      // First call: user denies -> handler must not run.
      final denied = await bridge.invoke(
        'get_location',
        null,
        buildContext: capturedContext,
      );
      expect(denied['ok'], isFalse);
      expect((denied['error'] as Map)['code'], BridgeErrorCode.permissionDenied);
      expect(promptCount, 1);
      expect(handler.callCount, 0);

      // Second call: user allows -> handler runs and capability is cached for session.
      nextAllow = true;
      final allowed = await bridge.invoke(
        'get_location',
        null,
        buildContext: capturedContext,
      );
      expect(allowed['ok'], isTrue);
      expect(allowed['data'], {'latitude': 11.5564, 'longitude': 104.9282});
      expect(promptCount, 2);
      expect(handler.callCount, 1);

      // Third call in same session: no extra prompt, handler runs.
      final cached = await bridge.invoke(
        'get_location',
        null,
        buildContext: capturedContext,
      );
      expect(cached['ok'], isTrue);
      expect(promptCount, 2);
      expect(handler.callCount, 2);
    },
  );

  testWidgets(
    'Default JIT bottom sheet displays miniAppName and exact declared purpose (including camera alias)',
    (tester) async {
      late BuildContext capturedContext;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) {
                capturedContext = context;
                return const SizedBox.shrink();
              },
            ),
          ),
        ),
      );

      final declaredPermissions = [
        {
          'type': 'CAMERA',
          'purpose': 'Scan your national ID card for eKYC verification.',
        },
        {
          'code': 'get_location',
          'reason': 'Find nearby branches.',
        },
      ];

      final purposes = CapabilityBridge.purposesByKey(declaredPermissions);
      expect(purposes['camera'], 'Scan your national ID card for eKYC verification.');
      expect(purposes['get_location'], 'Find nearby branches.');

      final cameraHandler = _FakeCameraHandler();
      final bridge = CapabilityBridge(
        miniAppId: 'ma_flutter_trust_regulator',
        miniAppName: 'Flutter Artifact',
        approvedCapabilities: ['take_photo', 'get_location'],
        capabilityPurposes: purposes,
        handlers: [cameraHandler],
      );

      // Trigger capability without custom confirmCapability -> opens JIT sheet
      final future = bridge.invoke(
        'take_photo',
        null,
        buildContext: capturedContext,
      );
      await tester.pumpAndSettle();

      expect(find.text('Allow Flutter Artifact to use Camera?'), findsOneWidget);
      expect(find.text('Scan your national ID card for eKYC verification.'), findsOneWidget);
      expect(find.text('Stated Purpose'), findsOneWidget);

      await tester.tap(find.text('Allow'));
      await tester.pumpAndSettle();

      final res = await future;
      expect(res['ok'], isTrue);
      expect(cameraHandler.callCount, 1);
    },
  );
}

class _FakeCameraHandler extends CapabilityHandler {
  @override
  String get key => 'take_photo';

  int callCount = 0;

  @override
  Future<Object?> handle(
    Map<String, dynamic> params,
    BridgeContext context,
  ) async {
    callCount++;
    return {'path': '/tmp/id.jpg'};
  }
}
